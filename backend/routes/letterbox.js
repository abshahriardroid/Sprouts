// Letterbox: unhurried letters between two members.
const { get, all, run } = require('../db');
const { fail, text, limit, route, redirect, render } = require('../http');
const q = require('../queries');
const { care } = require('./goals');
const pages = require('../../frontend/pages/letterbox');

// The other writer, unless either has blocked the other.
async function partner(me, pen) {
  const m = await get('SELECT id, pen FROM members WHERE lower(pen) = lower(?)', pen);
  if (!m || m.id === me.id || (await get('SELECT 1 FROM blocks WHERE (member_id = ? AND blocked_id = ?) OR (member_id = ? AND blocked_id = ?)', m.id, me.id, me.id, m.id))) {
    fail(404, "You can't write to that name. Check the spelling.");
  }
  return m;
}
// A letter reported away is gone for the reader, but its writer still sees it.
const readable = (me) => `(NOT x.hidden OR x.from_id = ${Number(me.id)})`;

route('GET', /^\/letterbox$/, async ({ res, me }) => {
  const id = Number(me.id);
  const rows = await all(`SELECT x.*, m.pen, x.from_id = ${id} AS mine,
      (SELECT COUNT(*) FROM messages u WHERE u.to_id = ${id} AND u.from_id = m.id AND NOT u.seen AND NOT u.hidden) AS unseen,
      EXISTS (SELECT 1 FROM messages s WHERE s.from_id = ${id} AND s.to_id = m.id) AS answered
    FROM (SELECT DISTINCT ON (other) * FROM (SELECT y.*, CASE WHEN y.from_id = ${id} THEN y.to_id ELSE y.from_id END AS other
            FROM messages y WHERE y.from_id = ${id} OR (y.to_id = ${id} AND NOT y.hidden)) t ORDER BY other, id DESC) x
    JOIN members m ON m.id = x.other
    WHERE ${q.unblocked(me, 'm.id')} ORDER BY x.id DESC LIMIT 100`);
  render(res, me, 'Letterbox', pages.boxPage(me, rows));
});

route('POST', /^\/letterbox$/, async ({ res, me, form }) => {
  const m = await partner(me, text(form, 'to', 60, { label: 'their name' }));
  redirect(res, `/letterbox/${m.pen}`);
});

route('GET', /^\/letterbox\/(\w+)$/, async ({ res, me, url, params: [pen] }) => {
  const m = await partner(me, pen);
  const letters = (await all(`SELECT x.*, x.from_id = ? AS mine FROM messages x
    WHERE ((x.from_id = ? AND x.to_id = ?) OR (x.from_id = ? AND x.to_id = ?)) AND ${readable(me)} ORDER BY x.id DESC LIMIT 100`, me.id, me.id, m.id, m.id, me.id)).reverse();
  await run('UPDATE messages SET seen = TRUE WHERE to_id = ? AND from_id = ?', me.id, m.id);
  const waiting = letters.length > 0 && letters.every((l) => l.mine);
  const unread = letters.filter((l) => !l.mine && !l.seen).length;
  render(res, { ...me, letters: me.letters - unread }, `Letters with ${m.pen}`, pages.threadPage({ me, other: m, letters, waiting, care: url.searchParams.has('care') }));
});

route('POST', /^\/letterbox\/(\w+)$/, async ({ res, me, form, params: [pen] }) => {
  const m = await partner(me, pen);
  limit(`letterbox:${me.id}`, 40, 60);
  const subject = text(form, 'subject', 100, { required: false, label: 'the subject' });
  const body = text(form, 'body', 3000, { label: 'your letter' });
  // Someone who hasn't written back gets one letter, so nobody can be flooded.
  const theirs = await get('SELECT 1 FROM messages WHERE from_id = ? AND to_id = ?', m.id, me.id);
  if (!theirs && (await get('SELECT 1 FROM messages WHERE from_id = ? AND to_id = ?', me.id, m.id))) fail(403, `Wait for ${m.pen} to reply before writing again.`);
  await run('INSERT INTO messages (from_id, to_id, subject, body, created_at) VALUES (?, ?, ?, ?, ?)', me.id, m.id, subject, body, Date.now());
  redirect(res, `/letterbox/${m.pen}${care(subject, body)}#latest`);
});
