const { html } = require('../html');
const { TOPICS, ago, count, csrf, action, report, careBox, topicOptions } = require('../parts');
const { plant } = require('../plant');

const circlesPage = ({ me, adult, rows, max, length }) => html`
<h1>Circles</h1>
<p>Up to eight people working on the same kind of thing, for ${length} days. Everyone gets a made-up name.</p>
${rows.length > 0 && html`<ul class="envelopes">${rows.map((c) => html`<li><a class="envelope ${c.unseen ? 'unread' : ''}" href="/circles/${c.id}">
  <span class="lines"><span class="subject">${TOPICS[c.topic]} circle</span><span class="preview">${c.people === 1 ? 'Just you so far' : `${c.people} people`}</span></span>
  <span class="when">${c.unseen > 0 ? html`<b class="badge">${c.unseen} new</b>` : 'Open'}</span></a></li>`)}</ul>`}
${rows.length < max && html`<form method="post" action="/circles" class="panel">${csrf(me)}
  <label>What are you working on? <select name="topic">${topicOptions()}</select></label>
  ${!adult && html`<label class="check-line"><input type="checkbox" name="adult" value="yes" required> I am 18 or older</label>`}
  <button>Join a circle</button></form>`}`;

const circleLog = (me, log) => html`${log.length
  ? log.map((m) => html`<div class="line ${m.mine ? 'own' : ''}">
      <p class="meta"><b>${m.mine ? `${m.name} (you)` : m.name}</b> <span>${ago(m.created_at)}</span></p>
      <p class="latest">${m.body}</p>${!m.mine && report(me, 'circle_messages', m.id)}</div>`)
  : html`<p class="empty">Say what you want to have done in 30 days.</p>`}`;

const circlePage = ({ me, circle, members, log, dayNumber, length, care }) => {
  const self = members.find((m) => m.mine);
  return html`
${care && careBox()}
<p><a href="/circles">All circles</a></p>
<h1>${TOPICS[circle.topic]} circle</h1>
<p class="meta"><span>Day ${dayNumber} of ${length}</span> <span>You are <b>${circle.name}</b></span></p>
<section class="box"><h2>Your circle's garden</h2><p class="hint">Each plant grows with the days marked in this circle.</p>
  <ul class="roster">${members.map((m) => html`<li class="${m.kept ? 'kept' : ''}">${plant(m.total, 64)}<b>${m.mine ? `${m.name} (you)` : m.name}</b><span>${m.kept ? 'Kept it' : 'Not yet'}</span><small>${count(m.total, 'day')}</small></li>`)}</ul>
  ${action(me, `/circles/${circle.id}/kept`, self.kept ? "Undo today's mark" : 'I kept it today', { kind: self.kept ? 'quiet' : '' })}
</section>
<div id="log" class="chat-log" data-src="/circles/${circle.id}/log" aria-live="polite">${circleLog(me, log)}</div>
<form method="post" action="/circles/${circle.id}" class="panel say" id="say">${csrf(me)}
  <label>Your message <textarea name="body" required maxlength="600" rows="2"></textarea></label><button>Send</button></form>
<details><summary>Leave this circle</summary>${action(me, `/circles/${circle.id}/leave`, 'Leave circle', { kind: 'danger' })}</details>
<script src="/chat.js"></script>`;
};

const howPage = ({ me, rows, topic }) => html`
<h1>How I did it</h1>
<p>Short notes from people who finished a resolution.</p>
<nav class="tabs" aria-label="Topics"><a href="/how" aria-current="${topic ? 'false' : 'page'}">All</a>
  ${Object.entries(TOPICS).map(([key, name]) => html`<a href="/how?topic=${key}" aria-current="${topic === key ? 'page' : 'false'}">${name}</a>`)}</nav>
${rows.length
  ? rows.map((l) => html`<article class="note"><p class="meta"><a href="/goals/${l.goal_id}">${l.title}</a> <span>${TOPICS[l.topic]}</span></p>
      <p class="latest">${l.body}</p>${!l.mine && report(me, 'lessons', l.id)}</article>`)
  : html`<p class="empty box">No notes yet. Finish a resolution and write the first.</p>`}`;

module.exports = { circlesPage, circlePage, circleLog, howPage };
