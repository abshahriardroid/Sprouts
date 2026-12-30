const crypto = require('node:crypto');
const { promisify } = require('node:util');
const { get, run } = require('../db');
const { HttpError, fail, sha, limit, route, redirect, render } = require('../http');
const { validZone } = require('../dates');
const pages = require('../../frontend/pages/auth');
const onboarding = require('../../frontend/pages/onboarding');

const scrypt = promisify(crypto.scrypt);
const SESSION_DAYS = 30;

async function hashPassword(pw, salt = crypto.randomBytes(16).toString('hex')) {
  return `${salt}:${(await scrypt(pw, salt, 64)).toString('hex')}`;
}
async function checkPassword(pw, stored) {
  const again = await hashPassword(String(pw || '').slice(0, 200), stored.split(':')[0]);
  return crypto.timingSafeEqual(Buffer.from(again), Buffer.from(stored));
}
const newCode = () => crypto.randomBytes(10).toString('hex').match(/.{5}/g).join('-');
const codeHash = (code) => sha(String(code || '').toLowerCase().replace(/[^a-f0-9]/g, ''));
const checkNewPassword = (pw) => (pw.length < 8 || pw.length > 200) && fail(400, 'Use a password of 8 to 200 characters.');

function randomPen() {
  const pick = (list) => list[crypto.randomInt(list.length)];
  const a = ['Quiet', 'Brave', 'Steady', 'Curious', 'Gentle', 'Bright', 'Patient', 'Bold', 'Calm', 'Hopeful', 'Early', 'Sunny'];
  const b = ['Otter', 'Maple', 'Heron', 'Fern', 'Badger', 'Comet', 'Willow', 'Finch', 'River', 'Cedar', 'Panda', 'Lark'];
  return `${pick(a)}${pick(b)}${crypto.randomInt(1000, 10000)}`;
}
async function freePen() {
  let pen = randomPen();
  while (await get('SELECT 1 FROM members WHERE lower(pen) = lower(?)', pen)) pen = randomPen();
  return pen;
}

const cookie = (value, maxAge) => `sid=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`;
async function startSession(res, memberId) {
  const token = crypto.randomBytes(32).toString('hex');
  await run('DELETE FROM sessions WHERE expires < ?', Date.now());
  await run('INSERT INTO sessions VALUES (?, ?, ?, ?)', sha(token), memberId, crypto.randomBytes(24).toString('hex'), Date.now() + SESSION_DAYS * 86400000);
  res.setHeader('Set-Cookie', cookie(token, SESSION_DAYS * 86400));
}
const endSession = (res) => res.setHeader('Set-Cookie', cookie('', 0));

route('GET', /^\/welcome$/, ({ res, me, url }) => {
  if (me) return redirect(res, '/');
  const step = Math.min(onboarding.STEPS.length, Math.max(1, parseInt(url.searchParams.get('step'), 10) || 1));
  render(res, null, 'Welcome', onboarding.welcomeSteps(step));
}, { open: true });
route('GET', /^\/start$/, ({ res, me }) => render(res, me, 'Your first goal', onboarding.startPage(me)));

const titles = { signup: 'Open a notebook', login: 'Sign in', recover: 'Reset password' };
for (const [mode, title] of Object.entries(titles)) {
  route('GET', new RegExp(`^/${mode}$`), ({ res, me }) => (me ? redirect(res, '/') : render(res, null, title, pages.authPage(mode))), { open: true });
}
// Signed-out forms show their errors on the same page.
const openForm = (mode, handler) => route('POST', new RegExp(`^/${mode}$`), async (ctx) => {
  const username = (ctx.form.get('username') || '').trim();
  try {
    await handler(ctx, username);
  } catch (e) {
    if (!(e instanceof HttpError)) throw e;
    render(ctx.res, null, titles[mode], pages.authPage(mode, { username }), { status: e.status, error: e.message });
  }
}, { open: true });

openForm('signup', async ({ res, form, ip }, username) => {
  limit(`signup:${ip}`, 10, 60);
  const password = form.get('password') || '';
  if (!/^\w{3,30}$/.test(username)) fail(400, 'Use 3 to 30 letters, numbers or _ for your sign-in name.');
  checkNewPassword(password);
  const taken = 'That sign-in name is taken. Try another.';
  if (await get('SELECT 1 FROM members WHERE lower(username) = lower(?)', username)) fail(409, taken);
  const code = newCode();
  const tz = validZone(form.get('timezone')) ? form.get('timezone') : 'UTC';
  const hash = await hashPassword(password);
  const pen = await freePen();
  let member;
  try {
    member = await get('INSERT INTO members (username, password, recovery, pen, timezone) VALUES (?, ?, ?, ?, ?) RETURNING id', username, hash, codeHash(code), pen, tz);
  } catch (e) {
    if (e.code === '23505') fail(409, taken);
    throw e;
  }
  await startSession(res, member.id);
  render(res, null, 'Save your recovery code', pages.welcomePage(pen, code, '/start'));
});

openForm('login', async ({ res, form, ip }, username) => {
  limit(`login:${ip}`, 30, 15);
  limit(`login:${ip}:${username.toLowerCase()}`, 8, 15);
  const member = await get('SELECT * FROM members WHERE lower(username) = lower(?)', username.replace(/\0/g, ''));
  if (!member || !(await checkPassword(form.get('password'), member.password))) fail(401, "That sign-in name and password don't match. Try again.");
  if (validZone(form.get('timezone'))) await run('UPDATE members SET timezone = ? WHERE id = ?', form.get('timezone'), member.id);
  await startSession(res, member.id);
  redirect(res, '/');
});

openForm('recover', async ({ res, form, ip }, username) => {
  limit(`recover:${ip}`, 10, 60);
  const password = form.get('password') || '';
  checkNewPassword(password);
  const member = await get('SELECT id, pen FROM members WHERE lower(username) = lower(?) AND recovery = ?', username.replace(/\0/g, ''), codeHash(form.get('code')));
  if (!member) fail(401, "That sign-in name and recovery code don't match. Check both and try again.");
  const code = newCode();
  await run('UPDATE members SET password = ?, recovery = ? WHERE id = ?', await hashPassword(password), codeHash(code), member.id);
  await run('DELETE FROM sessions WHERE member_id = ?', member.id);
  await startSession(res, member.id);
  render(res, null, 'Save your new recovery code', pages.welcomePage(member.pen, code));
});

route('POST', /^\/logout$/, async ({ res, me }) => {
  await run('DELETE FROM sessions WHERE token_hash = ?', me.token_hash);
  endSession(res);
  redirect(res, '/login');
});

module.exports = { hashPassword, checkPassword, newCode, codeHash, endSession };
