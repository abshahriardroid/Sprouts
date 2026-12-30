// What members do with each other: cheers, notes, keeping up, mailbox, reporting, blocking, moderation.
const { get, all, run } = require('../db');
const { fail, asId, text, pickKey, limit, route, redirect, render, safeBack } = require('../http');
const q = require('../queries');
const { care } = require('./goals');
const pages = require('../../frontend/pages/community');
const { REACTIONS, KINDS } = require('../../frontend/parts');

const HIDE_AFTER = 3; // reports from different members

const member = async (me, pen) => {
  const m = await get(`SELECT id, pen, timezone FROM members WHERE lower(pen) = lower(?)`, pen);
  if (!m || (await get('SELECT 1 FROM blocks WHERE member_id = ? AND blocked_id = ?', m.id, me.id))) fail(404, 'No one here has that name.');
  return m;
};

route('POST', /^\/goals\/(\d+)\/react$/, async ({ res, me, form, params: [id] }) => {
  const g = await q.goalById(me, id);
  const type = form.get('type');
  if (!Object.hasOwn(REACTIONS, type)) fail(400, 'Choose one of the reactions shown.');
  if (g.mine) fail(400, "You can't react to your own page.");
  limit(`react:${me.id}`, 200, 60);
  if (!(await run('DELETE FROM reactions WHERE goal_id = ? AND member_id = ? AND type = ?', g.id, me.id, type))) {
    await run('INSERT INTO reactions VALUES (?, ?, ?) ON CONFLICT DO NOTHING', g.id, me.id, type);
    await q.notify(g.member_id, me, `${me.pen} cheered you on for "${g.title}"`, `/goals/${g.id}`);
  }
  redirect(res, safeBack(form.get('back'), `/goals/${g.id}`));
});

route('POST', /^\/goals\/(\d+)\/notes$/, async ({ res, me, form, params: [id] }) => {
  const g = await q.goalById(me, id);
  limit(`note:${me.id}`, 60, 60);
  const body = text(form, 'body', 1000, { label: 'your message' });
  const kind = pickKey(KINDS, form.get('kind'), 'cheer');
  await run('INSERT INTO notes (goal_id, member_id, kind, body, created_at) VALUES (?, ?, ?, ?, ?)', g.id, me.id, kind, body, Date.now());
  await q.notify(g.member_id, me, `${me.pen} ${KINDS[kind].did} "${g.title}"`, `/goals/${g.id}`);
  redirect(res, `/goals/${g.id}${care(body)}#notes`);
});

const noteById = async (id) => (await get('SELECT * FROM notes WHERE id = ?', asId(id))) || fail(404, 'That note is already gone.');
route('POST', /^\/notes\/(\d+)\/delete$/, async ({ res, me, params: [id] }) => {
  const note = await noteById(id);
  if (note.member_id !== me.id) fail(403, 'You can delete only your own notes.');
  await run('DELETE FROM notes WHERE id = ?', note.id);
  redirect(res, `/goals/${note.goal_id}#notes`);
});
route('POST', /^\/notes\/(\d+)\/helped$/, async ({ res, me, params: [id] }) => {
  const note = await noteById(id);
  const g = await q.ownGoal(me, note.goal_id);
  if (note.member_id === me.id) fail(400, 'Mark a note someone else wrote.');
  await run('UPDATE notes SET helped = TRUE WHERE id = ?', note.id);
  await q.notify(note.member_id, me, `Your note on "${g.title}" helped`, `/goals/${g.id}`);
  redirect(res, `/goals/${g.id}#notes`);
});

route('GET', /^\/u\/(\w+)$/, async ({ res, me, url, params: [pen] }) => {
  const m = await member(me, pen);
  render(res, me, m.pen, pages.memberPage({
    me, member: m,
    goals: await q.goals(me, 'g.member_id = ?', [m.id]),
    activity: await q.activity(me, m.id, m.timezone),
    tab: pickKey({ active: 1, done: 1, rest: 1 }, url.searchParams.get('tab'), 'active'),
    keeping: Boolean(await get('SELECT 1 FROM follows WHERE member_id = ? AND followed_id = ?', me.id, m.id)),
    blocked: Boolean(await get('SELECT 1 FROM blocks WHERE member_id = ? AND blocked_id = ?', me.id, m.id)),
  }));
});

route('POST', /^\/follow\/(\w+)$/, async ({ res, me, form, params: [pen] }) => {
  const m = await member(me, pen);
  if (m.id === me.id) fail(400, "You already keep up with yourself.");
  if (!(await run('DELETE FROM follows WHERE member_id = ? AND followed_id = ?', me.id, m.id))) {
    await run('INSERT INTO follows VALUES (?, ?) ON CONFLICT DO NOTHING', me.id, m.id);
  }
  redirect(res, safeBack(form.get('back'), `/u/${m.pen}`));
});

route('POST', /^\/block\/(\w+)$/, async ({ res, me, params: [pen] }) => {
  const m = await member(me, pen);
  if (m.id === me.id) fail(400, "You can't block yourself.");
  if (!(await run('DELETE FROM blocks WHERE member_id = ? AND blocked_id = ?', me.id, m.id))) {
    await run('INSERT INTO blocks VALUES (?, ?) ON CONFLICT DO NOTHING', me.id, m.id);
    await run('DELETE FROM follows WHERE (member_id = ? AND followed_id = ?) OR (member_id = ? AND followed_id = ?)', me.id, m.id, m.id, me.id);
    await run('DELETE FROM notices WHERE member_id = ? AND from_id = ?', me.id, m.id);
  }
  redirect(res, `/u/${m.pen}`);
});

route('GET', /^\/mail$/, async ({ res, me }) => {
  const notices = await all('SELECT * FROM notices WHERE member_id = ? ORDER BY id DESC LIMIT 60', me.id);
  await run('UPDATE notices SET seen = TRUE WHERE member_id = ?', me.id);
  render(res, { ...me, unread: 0 }, 'Notifications', pages.mailPage(notices));
});

// ---- reporting and moderation ----
const TARGETS = { goals: 'resolution', notes: 'response', forum_posts: 'forum post', messages: 'letter', chat: 'chat message', answers: 'answer', bottles: 'bottle', bottle_messages: 'bottle reply', circle_messages: 'circle message', lessons: 'how-I-did-it note', opinions: 'opinion', opinion_replies: 'opinion reply' };

route('POST', /^\/report$/, async ({ res, me, form }) => {
  const target = pickKey(TARGETS, form.get('target'), null) || fail(400, 'Choose something to report.');
  const row = (await get(`SELECT * FROM ${target} WHERE id = ?`, asId(form.get('id')))) || fail(404, 'That is already gone.');
  // Forum posts can be reported only by people who can read them.
  if (target === 'forum_posts' && !(await get('SELECT 1 FROM forum_members WHERE forum_id = ? AND member_id = ? AND joined', row.forum_id, me.id))) fail(404, 'That is already gone.');
  // A letter can be reported only by the person it was sent to.
  if (target === 'messages' && row.to_id !== me.id) fail(404, 'That is already gone.');
  // A bottle, and the replies in it, can be reported only by the other person holding it. One report hides.
  const oneReader = target === 'bottles' || target === 'bottle_messages';
  if (oneReader) {
    const bottle = target === 'bottles' ? row.id : row.bottle_id;
    if (!(await get('SELECT 1 FROM bottles WHERE id = ? AND (member_id = ? OR finder_id = ?)', bottle, me.id, me.id))) fail(404, 'That is already gone.');
  }
  if (target === 'circle_messages' && !(await get('SELECT 1 FROM circle_members WHERE circle_id = ? AND member_id = ? AND NOT gone', row.circle_id, me.id))) fail(404, 'That is already gone.');
  if (target === 'lessons') await q.goalById(me, row.goal_id);
  if (row.member_id === me.id) fail(400, "That's your own writing. You can delete it.");
  limit(`report:${me.id}`, 30, 60);
  await run('INSERT INTO reports VALUES (?, ?, ?) ON CONFLICT DO NOTHING', me.id, target, row.id);
  const { n } = await get('SELECT COUNT(*) AS n FROM reports WHERE target = ? AND target_id = ?', target, row.id);
  // A letter has one reader, so their report hides it at once.
  if (n >= HIDE_AFTER || target === 'messages' || oneReader) await run(`UPDATE ${target} SET hidden = TRUE WHERE id = ?`, row.id);
  render(res, me, 'Report sent', pages.reportedPage());
});

const moderator = (me) => me.admin || fail(404, "We couldn't find that page.");
route('GET', /^\/admin$/, async ({ res, me }) => {
  moderator(me);
  const counts = await all('SELECT target, target_id AS id, COUNT(*) AS n FROM reports GROUP BY target, target_id ORDER BY n DESC LIMIT 100');
  const reports = [];
  for (const r of counts) {
    const row = await get(`SELECT * FROM ${r.target} WHERE id = ?`, r.id);
    if (row) reports.push({ ...r, label: TARGETS[r.target], text: row.body ?? `${row.title}\n${row.why}`, hidden: row.hidden });
  }
  render(res, me, 'Moderation', pages.adminPage(me, reports));
});
route('POST', /^\/admin$/, async ({ res, me, form }) => {
  moderator(me);
  const target = pickKey(TARGETS, form.get('target'), null) || fail(400, 'Choose a report.');
  const id = asId(form.get('id'));
  if (form.get('action') === 'remove') await run(`DELETE FROM ${target} WHERE id = ?`, id);
  else await run(`UPDATE ${target} SET hidden = FALSE WHERE id = ?`, id);
  await run('DELETE FROM reports WHERE target = ? AND target_id = ?', target, id);
  redirect(res, '/admin');
});
