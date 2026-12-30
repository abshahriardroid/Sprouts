// Private things: your cover page, badges, letters to your future self and account settings.
const { get, all, run } = require('../db');
const { fail, asId, text, limit, route, redirect, render } = require('../http');
const { dayIn, addDays, validDay } = require('../dates');
const q = require('../queries');
const { care } = require('./goals');
const { tidy } = require('./forums');
const { checkPassword, newCode, codeHash, endSession } = require('./auth');
const pages = require('../../frontend/pages/me');

route('GET', /^\/me$/, async ({ res, me }) => render(res, me, 'My cover', pages.coverPage({
  me,
  totals: await q.totals(me),
  activity: await q.activity(me, me.id, me.timezone),
  keeping: await all('SELECT pen FROM follows f JOIN members m ON m.id = f.followed_id WHERE f.member_id = ? ORDER BY pen', me.id),
  blocked: await all('SELECT pen FROM blocks b JOIN members m ON m.id = b.blocked_id WHERE b.member_id = ? ORDER BY pen', me.id),
})));

route('GET', /^\/letters$/, async ({ res, me, url }) => {
  const today = dayIn(me.timezone);
  // A sealed letter's words are not even read from the database until its day.
  const letters = await all('SELECT id, opens_on, written_on, CASE WHEN opens_on <= ? THEN body END AS body FROM letters WHERE member_id = ? ORDER BY opens_on', today, me.id);
  render(res, me, 'Letters', pages.lettersPage({ me, letters, earliest: addDays(today, 1), care: url.searchParams.has('care') }));
});
route('POST', /^\/letters$/, async ({ res, me, form }) => {
  limit(`letter:${me.id}`, 10, 60);
  const body = text(form, 'body', 3000, { label: 'your letter' });
  const opens = form.get('opens_on');
  const today = dayIn(me.timezone);
  if (!validDay(opens) || opens <= today) fail(400, 'Choose a day after today for the letter to open.');
  await run('INSERT INTO letters (member_id, body, opens_on, written_on) VALUES (?, ?, ?, ?)', me.id, body, opens, today);
  redirect(res, `/letters${care(body)}`);
});
route('POST', /^\/letters\/(\d+)\/delete$/, async ({ res, me, params: [id] }) => {
  await run('DELETE FROM letters WHERE id = ? AND member_id = ?', asId(id), me.id);
  redirect(res, '/letters');
});

const confirmPassword = async (me, form) => {
  limit(`confirm:${me.id}`, 5, 15);
  const { password } = await get('SELECT password FROM members WHERE id = ?', me.id);
  if (!(await checkPassword(form.get('password'), password))) fail(401, "That password doesn't match. Nothing was changed.");
};
route('POST', /^\/me\/recovery$/, async ({ res, me, form }) => {
  await confirmPassword(me, form);
  const code = newCode();
  await run('UPDATE members SET recovery = ? WHERE id = ?', codeHash(code), me.id);
  render(res, me, 'Your new recovery code', pages.codePage(me.pen, code));
});
route('POST', /^\/me\/delete$/, async ({ res, me, form }) => {
  await confirmPassword(me, form);
  await run('DELETE FROM members WHERE id = ?', me.id);
  await tidy();
  endSession(res);
  redirect(res, '/signup');
});

route('GET', /^\/rules$/, ({ res, me }) => render(res, me, 'Rules and privacy', require('../../frontend/pages/rules')()), { open: true });
