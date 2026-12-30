const { html } = require('../html');
const { ago, csrf, action, report, careBox } = require('../parts');

const ROOMS = {
  checkin: ['Daily check-in', 'Say what you plan to do today.'],
  health: ['Health', 'Movement, sleep, food.'],
  study: ['Study', 'Reading, exams, focus.'],
  work: ['Work and money', 'Career steps, saving, spending.'],
  focus: ['Focus hour', 'Say your task, work for an hour, then report back.'],
  restart: ['Starting again', 'For after a missed day or a bad week.'],
};

const roomsPage = (busy, alias) => html`
<h1>Rooms</h1>
<p>Talk without your profile. Today you are <b>${alias}</b>. Your name changes at midnight UTC, and messages are removed after a day.</p>
<ul class="envelopes">${Object.entries(ROOMS).map(([key, [name, about]]) => html`<li><a class="envelope" href="/rooms/${key}">
  <span class="lines"><span class="subject">${name}</span><span class="preview">${about}</span></span>
  <span class="when">${busy[key] ? `${busy[key]} wrote in the last hour` : 'Quiet now'}</span></a></li>`)}</ul>
<p><a href="/bottles">Bottles</a></p>
<p><a href="/forums">Private forums</a></p>`;

const chatLog = (me, log) => html`${log.length
  ? log.map((m) => html`<div class="line ${m.mine ? 'own' : ''}">
      <p class="meta"><b>${m.mine ? `${m.alias} (you)` : m.alias}</b> <span>${ago(m.created_at)}</span></p>
      <p class="latest">${m.body}</p>
      ${!m.mine && html`<div class="actions">${action(me, `/chat/${m.id}/hide`, 'Hide this person today', { kind: 'link' })}${report(me, 'chat', m.id)}</div>`}
    </div>`)
  : html`<p class="empty">Nobody has written today. Start with what you plan to do.</p>`}`;

const roomPage = ({ me, focus, key, alias, log, care }) => html`
${care && careBox()}
<p><a href="/rooms">All rooms</a></p>
<h1>${ROOMS[key][0]}</h1>
<p class="meta"><span>${ROOMS[key][1]}</span> <span>You are <b>${alias}</b> today</span></p>
${focus && html`<p class="box">${focus.live ? html`<b>A focus hour is on now.</b> Say what you're working on.` : html`Focus hours start at ${focus.slots.map((s) => `${s.at} (${s.name})`).join(' and ')}, your time.`}</p>`}
<div id="log" class="chat-log" data-src="/rooms/${key}/log" aria-live="polite">${chatLog(me, log)}</div>
<form method="post" action="/rooms/${key}" class="panel say" id="say">${csrf(me)}
  <label>Your message <textarea name="body" required maxlength="500" rows="2"></textarea></label>
  <button>Send</button></form>
<p class="hint">Don't share names, numbers or places. The people who run the site can tell which account wrote a message.</p>
<script src="/chat.js"></script>`;

module.exports = { ROOMS, roomsPage, roomPage, chatLog };
