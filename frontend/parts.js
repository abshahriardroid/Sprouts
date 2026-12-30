// Pieces used on several pages.
const { html } = require('./html');

const REACTIONS = { cheer: 'Cheer', metoo: 'Me too', inspired: 'Inspired me' };
// How people can respond to someone's resolution.
const KINDS = {
  cheer: { label: 'Encouragement', did: 'encouraged you on' },
  help: { label: 'Offer of help', did: 'offered help with' },
  opinion: { label: 'Opinion', did: 'shared an opinion on' },
};
const TOPICS = {
  health: 'Health', study: 'Study', career: 'Career', money: 'Money', habits: 'Habits', creative: 'Creative', other: 'Everything else',
};

// What a daily entry can say about the day.
const OUTCOMES = { done: 'Done', partly: 'Partly done', missed: 'Missed' };
const MARKS = { done: 'M3 8.5l3.2 3.2L13 5', partly: 'M4 8h8', missed: 'M4.5 4.5l7 7M11.5 4.5l-7 7', none: '' };
const mark = (state) => html`<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="${MARKS[state]}" fill="none" stroke="currentColor" stroke-width="2"/></svg>`;
const weekday = (day) => 'SMTWTFS'[new Date(`${day}T00:00:00Z`).getUTCDay()];
// The mark of the site: the days themselves, kept, partly kept or missed.
const record = (days, n = 7) => {
  const shown = days.slice(-n);
  const tally = (s) => shown.filter((d) => d.state === s).length;
  return html`<div class="record" role="img" aria-label="Last ${n} days: ${tally('done')} done, ${tally('partly')} partly, ${tally('missed')} missed">${shown.map(
    (d) => html`<span class="day ${d.state}" title="${d.day}: ${OUTCOMES[d.state] || 'No entry'}"><small>${weekday(d.day)}</small>${mark(d.state)}</span>`,
  )}</div>`;
};
const outcomeTag = (outcome) => html`<span class="outcome ${outcome}">${OUTCOMES[outcome]}</span>`;

// The daily entry for one resolution.
const entryForm = (me, g, back) => html`
<form method="post" action="/goals/${g.id}/updates" class="entry-form">${csrf(me)}<input type="hidden" name="back" value="${back}">
  <fieldset class="choices"><legend>How did today go?</legend>${Object.entries(OUTCOMES).map(
    ([key, label]) => html`<label><input type="radio" name="outcome" value="${key}" required> <span>${label}</span></label>`)}</fieldset>
  <label>Your update <small>Optional. What you did, or what got in the way.</small><textarea name="body" maxlength="1000" rows="2"></textarea></label>
  <div class="row-between"><label class="check-line"><input type="checkbox" name="stuck" value="yes"> I would like help with this</label><button>Save today's entry</button></div>
</form>`;

const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const ago = (t) => {
  const m = Math.floor((Date.now() - t) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.floor(m / 60)} h ago`;
  return new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};
const longDay = (day) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

// A masked face whose colour comes from the name. Colours are SVG attributes because the security policy blocks inline styles.
function avatar(pen, size = 28) {
  let h = 0;
  for (const c of pen) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return html`<svg class="avatar" width="${size}" height="${size}" viewBox="0 0 32 32" aria-hidden="true">
    <rect width="32" height="32" rx="9" fill="hsl(${h % 360} 50% 40%)"/>
    <path d="M5 13q11-4 22 0-1 9-7 7l-4-3-4 3q-6 2-7-7z" fill="#fff"/><circle cx="11" cy="15" r="2" fill="#222"/><circle cx="21" cy="15" r="2" fill="#222"/>
  </svg>`;
}
const who = (pen) => html`<a class="who" href="/u/${pen}">${avatar(pen)} <span>${pen}</span></a>`;
const csrf = (me) => html`<input type="hidden" name="csrf" value="${me.csrf}">`;
const topicOptions = (selected) => Object.entries(TOPICS).map(([key, name]) => html`<option value="${key}" ${key === selected ? 'selected' : ''}>${name}</option>`);

// A one-button form.
const action = (me, path, label, { kind = 'quiet', fields = {} } = {}) => html`<form method="post" action="${path}">${csrf(me)}${Object.entries(fields).map(
  ([name, value]) => html`<input type="hidden" name="${name}" value="${value}">`)}<button class="${kind}">${label}</button></form>`;
const report = (me, target, id) => action(me, '/report', 'Report', { kind: 'link', fields: { target, id } });

const careBox = () => html`<div class="care" role="note">
  <h2>You don't have to carry this alone</h2>
  <p>It sounds like things may be very heavy. Your writing is saved. If you might hurt yourself, please contact your local emergency number or a crisis line now.</p>
  <p><a href="https://findahelpline.com" rel="noreferrer noopener" target="_blank">Find a free helpline in your country</a></p>
</div>`;

const stamp = (g) => g.status === 'active' && g.stuck && html`<span class="stamp">Asking for help</span>`;

// Open, achieved or set aside, like the state of an issue.
const STATES = { active: ['open', 'In progress'], done: ['done', 'Achieved'], rest: ['rest', 'Set aside'] };
const state = (g) => { const [cls, label] = STATES[g.status]; return html`<span class="state ${cls}">${label}</span>`; };

const goalCard = (me, g, back) => html`
<article class="post" id="g${g.id}">
  <p class="meta">${who(g.pen)} <a class="topic" href="/?topic=${g.topic}">${TOPICS[g.topic]}</a> <span>${ago(g.active_at)}</span></p>
  <h2><a href="/goals/${g.id}">${g.title}</a></h2>
  <p class="meta">${state(g)} <span>Day ${g.dayNumber}</span> <span>${g.streak} day streak</span> ${g.came_back && html`<span class="tag">Back after a break</span>`} ${stamp(g)}</p>
  ${g.latest_outcome
    ? html`<div class="latest-entry">${outcomeTag(g.latest_outcome)} ${g.latest && html`<p class="latest">${g.latest}</p>`}</div>`
    : g.why && html`<p class="latest">${g.why}</p>`}
  ${record(g.days)}
  <div class="bar">
    ${!g.mine && html`<form method="post" action="/goals/${g.id}/react">${csrf(me)}<input type="hidden" name="type" value="cheer"><input type="hidden" name="back" value="${back}#g${g.id}">
      <button class="cheer ${g.cheered ? 'on' : ''}" aria-pressed="${g.cheered ? 'true' : 'false'}">${g.cheered ? 'Cheering' : 'Cheer'} <b>${g.cheers}</b></button></form>`}
    ${g.mine && html`<span>${count(g.cheers, 'cheer')}</span>`}
    <a href="/goals/${g.id}#notes">${count(g.note_count, 'response')}</a>
    ${!g.mine && [html`<a href="/goals/${g.id}?respond=help#notes">Offer help</a>`, html`<a href="/goals/${g.id}?respond=opinion#notes">Give an opinion</a>`, html`<a href="/letterbox/${g.pen}">Write a letter</a>`]}
  </div>
</article>`;

module.exports = { OUTCOMES, record, outcomeTag, entryForm, state, KINDS, REACTIONS, TOPICS, count, ago, longDay, avatar, who, csrf, topicOptions, action, report, careBox, stamp, goalCard };
