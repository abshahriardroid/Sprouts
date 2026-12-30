// Reasons to come back: a question each day, a look at your week, and a reminder.
const { get, all, run } = require('../db');
const { fail, text, limit, route, redirect, render } = require('../http');
const { dayIn, addDays } = require('../dates');
const q = require('../queries');
const { care } = require('./goals');
const { todaysQuestion } = require('../questions');
const pages = require('../../frontend/pages/habits');

route('GET', /^\/question$/, async ({ res, me, url }) => {
  const { day, question } = todaysQuestion();
  const mine = await get('SELECT body FROM answers WHERE member_id = ? AND day = ?', me.id, day);
  // Others' answers open once you've given yours, so nobody just copies.
  const others = mine ? await all(`SELECT a.id, a.body, m.pen, a.member_id = ? AS mine FROM answers a JOIN members m ON m.id = a.member_id
    WHERE a.day = ? AND ${q.visible(me, 'a')} ORDER BY a.id DESC LIMIT 100`, me.id, day) : [];
  const { n } = await get('SELECT COUNT(*) AS n FROM answers WHERE day = ?', day);
  render(res, me, "Today's question", pages.questionPage({ me, question, mine, others, total: n, care: url.searchParams.has('care') }));
});

route('POST', /^\/question$/, async ({ res, me, form }) => {
  limit(`answer:${me.id}`, 10, 60);
  const body = text(form, 'body', 500, { label: 'your answer' });
  await run('INSERT INTO answers (member_id, day, body, created_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING', me.id, todaysQuestion().day, body, Date.now());
  redirect(res, `/question${care(body)}`);
});

// The Monday that starts the week containing `day`.
const monday = (day) => addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));

route('GET', /^\/week$/, async ({ res, me }) => {
  const today = dayIn(me.timezone);
  const week = monday(today);
  const goals = await q.goals(me, "g.member_id = ? AND g.status = 'active'", [me.id], 'ORDER BY g.id DESC');
  const since = Date.now() - 7 * 86400000;
  const got = await get(`SELECT
    (SELECT COUNT(*) FROM notes n JOIN goals g ON g.id = n.goal_id WHERE g.member_id = ? AND n.member_id <> ? AND n.created_at >= ?) AS responses,
    (SELECT COUNT(*) FROM messages WHERE to_id = ? AND NOT hidden AND created_at >= ?) AS letters,
    (SELECT COUNT(*) FROM answers WHERE member_id = ? AND day >= ?) AS answers`, me.id, me.id, since, me.id, since, me.id, addDays(today, -6));
  const intention = async (w) => (await get('SELECT body FROM intentions WHERE member_id = ? AND week = ?', me.id, w))?.body;
  render(res, me, 'Your week', pages.weekPage({ kept: await q.keptDays(me), me, goals, got, current: await intention(week), previous: await intention(addDays(week, -7)) }));
});

route('POST', /^\/week$/, async ({ res, me, form }) => {
  await run('INSERT INTO intentions VALUES (?, ?, ?) ON CONFLICT (member_id, week) DO UPDATE SET body = excluded.body',
    me.id, monday(dayIn(me.timezone)), text(form, 'body', 200, { label: 'your focus' }));
  redirect(res, '/week');
});

// A daily calendar event: a reminder that needs no email and no permission.
route('GET', /^\/reminder$/, ({ res, me, url }) => {
  const time = url.searchParams.get('time') || '';
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time) || fail(400, 'Choose a time for the reminder.');
  const stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, '');
  res.writeHead(200, { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'attachment; filename="sprout-reminder.ics"' });
  res.end(['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Sprout//EN', 'BEGIN:VEVENT', `UID:sprout-${stamp}-${me.id}@sprout`, `DTSTAMP:${stamp}`,
    `DTSTART:${dayIn(me.timezone).replace(/-/g, '')}T${match[1]}${match[2]}00`, 'DURATION:PT5M', 'RRULE:FREQ=DAILY', "SUMMARY:Sprout: record today's entry",
    'BEGIN:VALARM', 'ACTION:DISPLAY', "DESCRIPTION:Record today's entry", 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n'));
});
