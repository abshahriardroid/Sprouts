// Message in a bottle: a note goes to one stranger, and becomes a chat only if both keep writing.
const { get, all, run } = require('../db');
const { fail, asId, text, pickKey, limit, route, redirect, render } = require('../http');
const q = require('../queries');
const { care } = require('./goals');
const { TOPICS } = require('../../frontend/parts');
const pages = require('../../frontend/pages/bottles');

const isAdult = async (me) => Boolean(await get('SELECT 1 FROM adults WHERE member_id = ?', me.id));
const adultOnly = async (me) => (await isAdult(me)) || fail(403, 'Confirm your age on the Bottles page first.');

// A bottle I wrote or found, while it's still afloat.
async function mine(me, id) {
  const b = (await get(`SELECT * FROM bottles b WHERE id = ? AND (member_id = ? OR finder_id = ?) AND NOT ended
    AND (NOT hidden OR member_id = ?) AND ${q.unblocked(me, 'b.member_id')}`, asId(id), me.id, me.id, me.id)) || fail(404, 'That bottle has drifted away.');
  return { ...b, wrote: b.member_id === me.id, side: b.member_id === me.id ? 'writer' : 'finder' };
}
const replies = (me, b) => all(`SELECT id, body, created_at, member_id = ? AS mine FROM (SELECT * FROM bottle_messages
    WHERE bottle_id = ? AND (NOT hidden OR member_id = ?) ORDER BY id DESC LIMIT 100) t ORDER BY id`, me.id, b.id, me.id);
async function markSeen(b, log) {
  if (log.length) await run(`UPDATE bottles SET ${b.side}_seen = ? WHERE id = ?`, log.at(-1).id, b.id);
}
// The finder gets one reply; after that the writer decides whether it goes on.
const waiting = async (me, b) => {
  if (b.wrote) return !b.finder_id;
  const n = async (id) => (await get('SELECT COUNT(*) AS n FROM bottle_messages WHERE bottle_id = ? AND member_id = ?', b.id, id)).n;
  return (await n(me.id)) > 0 && (await n(b.member_id)) === 0;
};

route('GET', /^\/bottles$/, async ({ res, me }) => {
  const rows = await all(`SELECT b.id, b.topic, b.body, b.member_id = ? AS wrote, b.finder_id IS NOT NULL AS found,
      (SELECT COUNT(*) FROM bottle_messages m WHERE m.bottle_id = b.id AND m.member_id <> ? AND NOT m.hidden
        AND m.id > CASE WHEN b.member_id = ? THEN b.writer_seen ELSE b.finder_seen END) AS unseen
    FROM bottles b WHERE (b.member_id = ? OR (b.finder_id = ? AND NOT b.hidden)) AND NOT b.ended AND ${q.unblocked(me, 'b.member_id')}
    ORDER BY b.id DESC LIMIT 50`, me.id, me.id, me.id, me.id, me.id);
  render(res, me, 'Bottles', pages.shorePage({ me, adult: await isAdult(me), rows }));
});

route('POST', /^\/bottles\/adult$/, async ({ res, me, form }) => {
  if (form.get('adult') !== 'yes') fail(400, 'Bottles are for members aged 18 or older.');
  await run('INSERT INTO adults VALUES (?) ON CONFLICT DO NOTHING', me.id);
  redirect(res, '/bottles');
});

route('POST', /^\/bottles$/, async ({ res, me, form }) => {
  await adultOnly(me);
  limit(`bottle:${me.id}`, 3, 60 * 24);
  const body = text(form, 'body', 600, { label: 'your note' });
  await run('INSERT INTO bottles (member_id, topic, body, created_at) VALUES (?, ?, ?, ?)', me.id, pickKey(TOPICS, form.get('topic'), 'other'), body, Date.now());
  redirect(res, `/bottles${care(body)}`);
});

// Take the longest-waiting bottle, preferring topics I have a resolution in.
route('POST', /^\/bottles\/find$/, async ({ res, me }) => {
  await adultOnly(me);
  limit(`find:${me.id}`, 30, 60);
  const unanswered = await get(`SELECT b.id FROM bottles b WHERE b.finder_id = ? AND NOT b.ended AND NOT b.hidden
    AND NOT EXISTS (SELECT 1 FROM bottle_messages WHERE bottle_id = b.id AND member_id = ?)`, me.id, me.id);
  if (unanswered) return redirect(res, `/bottles/${unanswered.id}`);
  const found = await get(`UPDATE bottles SET finder_id = ? WHERE finder_id IS NULL AND id = (
      SELECT b.id FROM bottles b WHERE b.finder_id IS NULL AND NOT b.ended AND NOT b.hidden AND b.member_id <> ? AND ${q.unblocked(me, 'b.member_id')}
        AND NOT EXISTS (SELECT 1 FROM bottle_passes p WHERE p.bottle_id = b.id AND p.member_id = ?)
      ORDER BY (b.topic IN (SELECT topic FROM goals WHERE member_id = ?)) DESC, b.id LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING id`, me.id, me.id, me.id, me.id);
  if (!found) fail(404, 'No bottles are waiting. Throw one of your own, and check again later.');
  redirect(res, `/bottles/${found.id}`);
});

route('GET', /^\/bottles\/(\d+)$/, async ({ res, me, url, params: [id] }) => {
  const b = await mine(me, id);
  const log = await replies(me, b);
  await markSeen(b, log);
  render(res, me, 'A bottle', pages.bottlePage({ me, bottle: b, log, waiting: await waiting(me, b), care: url.searchParams.has('care') }));
});

route('GET', /^\/bottles\/(\d+)\/log$/, async ({ res, me, params: [id] }) => {
  const b = await mine(me, id);
  const log = await replies(me, b);
  await markSeen(b, log);
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(pages.replyLog(me, b, log).toString());
});

route('POST', /^\/bottles\/(\d+)$/, async ({ res, me, form, params: [id] }) => {
  await adultOnly(me);
  const b = await mine(me, id);
  if (await waiting(me, b)) fail(403, 'Wait for them to write back.');
  limit(`bottlechat:${me.id}`, 60, 5);
  const body = text(form, 'body', 600, { label: 'your reply' });
  await run('INSERT INTO bottle_messages (bottle_id, member_id, body, created_at) VALUES (?, ?, ?, ?)', b.id, me.id, body, Date.now());
  redirect(res, `/bottles/${b.id}${care(body)}#say`);
});

// The finder can return an unanswered bottle for someone else.
route('POST', /^\/bottles\/(\d+)\/return$/, async ({ res, me, params: [id] }) => {
  const b = await mine(me, id);
  if (b.wrote || (await get('SELECT 1 FROM bottle_messages WHERE bottle_id = ?', b.id))) fail(400, 'Only an unanswered bottle can be put back.');
  await run('INSERT INTO bottle_passes VALUES (?, ?) ON CONFLICT DO NOTHING', b.id, me.id);
  await run('UPDATE bottles SET finder_id = NULL WHERE id = ?', b.id);
  redirect(res, '/bottles');
});

route('POST', /^\/bottles\/(\d+)\/end$/, async ({ res, me, params: [id] }) => {
  const b = await mine(me, id);
  await run('UPDATE bottles SET ended = TRUE WHERE id = ?', b.id);
  redirect(res, '/bottles');
});
