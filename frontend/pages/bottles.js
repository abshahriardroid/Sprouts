const { html } = require('../html');
const { TOPICS, ago, csrf, action, report, careBox, topicOptions } = require('../parts');

function shorePage({ me, adult, rows }) {
  const intro = html`<h1>Bottles</h1>
<p>Write about what is hard today. One stranger finds it and can write back. Nobody's name is shown, and it carries on only if you both keep writing.</p>`;
  if (!adult) {
    return html`${intro}<form method="post" action="/bottles/adult" class="panel">${csrf(me)}
  <label class="check-line"><input type="checkbox" name="adult" value="yes" required> I am 18 or older</label><button>Go to the shore</button></form>`;
  }
  const row = (b) => html`<li><a class="envelope ${b.unseen ? 'unread' : ''}" href="/bottles/${b.id}">
  <span class="lines"><span class="subject">${b.wrote ? 'You wrote' : 'You found'}</span><span class="preview">${b.body.slice(0, 90)}</span></span>
  <span class="when">${b.unseen > 0 ? html`<b class="badge">${b.unseen} new</b>` : b.wrote && !b.found ? 'Still drifting' : TOPICS[b.topic]}</span></a></li>`;
  return html`${intro}
<section class="box shore"><h2>Someone else's bottle</h2><p class="hint">Picking one up is a small kindness. Write back, or put it back.</p>
  ${action(me, '/bottles/find', 'Pick up a bottle', { kind: '' })}</section>
<form method="post" action="/bottles" class="panel">${csrf(me)}
  <label>Your bottle <small>Leave out names, places and contact details. Up to three a day.</small><textarea name="body" required maxlength="600" rows="4" placeholder="I want to skip my run tonight because..."></textarea></label>
  <label>Topic <select name="topic">${topicOptions()}</select></label>
  <button>Throw it in</button></form>
${rows.length > 0 && html`<h2>Your bottles</h2><ul class="envelopes">${rows.map(row)}</ul>`}`;
}

const replyLog = (me, bottle, log) => html`${log.map((m) => html`<div class="line ${m.mine ? 'own' : ''}">
  <p class="meta"><b>${m.mine ? 'You' : bottle.wrote ? 'The finder' : 'The writer'}</b> <span>${ago(m.created_at)}</span></p>
  <p class="latest">${m.body}</p>
  ${!m.mine && report(me, 'bottle_messages', m.id)}</div>`)}`;

const bottlePage = ({ me, bottle, log, waiting, care }) => html`
${care && careBox()}
<p><a href="/bottles">Back to the shore</a></p>
<h1>${bottle.wrote ? 'Your bottle' : 'A bottle you found'}</h1>
<article class="note"><p class="meta"><span>${TOPICS[bottle.topic]}</span> <span>${ago(bottle.created_at)}</span></p><p class="latest">${bottle.body}</p>
  ${!bottle.wrote && report(me, 'bottles', bottle.id)}</article>
<div id="log" class="chat-log" data-src="/bottles/${bottle.id}/log" aria-live="polite">${replyLog(me, bottle, log)}</div>
${waiting
  ? html`<p class="box">${bottle.wrote ? 'Still drifting. You will see a reply here when someone finds it.' : 'Your reply is delivered. The chat opens if they write back.'}</p>`
  : html`<form method="post" action="/bottles/${bottle.id}" class="panel say" id="say">${csrf(me)}
      <label>Your reply <textarea name="body" required maxlength="600" rows="3"></textarea></label><button>Send</button></form>`}
<div class="actions">
  ${!bottle.wrote && !log.length && action(me, `/bottles/${bottle.id}/return`, 'Put it back')}
  ${action(me, `/bottles/${bottle.id}/end`, bottle.wrote ? 'Let it sink' : 'Let it drift away', { kind: 'link' })}
</div>
<script src="/chat.js"></script>`;

module.exports = { shorePage, bottlePage, replyLog };
