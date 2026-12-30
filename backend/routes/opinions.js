// Opinions: short posts anyone signed in can agree with or answer.
const { get, all, run } = require('../db');
const { fail, asId, text, pickKey, limit, route, redirect, render, safeBack } = require('../http');
const q = require('../queries');
const { care } = require('./goals');
const { TOPICS } = require('../../frontend/parts');
const pages = require('../../frontend/pages/opinions');

const one = async (me, id) => (await q.opinions(me, 'o.id = ?', [asId(id)]))[0] || fail(404, "That post doesn't exist or isn't open to you.");

route('POST', /^\/opinions$/, async ({ res, me, form }) => {
  limit(`opinion:${me.id}`, 20, 60);
  const body = text(form, 'body', 600, { label: 'your opinion' });
  const row = await get('INSERT INTO opinions (member_id, topic, body, created_at) VALUES (?, ?, ?, ?) RETURNING id', me.id, pickKey(TOPICS, form.get('topic'), 'other'), body, Date.now());
  redirect(res, `/opinions/${row.id}${care(body)}`);
});

route('GET', /^\/opinions\/(\d+)$/, async ({ res, me, url, params: [id] }) => {
  const o = await one(me, id);
  const replies = await all(`SELECT r.*, m.pen, r.member_id = ? AS mine FROM opinion_replies r JOIN members m ON m.id = r.member_id
    WHERE r.opinion_id = ? AND ${q.visible(me, 'r')} ORDER BY r.id LIMIT 200`, me.id, o.id);
  render(res, me, 'Opinion', pages.opinionPage({ me, o, replies, care: url.searchParams.has('care') }));
});

route('POST', /^\/opinions\/(\d+)\/agree$/, async ({ res, me, form, params: [id] }) => {
  const o = await one(me, id);
  if (o.mine) fail(400, "That's your own post.");
  limit(`agree:${me.id}`, 200, 60);
  if (!(await run('DELETE FROM opinion_agrees WHERE opinion_id = ? AND member_id = ?', o.id, me.id))) {
    await run('INSERT INTO opinion_agrees VALUES (?, ?) ON CONFLICT DO NOTHING', o.id, me.id);
  }
  redirect(res, safeBack(form.get('back'), `/opinions/${o.id}`));
});

route('POST', /^\/opinions\/(\d+)\/replies$/, async ({ res, me, form, params: [id] }) => {
  const o = await one(me, id);
  limit(`reply:${me.id}`, 60, 60);
  const body = text(form, 'body', 600, { label: 'your reply' });
  await run('INSERT INTO opinion_replies (opinion_id, member_id, body, created_at) VALUES (?, ?, ?, ?)', o.id, me.id, body, Date.now());
  await q.notify(o.member_id, me, `${me.pen} replied to your opinion`, `/opinions/${o.id}`);
  redirect(res, `/opinions/${o.id}${care(body)}`);
});

route('POST', /^\/opinions\/(\d+)\/delete$/, async ({ res, me, params: [id] }) => {
  const o = await one(me, id);
  if (!o.mine) fail(403, 'You can delete only your own posts.');
  await run('DELETE FROM opinions WHERE id = ?', o.id);
  redirect(res, '/');
});
