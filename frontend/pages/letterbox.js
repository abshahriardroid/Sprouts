const { html } = require('../html');
const { ago, avatar, csrf, action, report, careBox } = require('../parts');

function boxPage(me, rows) {
  const requests = rows.filter((r) => !r.answered);
  const open = rows.filter((r) => r.answered);
  const row = (r) => html`<li><a class="envelope ${r.unseen ? 'unread' : ''}" href="/letterbox/${r.pen}">
    ${avatar(r.pen, 40)}
    <span class="lines"><b>${r.pen}</b><span class="subject">${r.subject || 'No subject'}</span><span class="preview">${r.mine ? 'You: ' : ''}${r.body.slice(0, 90)}</span></span>
    <span class="when">${ago(r.created_at)}${r.unseen > 0 && html` <b class="badge">${r.unseen} new</b>`}</span></a></li>`;
  return html`
<h1>Letterbox</h1>
<p class="hint">Longer than a text, lighter than email. Only you and the other person are shown these letters.</p>
<form method="post" action="/letterbox" class="panel row">${csrf(me)}
  <label>Write to <input name="to" required maxlength="60" placeholder="Their made-up name"></label><button>Start a letter</button></form>
${requests.length > 0 && html`<h2>New people</h2><p class="hint">They have written to you for the first time. Reply to accept, or block them from their letter.</p><ul class="envelopes">${requests.map(row)}</ul>`}
<h2>Your correspondence</h2>
${open.length ? html`<ul class="envelopes">${open.map(row)}</ul>` : html`<p class="empty box">No letters yet. Choose "Write a letter" on anyone's resolution.</p>`}`;
}

function threadPage({ me, other, letters, waiting, care }) {
  const last = letters.at(-1);
  const subject = last?.subject ? (last.subject.startsWith('Re: ') ? last.subject : `Re: ${last.subject}`).slice(0, 100) : '';
  const theirs = letters.some((l) => !l.mine);
  return html`
${care && careBox()}
<p><a href="/letterbox">All letters</a></p>
<h1 class="profile">${avatar(other.pen, 48)} ${other.pen}</h1>
<p><a href="/u/${other.pen}">See their resolutions</a></p>
${letters.map((l, i) => html`<article class="letter-card ${l.mine ? 'own' : ''}" id="${i === letters.length - 1 ? 'latest' : `m${l.id}`}">
  <p class="meta"><b>${l.mine ? 'You' : other.pen}</b> <span>${ago(l.created_at)}</span></p>
  ${l.subject && html`<h2>${l.subject}</h2>`}
  <p class="latest">${l.body}</p>
  ${!l.mine && report(me, 'messages', l.id)}
</article>`)}
${waiting
  ? html`<p class="box">Your letter is delivered. You can write again once ${other.pen} replies.</p>`
  : html`<form method="post" action="/letterbox/${other.pen}" class="panel">${csrf(me)}
    <label>Subject <small>Optional</small><input name="subject" maxlength="100" value="${subject}"></label>
    <label>Your letter <textarea name="body" required maxlength="3000" rows="6"></textarea></label>
    <button>Send letter</button></form>`}
${theirs && action(me, `/block/${other.pen}`, `Block ${other.pen}`, { kind: 'link' })}`;
}

module.exports = { boxPage, threadPage };
