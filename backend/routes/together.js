// Circles, coming back after a break, and "how I did it" notes.
const crypto = require('node:crypto');
const { get, all, run, transaction } = require('../db');
const { fail, asId, text, pickKey, limit, route, redirect, render } = require('../http');
const { dayIn, addDays, daysBetween } = require('../dates');
const q = require('../queries');
const { care } = require('./goals');
const { TOPICS } = require('../../frontend/parts');
const pages = require('../../frontend/pages/together');

const SIZE = 8;
const LENGTH = 30; // days a circle runs
const JOIN_FOR = 7; // days a circle takes new people
const MAX = 2;
const NAMES = ['Harbour', 'Lantern', 'Meadow', 'Compass', 'Orchard', 'Summit', 'Brook', 'Beacon', 'Cedar', 'Willow', 'Pebble', 'Kestrel'];

const running = () => addDays(dayIn('UTC'), -LENGTH);
const myCircles = (me) => all(`SELECT c.id, c.topic, c.starts,
    (SELECT COUNT(*) FROM circle_members x WHERE x.circle_id = c.id AND NOT x.gone) AS people,
    (SELECT COUNT(*) FROM circle_messages y WHERE y.circle_id = c.id AND y.member_id <> m.member_id AND NOT y.hidden AND y.id > m.seen) AS unseen
  FROM circle_members m JOIN circles c ON c.id = m.circle_id WHERE m.member_id = ? AND NOT m.gone AND c.starts > ? ORDER BY c.id DESC`, me.id, running());

async function mine(me, id) {
  const c = await get(`SELECT c.*, m.name, m.seen FROM circles c JOIN circle_members m ON m.circle_id = c.id
    WHERE c.id = ? AND m.member_id = ? AND NOT m.gone AND c.starts > ?`, asId(id), me.id, running());
  return c || fail(404, "That circle has ended or isn't yours.");
}

route('GET', /^\/circles$/, async ({ res, me }) => {
  const adult = Boolean(await get('SELECT 1 FROM adults WHERE member_id = ?', me.id));
  render(res, me, 'Circles', pages.circlesPage({ me, adult, rows: await myCircles(me), max: MAX, length: LENGTH }));
});

route('POST', /^\/circles$/, async ({ res, me, form }) => {
  const adult = await get('SELECT 1 FROM adults WHERE member_id = ?', me.id);
  if (!adult) {
    if (form.get('adult') !== 'yes') fail(400, 'Circles are for members aged 18 or older.');
    await run('INSERT INTO adults VALUES (?) ON CONFLICT DO NOTHING', me.id);
  }
  const topic = pickKey(TOPICS, form.get('topic'), 'other');
  const rows = await myCircles(me);
  const same = rows.find((r) => r.topic === topic);
  if (same) return redirect(res, `/circles/${same.id}`);
  if (rows.length >= MAX) fail(400, `You can be in ${MAX} circles at a time.`);
  limit(`circle:${me.id}`, 4, 60 * 24);
  const id = await transaction(async (tx) => {
    await tx.run('SELECT pg_advisory_xact_lock(7001)'); // so two joins can't both take the last place
    const open = await tx.get(`SELECT c.id FROM circles c WHERE c.topic = ? AND c.starts > ?
        AND (SELECT COUNT(*) FROM circle_members x WHERE x.circle_id = c.id AND NOT x.gone) < ${SIZE}
        AND NOT EXISTS (SELECT 1 FROM circle_members x WHERE x.circle_id = c.id AND (x.member_id = ? OR NOT ${q.unblocked(me, 'x.member_id')}))
      ORDER BY c.id LIMIT 1`, topic, addDays(dayIn('UTC'), -JOIN_FOR), me.id);
    const circle = open || (await tx.get('INSERT INTO circles (topic, starts) VALUES (?, ?) RETURNING id', topic, dayIn('UTC')));
    const used = new Set((await tx.all('SELECT name FROM circle_members WHERE circle_id = ?', circle.id)).map((r) => r.name));
    const free = NAMES.filter((n) => !used.has(n));
    const name = free.length ? free[crypto.randomInt(free.length)] : `Member ${used.size + 1}`;
    await tx.run('INSERT INTO circle_members (circle_id, member_id, name) VALUES (?, ?, ?)', circle.id, me.id, name);
    return circle.id;
  });
  redirect(res, `/circles/${id}`);
});

const messages = (me, c) => all(`SELECT y.id, y.body, y.created_at, y.member_id = ? AS mine, m.name FROM (
    SELECT * FROM circle_messages WHERE circle_id = ? AND (NOT hidden OR member_id = ?) ORDER BY id DESC LIMIT 100) y
  JOIN circle_members m ON m.circle_id = y.circle_id AND m.member_id = y.member_id ORDER BY y.id`, me.id, c.id, me.id);
async function markSeen(me, c, log) {
  if (log.length) await run('UPDATE circle_members SET seen = ? WHERE circle_id = ? AND member_id = ?', log.at(-1).id, c.id, me.id);
}

route('GET', /^\/circles\/(\d+)$/, async ({ res, me, url, params: [id] }) => {
  const c = await mine(me, id);
  const log = await messages(me, c);
  await markSeen(me, c, log);
  // The menu badge was counted before this page was read.
  const read = log.filter((m) => !m.mine && m.id > c.seen).length;
  const today = dayIn(me.timezone);
  const members = await all(`SELECT m.name, m.member_id = ? AS mine,
      EXISTS (SELECT 1 FROM circle_days d WHERE d.circle_id = m.circle_id AND d.member_id = m.member_id AND d.day = ?) AS kept,
      (SELECT COUNT(*) FROM circle_days d WHERE d.circle_id = m.circle_id AND d.member_id = m.member_id) AS total
    FROM circle_members m WHERE m.circle_id = ? AND NOT m.gone ORDER BY m.name`, me.id, today, c.id);
  render(res, { ...me, circle_unread: me.circle_unread - read }, `${TOPICS[c.topic]} circle`, pages.circlePage({ me, circle: c, members, log,
    dayNumber: daysBetween(c.starts, dayIn('UTC')) + 1, length: LENGTH, care: url.searchParams.has('care') }));
});

route('GET', /^\/circles\/(\d+)\/log$/, async ({ res, me, params: [id] }) => {
  const c = await mine(me, id);
  const log = await messages(me, c);
  await markSeen(me, c, log);
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(pages.circleLog(me, log).toString());
});

route('POST', /^\/circles\/(\d+)$/, async ({ res, me, form, params: [id] }) => {
  const c = await mine(me, id);
  limit(`circlechat:${me.id}`, 30, 5);
  const body = text(form, 'body', 600, { label: 'your message' });
  await run('INSERT INTO circle_messages (circle_id, member_id, body, created_at) VALUES (?, ?, ?, ?)', c.id, me.id, body, Date.now());
  redirect(res, `/circles/${c.id}${care(body)}#say`);
});

route('POST', /^\/circles\/(\d+)\/kept$/, async ({ res, me, params: [id] }) => {
  const c = await mine(me, id);
  const today = dayIn(me.timezone);
  if (!(await run('DELETE FROM circle_days WHERE circle_id = ? AND member_id = ? AND day = ?', c.id, me.id, today))) {
    await run('INSERT INTO circle_days VALUES (?, ?, ?) ON CONFLICT DO NOTHING', c.id, me.id, today);
  }
  redirect(res, `/circles/${c.id}`);
});

route('POST', /^\/circles\/(\d+)\/leave$/, async ({ res, me, params: [id] }) => {
  const c = await mine(me, id);
  await run('UPDATE circle_members SET gone = TRUE WHERE circle_id = ? AND member_id = ?', c.id, me.id);
  redirect(res, '/circles');
});

route('POST', /^\/goals\/(\d+)\/comeback$/, async ({ res, me, params: [id] }) => {
  const g = await q.ownGoal(me, id);
  if (!q.lapsed(g)) fail(400, "You haven't been away from this one.");
  await run('INSERT INTO comebacks VALUES (?, ?, ?) ON CONFLICT DO NOTHING', g.id, g.today, Date.now());
  await q.touch(g.id);
  redirect(res, `/goals/${g.id}`);
});

route('POST', /^\/goals\/(\d+)\/lesson$/, async ({ res, me, form, params: [id] }) => {
  const g = await q.ownGoal(me, id);
  if (g.status !== 'done') fail(400, 'Finish the resolution first.');
  const body = text(form, 'body', 600, { label: 'how you did it' });
  await run(`INSERT INTO lessons (goal_id, member_id, body, created_at) VALUES (?, ?, ?, ?)
    ON CONFLICT (goal_id) DO UPDATE SET body = excluded.body`, g.id, me.id, body, Date.now());
  redirect(res, `/goals/${g.id}${care(body)}`);
});

route('GET', /^\/how$/, async ({ res, me, url }) => {
  const topic = pickKey(TOPICS, url.searchParams.get('topic'), null);
  const rows = await all(`SELECT l.id, l.body, l.member_id = ? AS mine, g.id AS goal_id, g.title, g.topic FROM lessons l JOIN goals g ON g.id = l.goal_id
    WHERE g.status = 'done' AND ${q.visible(me, 'l')} AND ${q.visible(me, 'g')} ${topic ? 'AND g.topic = ?' : ''} ORDER BY l.id DESC LIMIT 50`, me.id, ...(topic ? [topic] : []));
  render(res, me, 'How I did it', pages.howPage({ me, rows, topic }));
});
