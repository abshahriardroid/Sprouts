// Forums: private rooms. The person who starts one chooses who is invited.
const { get, all, run, transaction } = require('../db');
const { fail, asId, text, limit, route, redirect, render } = require('../http');
const q = require('../queries');
const { care } = require('./goals');
const pages = require('../../frontend/pages/forums');

const SIZE = 50;

// Anyone who isn't invited or a member gets the same answer as for a forum that doesn't exist.
async function seat(me, id) {
  const row = await get('SELECT f.*, fm.joined FROM forums f JOIN forum_members fm ON fm.forum_id = f.id AND fm.member_id = ? WHERE f.id = ?', me.id, asId(id));
  return row || fail(404, "That forum doesn't exist.");
}
async function inside(me, id) {
  const forum = await seat(me, id);
  if (!forum.joined) fail(403, 'Accept the invitation first.');
  return forum;
}
const owned = async (me, id) => { const forum = await inside(me, id); if (forum.owner_id !== me.id) fail(403, 'Only the person who started this forum can do that.'); return forum; };

// After someone leaves: empty forums go, and ownerless ones pass to the longest-standing member.
async function tidy() {
  await run('DELETE FROM forums f WHERE NOT EXISTS (SELECT 1 FROM forum_members WHERE forum_id = f.id AND joined)');
  await run(`UPDATE forums f SET owner_id = (SELECT member_id FROM forum_members WHERE forum_id = f.id AND joined ORDER BY since, member_id LIMIT 1)
    WHERE owner_id IS NULL OR NOT EXISTS (SELECT 1 FROM forum_members WHERE forum_id = f.id AND member_id = f.owner_id AND joined)`);
}

const byName = async (me, pen) => {
  const m = await get(`SELECT id, pen FROM members m WHERE lower(pen) = lower(?) AND ${q.unblocked(me, 'm.id')}`, pen);
  return m || fail(404, 'No one here has that name. Check the spelling.');
};

async function invite(me, forum, pen) {
  const m = await byName(me, pen);
  const { n } = await get('SELECT COUNT(*) AS n FROM forum_members WHERE forum_id = ?', forum.id);
  if (n >= SIZE) fail(409, `A forum holds up to ${SIZE} people.`);
  if (await run('INSERT INTO forum_members VALUES (?, ?, FALSE, ?) ON CONFLICT DO NOTHING', forum.id, m.id, Date.now())) {
    await q.notify(m.id, me, `${me.pen} invited you to the forum "${forum.name}"`, `/forums/${forum.id}`);
  }
}

route('GET', /^\/forums$/, async ({ res, me }) => {
  const rows = await all(`SELECT f.*, fm.joined, (SELECT COUNT(*) FROM forum_members WHERE forum_id = f.id AND joined) AS size
    FROM forums f JOIN forum_members fm ON fm.forum_id = f.id AND fm.member_id = ? ORDER BY f.id DESC`, me.id);
  render(res, me, 'Forums', pages.forumsPage({ me, forums: rows.filter((f) => f.joined), invites: rows.filter((f) => !f.joined) }));
});

route('POST', /^\/forums$/, async ({ res, me, form }) => {
  limit(`forum:${me.id}`, 5, 60);
  const name = text(form, 'name', 60, { label: 'the forum name' });
  const about = text(form, 'about', 300, { required: false, label: 'what it is for' });
  const names = text(form, 'members', 1000, { required: false, label: 'the member list' }).split(/[\s,]+/).filter(Boolean);
  if (names.length >= SIZE) fail(400, `A forum holds up to ${SIZE} people.`);
  // Check every name before creating anything, so a typo doesn't leave a half-made forum.
  for (const pen of names) await byName(me, pen);
  const id = await transaction(async (tx) => {
    const forum = await tx.get('INSERT INTO forums (name, about, owner_id) VALUES (?, ?, ?) RETURNING id', name, about, me.id);
    await tx.run('INSERT INTO forum_members VALUES (?, ?, TRUE, ?)', forum.id, me.id, Date.now());
    return forum.id;
  });
  for (const pen of names) await invite(me, { id, name }, pen);
  redirect(res, `/forums/${id}`);
});

route('GET', /^\/forums\/(\d+)$/, async ({ res, me, params: [id] }) => {
  const forum = await seat(me, id);
  if (!forum.joined) return render(res, me, forum.name, pages.invitePage({ me, forum }));
  render(res, me, forum.name, pages.forumPage({
    me, forum,
    members: await all(`SELECT m.id, m.pen, fm.joined FROM forum_members fm JOIN members m ON m.id = fm.member_id WHERE fm.forum_id = ? AND ${q.unblocked(me, 'm.id')} ORDER BY fm.since, m.id`, forum.id),
    threads: await all(`SELECT p.*, m.pen, (SELECT COUNT(*) FROM forum_posts r WHERE r.parent_id = p.id AND ${q.visible(me, 'r')}) AS replies
      FROM forum_posts p JOIN members m ON m.id = p.member_id WHERE p.forum_id = ? AND p.parent_id IS NULL AND ${q.visible(me, 'p')} ORDER BY p.id DESC LIMIT 100`, forum.id),
    goals: await q.goals(me, 'g.member_id = ?', [me.id]),
  }));
});

route('POST', /^\/forums\/(\d+)\/invite$/, async ({ res, me, form, params: [id] }) => {
  const forum = await owned(me, id);
  limit(`invite:${me.id}`, 60, 60);
  await invite(me, forum, text(form, 'pen', 40, { label: 'their name' }));
  redirect(res, `/forums/${forum.id}`);
});
route('POST', /^\/forums\/(\d+)\/accept$/, async ({ res, me, params: [id] }) => {
  const forum = await seat(me, id);
  await run('UPDATE forum_members SET joined = TRUE, since = ? WHERE forum_id = ? AND member_id = ? AND NOT joined', Date.now(), forum.id, me.id);
  redirect(res, `/forums/${forum.id}`);
});
// Declining an invitation and leaving are the same thing.
route('POST', /^\/forums\/(\d+)\/leave$/, async ({ res, me, params: [id] }) => {
  const forum = await seat(me, id);
  await run('DELETE FROM forum_members WHERE forum_id = ? AND member_id = ?', forum.id, me.id);
  await tidy();
  redirect(res, '/forums');
});
route('POST', /^\/forums\/(\d+)\/remove$/, async ({ res, me, form, params: [id] }) => {
  const forum = await owned(me, id);
  const target = asId(form.get('member'));
  if (target === me.id) fail(400, 'Use Leave forum to remove yourself.');
  await run('DELETE FROM forum_members WHERE forum_id = ? AND member_id = ?', forum.id, target);
  redirect(res, `/forums/${forum.id}`);
});

route('POST', /^\/forums\/(\d+)\/threads$/, async ({ res, me, form, params: [id] }) => {
  const forum = await inside(me, id);
  limit(`post:${me.id}`, 60, 60);
  const title = text(form, 'title', 120, { label: 'a title' });
  const body = text(form, 'body', 2000, { label: 'your message' });
  const goal = form.get('goal') ? (await q.ownGoal(me, form.get('goal'))).id : null;
  const thread = await get('INSERT INTO forum_posts (forum_id, member_id, goal_id, title, body, created_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id', forum.id, me.id, goal, title, body, Date.now());
  redirect(res, `/threads/${thread.id}${care(title, body)}`);
});

async function threadById(me, id) {
  const thread = (await get(`SELECT p.*, m.pen FROM forum_posts p JOIN members m ON m.id = p.member_id WHERE p.id = ? AND p.parent_id IS NULL AND ${q.visible(me, 'p')}`, asId(id))) || fail(404, "That thread doesn't exist.");
  return { thread, forum: await inside(me, thread.forum_id) };
}
route('GET', /^\/threads\/(\d+)$/, async ({ res, me, url, params: [id] }) => {
  const { thread, forum } = await threadById(me, id);
  render(res, me, thread.title, pages.threadPage({
    me, forum, thread,
    care: url.searchParams.has('care'),
    // A shared resolution shows only if this reader is allowed to see it.
    goal: thread.goal_id ? (await q.goals(me, 'g.id = ?', [thread.goal_id]))[0] : null,
    replies: await all(`SELECT p.*, m.pen FROM forum_posts p JOIN members m ON m.id = p.member_id WHERE p.parent_id = ? AND ${q.visible(me, 'p')} ORDER BY p.id LIMIT 300`, thread.id),
  }));
});
route('POST', /^\/threads\/(\d+)\/replies$/, async ({ res, me, form, params: [id] }) => {
  const { thread, forum } = await threadById(me, id);
  limit(`post:${me.id}`, 60, 60);
  const body = text(form, 'body', 2000, { label: 'your reply' });
  await run('INSERT INTO forum_posts (forum_id, member_id, parent_id, body, created_at) VALUES (?, ?, ?, ?, ?)', forum.id, me.id, thread.id, body, Date.now());
  // Only tell the author if they can still read the forum.
  if (await get('SELECT 1 FROM forum_members WHERE forum_id = ? AND member_id = ? AND joined', forum.id, thread.member_id)) {
    await q.notify(thread.member_id, me, `${me.pen} replied to "${thread.title}"`, `/threads/${thread.id}`);
  }
  redirect(res, `/threads/${thread.id}${care(body)}`);
});
// Writers can delete their own post; the forum's owner can remove any post in it.
route('POST', /^\/posts\/(\d+)\/delete$/, async ({ res, me, params: [id] }) => {
  const post = (await get('SELECT * FROM forum_posts WHERE id = ?', asId(id))) || fail(404, 'That post is already gone.');
  const forum = await inside(me, post.forum_id);
  if (post.member_id !== me.id && forum.owner_id !== me.id) fail(403, 'You can delete only your own posts.');
  await run('DELETE FROM forum_posts WHERE id = ?', post.id);
  redirect(res, post.parent_id ? `/threads/${post.parent_id}` : `/forums/${forum.id}`);
});

module.exports = { tidy };
