const { html } = require('../html');
const { TOPICS, ago, count, who, csrf, action, report, careBox } = require('../parts');

const opinionCard = (me, o, back) => html`
<article class="post opinion" id="o${o.id}">
  <p class="meta">${who(o.pen)} <span class="tag">Opinion</span> <a class="topic" href="/?topic=${o.topic}">${TOPICS[o.topic]}</a> <span>${ago(o.created_at)}</span></p>
  <p class="said">${o.body}</p>
  <div class="bar">
    ${o.mine ? html`<span>${count(o.agrees, 'agreement')}</span>`
      : action(me, `/opinions/${o.id}/agree`, `${o.agreed ? 'Agreed' : 'Agree'} ${o.agrees}`, { kind: o.agreed ? 'pill on' : 'pill', fields: { back: `${back}#o${o.id}` } })}
    <a href="/opinions/${o.id}">${o.reply_count === 1 ? '1 reply' : `${o.reply_count} replies`}</a>
  </div>
</article>`;

const opinionPage = ({ me, o, replies, care }) => html`
${care && careBox()}
<p><a href="/">Back to home</a></p>
<h1>Opinion</h1>
${o.hidden && html`<p class="error">Reports have hidden this from others until a moderator looks at it.</p>`}
${opinionCard(me, o, `/opinions/${o.id}`)}
<div class="actions">${o.mine ? action(me, `/opinions/${o.id}/delete`, 'Delete post', { kind: 'link' }) : report(me, 'opinions', o.id)}</div>
<h2>Replies</h2>
${replies.length
  ? replies.map((r) => html`<div class="comment"><p class="meta">${who(r.pen)} <span>${ago(r.created_at)}</span></p><p class="latest">${r.body}</p>${!r.mine && report(me, 'opinion_replies', r.id)}</div>`)
  : html`<p class="empty">No replies yet.</p>`}
<form method="post" action="/opinions/${o.id}/replies" class="panel">${csrf(me)}
  <label>Your reply <textarea name="body" required maxlength="600" rows="3"></textarea></label><button>Reply</button></form>`;

module.exports = { opinionCard, opinionPage };
