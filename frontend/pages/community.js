const { html } = require('../html');
const { ago, avatar, csrf, action, goalCard } = require('../parts');
const { graph } = require('../graph');

const TABS = { active: 'Open', done: 'Achieved', rest: 'Set aside' };

const memberPage = ({ me, member, goals, keeping, blocked, activity, tab }) => {
  const shown = goals.filter((g) => g.status === tab);
  return html`
<h1 class="profile">${avatar(member.pen, 72)} ${member.pen}</h1>
${member.id !== me.id && html`<div class="actions">
  ${!blocked && html`<a class="button" href="/letterbox/${member.pen}">Write a letter</a>`}
  ${!blocked && action(me, `/follow/${member.pen}`, keeping ? 'Stop keeping up' : 'Keep up with them')}
  ${action(me, `/block/${member.pen}`, blocked ? 'Unblock' : 'Block')}
</div>`}
${blocked ? html`<p class="empty">You blocked this writer. Neither of you sees the other's writing.</p>` : html`
<section class="box"><h2>Activity</h2>${graph(activity)}</section>
<nav class="tabs" aria-label="Resolutions by state">${Object.entries(TABS).map(([key, label]) => html`<a href="/u/${member.pen}?tab=${key}" aria-current="${tab === key ? 'page' : 'false'}">${label} <code>${goals.filter((g) => g.status === key).length}</code></a>`)}</nav>
${shown.length ? shown.map((g) => goalCard(me, g, `/u/${member.pen}`)) : html`<p class="empty">Nothing here yet.</p>`}`}`;
};

const mailPage = (notices) => html`
<h1>Notifications</h1>
${notices.length
  ? notices.map((n) => html`<div class="entry ${n.seen ? '' : 'unread'}"><p><a href="${n.link}">${n.text}</a></p><p class="meta">${n.seen ? '' : 'New, '}${ago(n.created_at)}</p></div>`)
  : html`<p class="empty">Nothing yet. Respond to someone's resolution and they often respond to yours.</p>`}`;

const reportedPage = () => html`<h1>Report sent</h1><p>Thank you. Posts reported by several people are hidden until a moderator looks. You can also block the writer from their page.</p><p><a href="/">Back to the open pages</a></p>`;

const adminPage = (me, reports) => html`
<h1>Moderation</h1>
${reports.length
  ? reports.map((r) => html`<section class="panel">
      <p class="meta">Reported ${r.label} <span>${r.n} reports</span> ${r.hidden && html`<span>hidden now</span>`}</p>
      <p class="latest">${r.text}</p>
      <form method="post" action="/admin" class="row">${csrf(me)}<input type="hidden" name="target" value="${r.target}"><input type="hidden" name="id" value="${r.id}">
        <button class="danger" name="action" value="remove">Remove ${r.label}</button>
        <button class="quiet" name="action" value="keep">Keep it</button></form>
    </section>`)
  : html`<p class="empty">Nothing has been reported.</p>`}`;

module.exports = { memberPage, mailPage, reportedPage, adminPage };
