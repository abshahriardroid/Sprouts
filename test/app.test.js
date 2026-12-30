// Tests empty the database, so they use their own variable and never touch DATABASE_URL by accident.
if (!process.env.TEST_DATABASE_URL) throw new Error('Set TEST_DATABASE_URL to a throwaway Postgres database.');
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.ADMIN_USERNAME = 'alice_secret';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { server, migrate, pool } = require('../backend/server');
const { streakOf, addDays } = require('../backend/dates');

let base;
before(async () => {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await migrate();
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => { server.close(); await pool.end(); });

function client() {
  let sid = '';
  let csrf = '';
  const request = async (path, data) => {
    const res = await fetch(base + path, {
      method: data ? 'POST' : 'GET', redirect: 'manual', headers: { cookie: sid },
      body: data ? new URLSearchParams({ csrf, ...data }) : undefined,
    });
    sid = res.headers.get('set-cookie')?.split(';')[0] || sid;
    return { status: res.status, location: res.headers.get('location'), body: await res.text() };
  };
  request.refresh = async () => { csrf = /name="csrf" value="([a-f0-9]+)"/.exec((await request('/me')).body)[1]; };
  request.signup = async (username) => {
    const { body } = await request('/signup', { username, password: 'long-password', timezone: 'Asia/Kolkata' });
    request.code = /<p class="code">([a-f0-9-]+)</.exec(body)[1];
    request.pen = /<h1>Hello, (\w+)</.exec(body)[1];
    await request.refresh();
  };
  return request;
}

const [alice, bob, carol, dave] = [client(), client(), client(), client()];
let goal;

test('one rest day a week keeps a streak', () => {
  const today = '2027-01-20';
  const days = (...back) => new Set(back.map((n) => addDays(today, -n)));
  assert.equal(streakOf(days(0, 1, 2), today), 3);
  assert.equal(streakOf(days(0, 2, 3), today), 3, 'one gap is forgiven');
  assert.equal(streakOf(days(0, 2, 4, 5), today), 2, 'two gaps in a week are not');
  assert.equal(streakOf(days(3, 4), today), 0, 'two days away ends it');
});

test('members must sign in, and others only ever see the made-up name', async () => {
  assert.equal((await client()('/today')).location, '/login');
  await alice.signup('alice_secret');
  await bob.signup('bob_secret');
  await carol.signup('carol_secret');
  await dave.signup('dave_secret');
  goal = (await alice('/goals', { title: 'Read <b>12</b> books', kind: 'resolution', topic: 'study', tasks: 'Read 10 pages', plan_if: 'it is 9pm', plan_then: 'open my book' })).location;
  for (const path of ['/', goal, `/u/${alice.pen}`, '/?topic=study', '/?q=read']) {
    const { body } = await bob(path);
    assert.ok(body.includes(alice.pen), path);
    assert.ok(!body.includes('alice_secret'), path);
  }
  const { body } = await bob(goal);
  assert.ok(body.includes('&#60;b&#62;'), 'user text is escaped');
  assert.ok(body.includes('If it is 9pm, then I will open my book'));
});

test('only the writer can change a page, and forged requests fail', async () => {
  for (const path of ['updates', 'delete', 'edit', 'status', 'tasks']) assert.equal((await bob(`${goal}/${path}`, { body: 'x', progress: '5', title: 'x' })).status, 403, path);
  assert.equal((await bob('/tasks/1/toggle', {})).status, 403);
  assert.equal((await alice(`${goal}/delete`, { csrf: 'wrong' })).status, 403);
});

test('check in, ask for a hand, get help, and hear about it', async () => {
  await alice('/tasks/1/toggle', {});
  await alice(`${goal}/updates`, { body: 'Stuck on chapter two', outcome: 'partly', stuck: 'yes' });
  assert.ok((await bob('/help')).body.includes('Stuck on chapter two'));
  await bob(`${goal}/react`, { type: 'cheer' });
  await bob(`${goal}/notes`, { body: 'Try five pages only' });
  await bob(`/follow/${alice.pen}`, {});
  assert.ok((await bob('/?show=keeping')).body.includes('1 day streak'));
  assert.ok((await alice('/mail')).body.includes(`${bob.pen} encouraged you on`));
  await alice('/notes/1/helped', {});
  assert.ok((await bob('/me')).body.includes('<strong>Helping hand</strong><span>Earned'));
  await alice(`${goal}/status`, { status: 'done' });
  assert.ok((await bob('/?show=done')).body.includes('Achieved'));
  await alice(`${goal}/status`, { status: 'active' });
  assert.ok((await alice(goal)).body.includes('class="outcome partly"'), 'the daily entry is kept');
  assert.ok((await alice(goal)).body.includes('class="day partly"'), 'and marked on the record');
  await alice(`${goal}/status`, { status: 'done' });
});

test('writing that suggests risk shows where to get help', async () => {
  const made = await alice('/goals', { title: 'Get through winter', why: 'Some days I want to hurt myself', topic: 'other' });
  assert.match(made.location, /care=1/);
  assert.ok((await alice(made.location)).body.includes('findahelpline.com'));
});

test('forums are private and only the chosen people get in', async () => {
  assert.equal((await alice('/forums', { name: 'Night readers', members: 'NoSuchName1' })).status, 404);
  const forum = (await alice('/forums', { name: 'Night readers', members: bob.pen })).location;
  assert.equal((await carol(forum)).status, 404);
  assert.equal((await carol(`${forum}/accept`, {})).status, 404);
  assert.ok((await bob('/forums')).body.includes('Invitations'));
  assert.equal((await bob(`${forum}/threads`, { title: 't', body: 'b' })).status, 403, 'must accept first');
  await bob(`${forum}/accept`, {});
  const thread = (await alice(`${forum}/threads`, { title: 'Ten pages tonight?', body: 'Who is in', goal: goal.split('/')[2] })).location;
  assert.ok((await bob(thread)).body.includes('12'), 'attached resolution shows');
  await bob(`${thread}/replies`, { body: 'Count me in' });
  assert.ok((await alice(thread)).body.includes('Count me in'));
  assert.equal((await carol(thread)).status, 404);
  assert.equal((await carol(`${thread}/replies`, { body: 'x' })).status, 404);
  assert.equal((await carol('/report', { target: 'forum_posts', id: thread.split('/')[2] })).status, 404);
  assert.equal((await bob(`${forum}/invite`, { pen: carol.pen })).status, 403, 'only the starter invites');
  assert.equal((await bob(`/posts/${thread.split('/')[2]}/delete`, {})).status, 403);
  const bobId = /name="member" value="(\d+)"/.exec((await alice(forum)).body)[1];
  await alice(`${forum}/remove`, { member: bobId });
  assert.equal((await bob(thread)).status, 404);
});

test('activity graph, issue states and profile tabs', async () => {
  const profile = (await carol(`/u/${alice.pen}?tab=done`)).body;
  assert.match(profile, /class="d[1-4]"/, 'a day with activity is coloured');
  assert.ok(profile.includes('Achieved <code>1</code>'));
  assert.ok((await carol(goal)).body.includes('class="state done"'));
});

test('a response can be help or an opinion', async () => {
  await carol(`${goal}/notes`, { body: 'I can lend you the book', kind: 'help' });
  assert.ok((await alice(goal)).body.includes('Offer of help'));
  assert.ok((await alice('/mail')).body.includes('offered help with'));
});

test('letterbox: one letter until they reply, and only the two can read', async () => {
  const to = `/letterbox/${carol.pen}`;
  assert.equal((await dave(to, { subject: 'Hello', body: 'Saw your reading plan' })).status, 303);
  assert.equal((await dave(to, { body: 'again' })).status, 403, 'wait for a reply');
  assert.match((await carol('/letterbox')).body, /New people[\s\S]*Saw your reading plan/);
  assert.ok((await carol(`/letterbox/${dave.pen}`)).body.includes('Saw your reading plan'));
  assert.equal((await carol(`/letterbox/${dave.pen}`, { body: 'Good to hear from you' })).status, 303);
  assert.equal((await dave(to, { body: 'Glad' })).status, 303);
  assert.ok(!(await bob(`/letterbox/${carol.pen}`)).body.includes('Saw your reading plan'));
  const { rows } = await pool.query("SELECT id FROM messages WHERE body = 'Glad'");
  assert.equal((await bob('/report', { target: 'messages', id: rows[0].id })).status, 404);
  await carol('/report', { target: 'messages', id: rows[0].id });
  assert.ok(!(await carol(`/letterbox/${dave.pen}`)).body.includes('Glad'), 'reported letter is hidden');
  await carol(`/block/${dave.pen}`, {});
  assert.equal((await dave(to, { body: 'x' })).status, 404);
  await carol(`/block/${dave.pen}`, {});
});

test('a daily entry needs an outcome', async () => {
  const made = (await dave('/goals', { title: 'Stretch daily', topic: 'health' })).location;
  assert.equal((await dave(`${made}/updates`, { body: 'x' })).status, 400);
  assert.ok((await dave('/today')).body.includes('How did today go?'));
  assert.equal((await dave(`${made}/updates`, { outcome: 'done', back: '/today' })).location, '/today');
  assert.ok((await dave('/today')).body.includes("Today's entry is in"));
});

test('rooms show a daily alias, never the profile name', async () => {
  assert.equal((await bob('/rooms/study', { body: 'Reading at nine tonight' })).status, 303);
  const seen = (await carol('/rooms/study')).body;
  assert.ok(seen.includes('Reading at nine tonight'));
  const log = (await carol('/rooms/study/log')).body;
  assert.ok(!log.includes(bob.pen) && !log.includes('href="/u/'), 'nothing links to the writer');
  const id = /\/chat\/(\d+)\/hide/.exec(log)[1];
  await carol(`/chat/${id}/hide`, {});
  assert.ok(!(await carol('/rooms/study/log')).body.includes('Reading at nine'));
  await pool.query('UPDATE chat SET created_at = 0');
  await dave('/rooms');
  assert.equal((await pool.query('SELECT 1 FROM chat')).rowCount, 0, 'old messages are removed');
  assert.equal((await bob('/rooms/nowhere')).status, 404);
});

test('the daily question opens others after you answer', async () => {
  await bob('/question', { body: 'Five pages' });
  assert.ok(!(await carol('/question')).body.includes('Five pages'));
  await carol('/question', { body: 'One short walk' });
  assert.ok((await carol('/question')).body.includes('Five pages'));
});

test('weekly focus and calendar reminder', async () => {
  await bob('/week', { body: 'Sleep before eleven' });
  assert.ok((await bob('/week')).body.includes('Sleep before eleven'));
  assert.ok(!(await carol('/week')).body.includes('Sleep before eleven'));
  assert.match((await bob('/reminder?time=07:30')).body, /RRULE:FREQ=DAILY/);
  assert.equal((await bob('/reminder?time=99:99')).status, 400);
});

test('a bottle reaches one stranger and opens only if both keep writing', async () => {
  assert.equal((await bob('/bottles', { body: 'x' })).status, 403, 'adults only');
  for (const who of [bob, carol, dave]) await who('/bottles/adult', { adult: 'yes' });
  await bob('/bottles', { body: 'I want to skip tonight', topic: 'study' });
  const found = (await carol('/bottles/find', {})).location;
  assert.match(found, /^\/bottles\/\d+$/);
  const seen = (await carol(found)).body;
  assert.ok(seen.includes('I want to skip tonight') && !seen.includes(bob.pen));
  assert.equal((await dave('/bottles/find', {})).status, 404, 'only one person holds it');
  assert.equal((await dave(found)).status, 404);
  assert.equal((await dave(`${found}/log`)).status, 404);
  assert.equal((await carol(found, { body: 'Just do five minutes' })).status, 303);
  assert.equal((await carol(found, { body: 'and another' })).status, 403, 'one reply until they answer');
  assert.ok((await bob(found)).body.includes('Just do five minutes'));
  await bob(found, { body: 'Alright, five minutes' });
  assert.equal((await carol(found, { body: 'Proud of you' })).status, 303);
  await bob(`${found}/end`, {});
  assert.equal((await carol(found)).status, 404);

  await bob('/bottles', { body: 'Second bottle', topic: 'study' });
  const next = (await carol('/bottles/find', {})).location;
  await carol(`${next}/return`, {});
  assert.equal((await carol('/bottles/find', {})).status, 404, 'not the same one again');
  assert.equal((await dave('/bottles/find', {})).location, next);
  await dave('/report', { target: 'bottles', id: next.split('/')[2] });
  assert.equal((await dave(next)).status, 404, 'reported bottle is gone for the finder');
});

test('circles group strangers by topic and keep them private', async () => {
  assert.equal((await client()('/circles')).location, '/login');
  const one = (await bob('/circles', { topic: 'health', adult: 'yes' })).location;
  assert.equal((await carol('/circles', { topic: 'health', adult: 'yes' })).location, one);
  await bob(one, { body: 'Walking daily' });
  await bob(`${one}/kept`, {});
  const seen = (await carol(one)).body;
  assert.ok(seen.includes('Walking daily') && seen.includes('Kept it') && !seen.includes(bob.pen));
  assert.equal((await dave(one)).status, 404);
  assert.equal((await dave(`${one}/log`)).status, 404);
  await carol(`${one}/leave`, {});
  assert.equal((await carol(one)).status, 404);
  assert.notEqual((await carol('/circles', { topic: 'health' })).location, one, 'not put back in the one just left');
});

test('coming back after missed days, and a note once finished', async () => {
  const page = (await bob('/goals', { title: 'Stop skipping breakfast', topic: 'health' })).location;
  const id = page.split('/')[2];
  assert.ok((await bob(page)).body.includes('what you will do'));
  assert.equal((await bob(`${page}/comeback`, {})).status, 400, 'nothing to come back from yet');
  await pool.query('UPDATE goals SET created_at = created_at - 10 * 86400000::bigint WHERE id = $1', [id]);
  assert.ok((await bob('/today')).body.includes('Start again today'));
  assert.equal((await bob(`${page}/comeback`, {})).status, 303);
  assert.ok((await carol(page)).body.includes('Back after a break'));
  assert.ok(!(await bob('/today')).body.includes('Start again today'));
  assert.equal((await bob(`${page}/lesson`, { body: 'Too soon' })).status, 400);
  await bob(`${page}/status`, { status: 'done' });
  assert.equal((await carol(`${page}/lesson`, { body: 'not mine' })).status, 403);
  await bob(`${page}/lesson`, { body: 'Laid the table the night before' });
  assert.ok((await carol('/how?topic=health')).body.includes('Laid the table the night before'));
  assert.match((await carol('/rooms/focus')).body, /focus hour/i);
});

test('the sprout grows with days kept, and the shared week says nothing private', async () => {
  const eve = client();
  await eve.signup('eve_secret');
  assert.ok((await eve('/today')).body.includes('grown from 0 days kept'));
  const page = (await eve('/goals', { title: 'Practise the piano', topic: 'creative' })).location;
  await eve(`${page}/updates`, { outcome: 'missed' });
  assert.ok((await eve('/today')).body.includes('grown from 0 days kept'));
  await eve(`${page}/updates`, { outcome: 'done', body: 'Scales' });
  assert.ok((await eve('/today')).body.includes('grown from 1 day kept'));
  const week = (await eve('/week')).body;
  const shared = /<textarea id="share"[^>]*>([^<]*)</.exec(week)[1];
  assert.ok(shared.includes('🟩') && !shared.includes('piano') && !shared.includes(eve.pen));
  assert.equal((await eve('/share.js')).status, 200);
});

test('the home page offers one person to help, once a day', async () => {
  const [fay, gus] = [client(), client()];
  await fay.signup('fay_secret');
  await gus.signup('gus_secret');
  const page = (await fay('/goals', { title: 'Sleep before midnight', topic: 'health' })).location;
  await fay(`${page}/updates`, { outcome: 'missed', stuck: 'yes' });
  const home = (await gus('/today')).body;
  assert.ok(home.includes('Someone is asking for help with') && home.includes('Sleep before midnight'));
  assert.ok(!(await fay('/today')).body.includes(`action="${page}/notes"`), 'never yourself');
  await gus(`${page}/notes`, { kind: 'help', body: 'Charge your phone outside the bedroom' });
  const after = (await gus('/today')).body;
  assert.ok(after.includes('You helped someone keep going today') && after.includes('1 person'));
});

test('opinions are shared on the home page, answered and agreed with', async () => {
  const [hal, ivy] = [client(), client()];
  await hal.signup('hal_secret');
  await ivy.signup('ivy_secret');
  const page = (await hal('/opinions', { body: 'Small goals <i>beat</i> big ones', topic: 'habits' })).location;
  const home = (await ivy('/')).body;
  assert.ok(home.includes('Share a goal') && home.includes('Small goals &#60;i') && !home.includes('hal_secret'));
  assert.ok((await ivy('/?type=opinions')).body.includes('Small goals'));
  assert.ok(!(await ivy('/?type=goals')).body.includes('Small goals'));
  await ivy(`${page}/agree`, {});
  await ivy(`${page}/replies`, { body: 'True for me' });
  const seen = (await hal(page)).body;
  assert.ok(seen.includes('True for me') && seen.includes('1 agreement'));
  assert.equal((await ivy(`${page}/delete`, {})).status, 403);
  await hal(`/block/${ivy.pen}`, {});
  assert.equal((await ivy(page)).status, 404);
  assert.ok(!(await ivy('/')).body.includes('Small goals'));
  await hal(`${page}/delete`, {});
  assert.equal((await hal(page)).status, 404);
});

test('a newcomer is welcomed step by step and plants a first goal', async () => {
  const jo = client();
  assert.equal((await jo('/')).location, '/welcome');
  assert.ok((await jo('/welcome')).body.includes('Every goal starts as a seed'));
  assert.ok((await jo('/welcome?step=3')).body.includes('href="/signup"'));
  assert.ok((await jo('/welcome?step=99')).body.includes('Grow beside other people'));
  assert.equal((await jo('/start')).location, '/login');
  await jo.signup('jo_secret');
  const start = (await jo('/start')).body;
  assert.ok(start.includes('Plant your first goal') && !start.includes('class="rail"'));
  assert.equal((await jo('/goals', { title: 'Water the basil', topic: 'habits', from: 'start' })).location, '/today?planted=1');
  assert.ok((await jo('/today?planted=1')).body.includes('Planted.'));
});

test('letters stay sealed until their day', async () => {
  assert.equal((await alice('/letters', { body: 'too soon', opens_on: '2000-01-01' })).status, 400);
  await alice('/letters', { body: 'A secret hope', opens_on: '2099-01-01' });
  assert.ok(!(await alice('/letters')).body.includes('A secret hope'));
  await pool.query("UPDATE letters SET opens_on = '2000-01-01'");
  assert.ok((await alice('/letters')).body.includes('A secret hope'));
  assert.ok(!(await bob('/letters')).body.includes('A secret hope'));
});

test('three reports hide a page until the moderator decides', async () => {
  const page = (await dave('/goals', { title: 'Buy my product', topic: 'other' })).location;
  const id = page.split('/')[2];
  for (const who of [alice, bob]) await who('/report', { target: 'goals', id });
  assert.equal((await carol(page)).status, 200);
  await carol('/report', { target: 'goals', id });
  assert.equal((await bob(page)).status, 404);
  assert.equal((await dave(page)).status, 200, 'the writer still sees it');
  assert.equal((await bob('/admin')).status, 404);
  assert.ok((await alice('/admin')).body.includes('Buy my product'));
  await alice('/admin', { target: 'goals', id, action: 'keep' });
  assert.equal((await bob(page)).status, 200);
});

test('blocking hides both writers from each other', async () => {
  await alice(`/block/${bob.pen}`, {});
  assert.equal((await bob(goal)).status, 404);
  assert.equal((await bob(`/u/${alice.pen}`)).status, 404);
  assert.equal((await bob(`${goal}/notes`, { body: 'let me in' })).status, 404);
  assert.ok(!(await alice(goal)).body.includes('Try five pages only'));
  await alice(`/block/${bob.pen}`, {});
  assert.equal((await bob(goal)).status, 200);
});

test('recovery code resets the password once', async () => {
  const stranger = client();
  const form = { username: 'bob_secret', password: 'a-new-password', code: bob.code };
  assert.equal((await stranger('/recover', { ...form, code: 'wrong' })).status, 401);
  assert.equal((await stranger('/recover', form)).status, 200);
  assert.equal((await stranger('/recover', form)).status, 401);
  assert.equal((await bob('/today')).location, '/login', 'old sessions end');
  assert.equal((await bob('/login', form)).status, 303);
});

test('odd input is refused without crashing', async () => {
  assert.equal((await alice('/goals/99999999999999')).status, 404);
  assert.equal((await alice('/report', { target: 'members', id: '1' })).status, 400);
  assert.equal((await alice('/?q=%25%27%00&page=-1&topic=constructor')).status, 200);
});

test('deleting an account removes its writing', async () => {
  await alice('/me/delete', { password: 'long-password' });
  assert.equal((await carol(goal)).status, 404);
});
