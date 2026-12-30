// Anonymous chat rooms. Nothing here links to a profile, and messages last one day.
const crypto = require('node:crypto');
const { get, all, run } = require('../db');
const { fail, asId, text, limit, route, redirect, render } = require('../http');
const { dayIn } = require('../dates');
const { care } = require('./goals');
const pages = require('../../frontend/pages/rooms');
const { nextFocus } = require('../focus');

const DAY = 86400000;
const WORDS = [['Quiet', 'Distant', 'Early', 'Patient', 'Kind', 'Still', 'Clear', 'Warm'], ['Harbour', 'Lantern', 'Meadow', 'Compass', 'Orchard', 'Summit', 'Brook', 'Beacon']];

// Today's alias, made the first time it's needed.
async function aliasOf(me) {
  const day = dayIn('UTC');
  const pick = (list) => list[crypto.randomInt(list.length)];
  await run('INSERT INTO aliases VALUES (?, ?, ?) ON CONFLICT DO NOTHING', me.id, day, `${pick(WORDS[0])} ${pick(WORDS[1])} ${crypto.randomInt(10, 100)}`);
  return (await get('SELECT name FROM aliases WHERE member_id = ? AND day = ?', me.id, day)).name;
}
const room = (key) => (Object.hasOwn(pages.ROOMS, key) ? key : fail(404, "That room doesn't exist."));
// Reported messages stay for the moderator; everything else goes after a day.
const sweep = () => run("DELETE FROM chat WHERE created_at < ? AND id NOT IN (SELECT target_id FROM reports WHERE target = 'chat')", Date.now() - DAY);

const messages = async (me, key) => (await all(`SELECT c.id, c.alias, c.body, c.created_at, c.member_id = ? AS mine FROM chat c
    WHERE c.room = ? AND c.created_at >= ? AND (NOT c.hidden OR c.member_id = ?)
      AND NOT EXISTS (SELECT 1 FROM chat_mutes m WHERE m.member_id = ? AND m.muted_id = c.member_id AND m.day = ?)
    ORDER BY c.id DESC LIMIT 100`, me.id, key, Date.now() - DAY, me.id, me.id, dayIn('UTC'))).reverse();

route('GET', /^\/rooms$/, async ({ res, me }) => {
  await sweep();
  const busy = await all('SELECT room, COUNT(DISTINCT member_id) AS people FROM chat WHERE created_at >= ? GROUP BY room', Date.now() - 3600000);
  render(res, me, 'Rooms', pages.roomsPage(Object.fromEntries(busy.map((b) => [b.room, b.people])), await aliasOf(me)));
});

route('GET', /^\/rooms\/([a-z]+)$/, async ({ res, me, url, params: [key] }) => {
  room(key);
  await sweep();
  render(res, me, pages.ROOMS[key][0], pages.roomPage({ me, focus: key === 'focus' ? nextFocus(me.timezone) : null, key, alias: await aliasOf(me), log: await messages(me, key), care: url.searchParams.has('care') }));
});

// Just the messages, fetched by chat.js while the room is open.
route('GET', /^\/rooms\/([a-z]+)\/log$/, async ({ res, me, params: [key] }) => {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(pages.chatLog(me, await messages(me, room(key))).toString());
});

route('POST', /^\/rooms\/([a-z]+)$/, async ({ res, me, form, params: [key] }) => {
  room(key);
  limit(`chat:${me.id}`, 30, 5);
  const body = text(form, 'body', 500, { label: 'your message' });
  await run('INSERT INTO chat (room, member_id, alias, body, created_at) VALUES (?, ?, ?, ?, ?)', key, me.id, await aliasOf(me), body, Date.now());
  redirect(res, `/rooms/${key}${care(body)}#say`);
});

// Hide one person's messages for the rest of the day, without learning who they are.
route('POST', /^\/chat\/(\d+)\/hide$/, async ({ res, me, params: [id] }) => {
  const m = (await get('SELECT room, member_id FROM chat WHERE id = ?', asId(id))) || fail(404, 'That message is gone.');
  if (m.member_id !== me.id) await run('INSERT INTO chat_mutes VALUES (?, ?, ?) ON CONFLICT DO NOTHING', me.id, m.member_id, dayIn('UTC'));
  redirect(res, `/rooms/${m.room}#say`);
});
