// Every read of other people's writing goes through here, so blocks and hidden posts apply everywhere.
const { get, all, run } = require('./db');
const { fail, asId } = require('./http');
const { history, dayIn, daysBetween } = require('./dates');

// SQL that is true when the author in `column` and the viewer haven't blocked each other. Ids are integers from our own session.
const unblocked = (me, column) => `NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.member_id = ${Number(me.id)} AND b.blocked_id = ${column}) OR (b.member_id = ${column} AND b.blocked_id = ${Number(me.id)}))`;
const visible = (me, alias) => `(${unblocked(me, `${alias}.member_id`)} AND (NOT ${alias}.hidden OR ${alias}.member_id = ${Number(me.id)}))`;

async function goals(me, where = 'TRUE', args = [], tail = 'ORDER BY g.active_at DESC') {
  const rows = await all(`
    SELECT g.*, m.pen, m.timezone,
      (SELECT body FROM updates WHERE goal_id = g.id ORDER BY id DESC LIMIT 1) AS latest,
      (SELECT outcome FROM updates WHERE goal_id = g.id ORDER BY id DESC LIMIT 1) AS latest_outcome,
      (SELECT COUNT(*) FROM reactions WHERE goal_id = g.id AND type = 'cheer') AS cheers,
      (SELECT COUNT(*) FROM notes n WHERE n.goal_id = g.id AND ${visible(me, 'n')}) AS note_count,
      EXISTS (SELECT 1 FROM comebacks WHERE goal_id = g.id AND created_at > ${Date.now() - 3 * 86400000}) AS came_back,
      EXISTS (SELECT 1 FROM reactions WHERE goal_id = g.id AND type = 'cheer' AND member_id = ${Number(me.id)}) AS cheered
    FROM goals g JOIN members m ON m.id = g.member_id
    WHERE ${visible(me, 'g')} AND (${where}) ${tail}`, ...args);
  const checked = await all('SELECT DISTINCT goal_id, day FROM checkins c JOIN tasks t ON t.id = c.task_id WHERE goal_id = ANY(?)', rows.map((g) => g.id));
  const byGoal = new Map(rows.map((g) => [g.id, new Set()]));
  for (const c of checked) byGoal.get(c.goal_id).add(c.day);
  const zones = new Map(rows.map((g) => [g.id, g.timezone]));
  const entries = new Map(rows.map((g) => [g.id, new Map()]));
  for (const u of await all('SELECT goal_id, created_at, outcome FROM updates WHERE goal_id = ANY(?) ORDER BY id', rows.map((g) => g.id))) {
    entries.get(u.goal_id).set(dayIn(zones.get(u.goal_id), u.created_at), u.outcome);
  }
  return rows.map((g) => {
    const h = history(byGoal.get(g.id), entries.get(g.id), g.timezone);
    return { ...g, mine: g.member_id === me.id, ...h, dayNumber: daysBetween(dayIn(g.timezone, g.created_at), h.today) + 1 };
  });
}
// Away: an older resolution with nothing kept for the three days before today, and no comeback noted yet.
const lapsed = (g) => g.status === 'active' && g.dayNumber > 3 && !g.loggedToday && !g.came_back
  && !g.days.slice(-4).some((d) => d.state === 'done' || d.state === 'partly');
async function opinions(me, where = 'TRUE', args = [], tail = 'ORDER BY o.id DESC') {
  const rows = await all(`SELECT o.*, m.pen,
      (SELECT COUNT(*) FROM opinion_agrees WHERE opinion_id = o.id) AS agrees,
      EXISTS (SELECT 1 FROM opinion_agrees WHERE opinion_id = o.id AND member_id = ${Number(me.id)}) AS agreed,
      (SELECT COUNT(*) FROM opinion_replies r WHERE r.opinion_id = o.id AND ${visible(me, 'r')}) AS reply_count
    FROM opinions o JOIN members m ON m.id = o.member_id WHERE ${visible(me, 'o')} AND (${where}) ${tail}`, ...args);
  return rows.map((o) => ({ ...o, mine: o.member_id === me.id }));
}
const goalById = async (me, id) => (await goals(me, 'g.id = ?', [asId(id)]))[0] || fail(404, "That page doesn't exist or isn't open to you.");
const ownGoal = async (me, id) => { const g = await goalById(me, id); if (!g.mine) fail(403, 'Only the writer can change this page.'); return g; };
const touch = (id) => run('UPDATE goals SET active_at = ? WHERE id = ?', Date.now(), id);
const tasksFor = (g) => all('SELECT t.*, EXISTS (SELECT 1 FROM checkins WHERE task_id = t.id AND day = ?) AS done FROM tasks t WHERE goal_id = ? ORDER BY id', g.today, g.id);

// Tell someone something happened. Repeats are folded into the unread one.
async function notify(memberId, me, message, link) {
  if (memberId === me.id) return;
  if (await get(`SELECT 1 FROM blocks WHERE (member_id = ? AND blocked_id = ?) OR (member_id = ? AND blocked_id = ?)`, memberId, me.id, me.id, memberId)) return;
  if (await get('SELECT 1 FROM notices WHERE member_id = ? AND from_id = ? AND text = ? AND link = ? AND NOT seen', memberId, me.id, message, link)) return;
  await run('INSERT INTO notices (member_id, from_id, text, link, created_at) VALUES (?, ?, ?, ?, ?)', memberId, me.id, message, link, Date.now());
}

// Ticks and diary entries per day, for the activity graph.
async function activity(me, memberId, timezone) {
  const counts = new Map();
  const add = (day, n) => counts.set(day, (counts.get(day) || 0) + n);
  const since = Date.now() - 200 * 86400000;
  const ticks = await all(`SELECT c.day, COUNT(*) AS n FROM checkins c JOIN tasks t ON t.id = c.task_id JOIN goals g ON g.id = t.goal_id
    WHERE g.member_id = ? AND c.day >= ? AND ${visible(me, 'g')} GROUP BY c.day`, memberId, dayIn(timezone, since));
  for (const t of ticks) add(t.day, t.n);
  const entries = await all(`SELECT u.created_at FROM updates u JOIN goals g ON g.id = u.goal_id WHERE g.member_id = ? AND u.created_at >= ? AND ${visible(me, 'g')}`, memberId, since);
  for (const u of entries) add(dayIn(timezone, u.created_at), 1);
  return { counts, today: dayIn(timezone) };
}

// Private totals, used for the side of the page and for badges.
async function totals(me) {
  const mine = await goals(me, 'g.member_id = ?', [me.id]);
  const row = await get(`SELECT
    (SELECT COUNT(*) FROM (SELECT DISTINCT t.goal_id, c.day FROM checkins c JOIN tasks t ON t.id = c.task_id JOIN goals g ON g.id = t.goal_id WHERE g.member_id = ?) s) AS stars,
    (SELECT COUNT(*) FROM notes WHERE member_id = ? AND helped) AS helped,
    (SELECT COUNT(*) FROM reactions WHERE member_id = ? AND type = 'cheer') AS cheers`, me.id, me.id, me.id);
  return { ...row, pages: mine.length, done: mine.filter((g) => g.status === 'done').length, streak: Math.max(0, ...mine.map((g) => g.streak)) };
}

// Days on which the member kept anything: a ticked task or an entry marked done or partly.
async function keptDays(me) {
  const days = new Set((await all(`SELECT DISTINCT c.day FROM checkins c JOIN tasks t ON t.id = c.task_id JOIN goals g ON g.id = t.goal_id WHERE g.member_id = ?`, me.id)).map((r) => r.day));
  const entries = await all(`SELECT u.created_at FROM updates u JOIN goals g ON g.id = u.goal_id WHERE g.member_id = ? AND u.outcome IN ('done', 'partly')`, me.id);
  for (const u of entries) days.add(dayIn(me.timezone, u.created_at));
  return { total: days.size, today: days.has(dayIn(me.timezone)) };
}

async function margin(me) {
  const today = dayIn(me.timezone);
  const year = Number(today.slice(0, 4));
  const tasks = await get(`SELECT COUNT(t.id) AS total, COUNT(c.task_id) AS done FROM tasks t JOIN goals g ON g.id = t.goal_id
    LEFT JOIN checkins c ON c.task_id = t.id AND c.day = ? WHERE g.member_id = ? AND g.status = 'active'`, today, me.id);
  const { stars, streak } = await totals(me);
  return { today, year, stars, streak, tasks, left: daysBetween(today, `${year}-12-31`), dayOfYear: daysBetween(`${year}-01-01`, today) + 1 };
}

module.exports = { opinions, keptDays, lapsed, activity, unblocked, visible, goals, goalById, ownGoal, touch, tasksFor, notify, totals, margin };
