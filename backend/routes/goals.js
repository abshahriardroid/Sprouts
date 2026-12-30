// Pages (goals): the feed, writing, daily tasks, progress and editing.
const { get, all, run, transaction } = require('../db');
const { fail, asId, text, pickKey, limit, route, redirect, render, safeBack } = require('../http');
const { dayIn, validDay } = require('../dates');
const q = require('../queries');
const { todaysQuestion } = require('../questions');
const pages = require('../../frontend/pages/goals');
const { nextFocus } = require('../focus');
const { TOPICS, OUTCOMES } = require('../../frontend/parts');

const PAGE = 20;
const SHOW = {
  all: "g.status = 'active'",
  keeping: 'g.member_id IN (SELECT followed_id FROM follows WHERE member_id = ?)',
  done: "g.status = 'done'",
};
const ORDER = { active: 'g.active_at DESC', new: 'g.created_at DESC' };

// The right-hand column: today's tasks, and who could use a hand.
async function rail(me) {
  const today = dayIn(me.timezone);
  return {
    ...(await q.margin(me)),
    todo: await all(`SELECT t.id, t.title, EXISTS (SELECT 1 FROM checkins WHERE task_id = t.id AND day = ?) AS done
      FROM tasks t JOIN goals g ON g.id = t.goal_id WHERE g.member_id = ? AND g.status = 'active' ORDER BY t.id LIMIT 8`, today, me.id),
    stuck: await q.goals(me, "g.stuck AND g.status = 'active' AND g.member_id <> ?", [me.id], 'ORDER BY g.active_at DESC LIMIT 4'),
  };
}

// The question card on the home page.
async function daily(me) {
  const { day, question } = todaysQuestion();
  return { focus: nextFocus(me.timezone), question, answered: Boolean(await get('SELECT 1 FROM answers WHERE member_id = ? AND day = ?', me.id, day)) };
}

// One person a day to help: someone asking, then whoever has had the fewest responses.
async function helpOne(me) {
  const since = dayIn(me.timezone);
  const mine = await all('SELECT n.created_at, g.member_id FROM notes n JOIN goals g ON g.id = n.goal_id WHERE n.member_id = ? AND g.member_id <> ?', me.id, me.id);
  const [goal] = await q.goals(me, "g.status = 'active' AND g.member_id <> ? AND NOT EXISTS (SELECT 1 FROM notes x WHERE x.goal_id = g.id AND x.member_id = ?)", [me.id, me.id],
    'ORDER BY g.stuck DESC, (SELECT COUNT(*) FROM notes y WHERE y.goal_id = g.id), g.active_at DESC LIMIT 1');
  return { goal, today: mine.some((n) => dayIn(me.timezone, n.created_at) === since), people: new Set(mine.map((n) => n.member_id)).size };
}

const myActive = async (me) => (await q.goals(me, "g.member_id = ? AND g.status = 'active'", [me.id], 'ORDER BY g.id DESC')).map((g) => ({ ...g, lapsed: q.lapsed(g) }));

async function feed(ctx, { stuck = false } = {}) {
  const { res, me, url } = ctx;
  const n = Math.max(1, Math.min(10000, parseInt(url.searchParams.get('page'), 10) || 1));
  const sort = pickKey(ORDER, url.searchParams.get('sort'), 'active');
  const show = pickKey(SHOW, url.searchParams.get('show'), 'all');
  const topic = pickKey(TOPICS, url.searchParams.get('topic'), null);
  const search = (url.searchParams.get('q') || '').replace(/\0/g, '').trim().slice(0, 60);
  const type = stuck || sort === 'new' || show === 'done' ? 'goals' : pickKey({ all: 1, goals: 1, opinions: 1 }, url.searchParams.get('type'), 'all');
  const write = pickKey({ goal: 1, opinion: 1 }, url.searchParams.get('write'), 'goal');
  const where = [stuck ? "g.stuck AND g.status = 'active'" : search ? 'TRUE' : SHOW[show]];
  const args = !stuck && !search && show === 'keeping' ? [me.id] : [];
  const also = [!search && show === 'keeping' ? 'o.member_id IN (SELECT followed_id FROM follows WHERE member_id = ?)' : 'TRUE'];
  const alsoArgs = !search && show === 'keeping' ? [me.id] : [];
  if (topic) { where.push('g.topic = ?'); args.push(topic); also.push('o.topic = ?'); alsoArgs.push(topic); }
  if (search) {
    const like = `%${search.replace(/[\\%_]/g, '\\$&')}%`;
    where.push('(g.title ILIKE ? OR g.why ILIKE ?)');
    args.push(like, like);
    also.push('o.body ILIKE ?');
    alsoArgs.push(like);
  }
  // Goals and opinions are merged by time, so each list is read from the top down to the page asked for.
  const upto = Math.min(n, 100) * PAGE + 1;
  const goals = type === 'opinions' ? [] : await q.goals(me, where.join(' AND '), [...args, upto], `ORDER BY ${ORDER[sort]}, g.id DESC LIMIT ?`);
  const said = type === 'goals' ? [] : await q.opinions(me, also.join(' AND '), [...alsoArgs, upto], 'ORDER BY o.id DESC LIMIT ?');
  const posts = [...goals.map((g) => ({ at: sort === 'new' ? g.created_at : g.active_at, goal: g })), ...said.map((o) => ({ at: o.created_at, opinion: o }))]
    .sort((a, b) => b.at - a.at);
  const home = !stuck && !search && !topic && show === 'all' && sort === 'active' && n === 1;
  const due = home ? (await myActive(me)).filter((g) => !g.loggedToday).length : 0;
  render(res, me, stuck ? 'Needs a hand' : 'Home',
    pages.feedPage({ me, posts: posts.slice((n - 1) * PAGE, n * PAGE), more: posts.length > n * PAGE, page: n, sort, show, type, write, due, topic, search, stuck }),
    { side: await rail(me) });
}
route('GET', /^\/$/, (ctx) => feed(ctx));
route('GET', /^\/help$/, (ctx) => feed(ctx, { stuck: true }));

route('GET', /^\/new$/, ({ res, me }) => render(res, me, 'New page', pages.goalForm(me)));

// The fields shared by writing a new page and editing one.
function goalFields(form) {
  const target = form.get('target_date');
  return [
    text(form, 'title', 120, { label: 'the goal' }),
    text(form, 'why', 1000, { required: false, label: 'your note to yourself' }),
    text(form, 'plan_if', 120, { required: false, label: 'the "if" part' }),
    text(form, 'plan_then', 120, { required: false, label: 'the "then" part' }),
    form.get('kind') === 'resolution' ? 'resolution' : 'goal',
    pickKey(TOPICS, form.get('topic'), 'other'),
    validDay(target) ? target : null,
  ];
}

// Gently point to real help when writing suggests someone may be at risk. The writing is still saved.
const AT_RISK = /suicid|kill(ing)? myself|end(ing)? my life|self[- ]?harm|hurt(ing)? myself|(don'?t|do not) want to (live|be alive)/i;
const care = (...words) => (words.some((w) => AT_RISK.test(w)) ? '?care=1' : '');

route('POST', /^\/goals$/, async ({ res, me, form }) => {
  limit(`goal:${me.id}`, 20, 60);
  const fields = goalFields(form);
  const tasks = text(form, 'tasks', 1300, { required: false, label: 'your daily tasks' }).split('\n').map((t) => t.trim()).filter(Boolean);
  if (tasks.length > 10 || tasks.some((t) => t.length > 120)) fail(400, 'Add up to 10 tasks of 120 characters or fewer.');
  const now = Date.now();
  const id = await transaction(async (tx) => {
    const goal = await tx.get('INSERT INTO goals (title, why, plan_if, plan_then, kind, topic, target_date, member_id, created_at, active_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id', ...fields, me.id, now, now);
    for (const t of tasks) await tx.run('INSERT INTO tasks (goal_id, title) VALUES (?, ?)', goal.id, t);
    return goal.id;
  });
  const risk = care(fields[0], fields[1]);
  redirect(res, form.get('from') === 'start' && !risk ? '/today?planted=1' : `/goals/${id}${risk}`);
});

route('GET', /^\/goals\/(\d+)$/, async ({ res, me, url, params: [id] }) => {
  const g = await q.goalById(me, id);
  const reactions = await all('SELECT type, COUNT(*) AS n, BOOL_OR(member_id = ?) AS mine FROM reactions WHERE goal_id = ? GROUP BY type', me.id, g.id);
  g.lapsed = g.mine && q.lapsed(g);
  render(res, me, g.title, pages.goalPage({
    me, g,
    lesson: await get(`SELECT * FROM lessons l WHERE l.goal_id = ? AND ${q.visible(me, 'l')}`, g.id),
    care: url.searchParams.has('care'),
    respond: url.searchParams.get('respond'),
    reactions: Object.fromEntries(reactions.map((r) => [r.type, r])),
    tasks: await q.tasksFor(g),
    updates: await all('SELECT * FROM updates WHERE goal_id = ? ORDER BY id DESC LIMIT 100', g.id),
    notes: await all(`SELECT n.*, m.pen, n.member_id = ? AS mine FROM notes n JOIN members m ON m.id = n.member_id WHERE n.goal_id = ? AND ${q.visible(me, 'n')} ORDER BY n.id LIMIT 200`, me.id, g.id),
    keeping: Boolean(await get('SELECT 1 FROM follows WHERE member_id = ? AND followed_id = ?', me.id, g.member_id)),
  }));
});

route('GET', /^\/goals\/(\d+)\/edit$/, async ({ res, me, params: [id] }) => render(res, me, 'Edit page', pages.goalForm(me, await q.ownGoal(me, id))));
route('POST', /^\/goals\/(\d+)\/edit$/, async ({ res, me, form, params: [id] }) => {
  const g = await q.ownGoal(me, id);
  await run('UPDATE goals SET title = ?, why = ?, plan_if = ?, plan_then = ?, kind = ?, topic = ?, target_date = ? WHERE id = ?', ...goalFields(form), g.id);
  redirect(res, `/goals/${g.id}`);
});

route('POST', /^\/goals\/(\d+)\/status$/, async ({ res, me, form, params: [id] }) => {
  const g = await q.ownGoal(me, id);
  const status = pickKey({ active: 1, done: 1, rest: 1 }, form.get('status'), 'active');
  await run('UPDATE goals SET status = ?, stuck = FALSE WHERE id = ?', status, g.id);
  await q.touch(g.id);
  redirect(res, `/goals/${g.id}`);
});

route('POST', /^\/goals\/(\d+)\/tasks$/, async ({ res, me, form, params: [id] }) => {
  const g = await q.ownGoal(me, id);
  if ((await q.tasksFor(g)).length >= 10) fail(400, 'A page can have up to 10 daily tasks.');
  await run('INSERT INTO tasks (goal_id, title) VALUES (?, ?)', g.id, text(form, 'title', 120, { label: 'the task' }));
  redirect(res, `/goals/${g.id}`);
});

const ownTask = async (me, id) => {
  const task = (await get('SELECT * FROM tasks WHERE id = ?', asId(id))) || fail(404, "That task doesn't exist.");
  return { task, g: await q.ownGoal(me, task.goal_id) };
};
route('POST', /^\/tasks\/(\d+)\/toggle$/, async ({ res, me, form, params: [id] }) => {
  const { task, g } = await ownTask(me, id);
  if (!(await run('DELETE FROM checkins WHERE task_id = ? AND day = ?', task.id, g.today))) {
    await run('INSERT INTO checkins VALUES (?, ?) ON CONFLICT DO NOTHING', task.id, g.today);
    await q.touch(g.id);
  }
  redirect(res, safeBack(form.get('back'), '/today'));
});
route('POST', /^\/tasks\/(\d+)\/delete$/, async ({ res, me, params: [id] }) => {
  const { task, g } = await ownTask(me, id);
  await run('DELETE FROM tasks WHERE id = ?', task.id);
  redirect(res, `/goals/${g.id}`);
});

route('POST', /^\/goals\/(\d+)\/updates$/, async ({ res, me, form, params: [id] }) => {
  const g = await q.ownGoal(me, id);
  limit(`update:${me.id}`, 30, 60);
  const outcome = pickKey(OUTCOMES, form.get('outcome'), null) || fail(400, 'Choose done, partly or missed.');
  const body = text(form, 'body', 1000, { required: false, label: 'what happened' });
  const stuck = form.get('stuck') === 'yes';
  await run('INSERT INTO updates (goal_id, body, outcome, progress, stuck, created_at) VALUES (?, ?, ?, 0, ?, ?)', g.id, body, outcome, stuck, Date.now());
  await run('UPDATE goals SET stuck = ? WHERE id = ?', stuck, g.id);
  await q.touch(g.id);
  const risk = care(body);
  redirect(res, risk ? `/goals/${g.id}${risk}` : safeBack(form.get('back'), `/goals/${g.id}`));
});

route('POST', /^\/goals\/(\d+)\/delete$/, async ({ res, me, params: [id] }) => {
  await run('DELETE FROM goals WHERE id = ?', (await q.ownGoal(me, id)).id);
  redirect(res, '/today');
});

route('GET', /^\/today$/, async ({ res, me, url }) => {
  const mine = await myActive(me);
  for (const g of mine) g.tasks = await q.tasksFor(g);
  render(res, me, 'Today', pages.todayPage({ me, planted: url.searchParams.has('planted'), goals: mine, kept: await q.keptDays(me), help: await helpOne(me), daily: await daily(me) }), { side: await q.margin(me) });
});

module.exports = { care };
