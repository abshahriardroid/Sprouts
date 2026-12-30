const { html } = require('../html');
const { ago, who, csrf, action, report, careBox, goalCard, count } = require('../parts');

const forumsPage = ({ me, forums, invites }) => html`
<h1>Forums</h1>
<p>Private rooms for the people you choose.</p>
${invites.length > 0 && html`<h2>Invitations</h2>${invites.map((f) => html`<div class="entry"><h3>${f.name}</h3>${f.about && html`<p>${f.about}</p>`}
  <div class="actions">${action(me, `/forums/${f.id}/accept`, 'Join', { kind: '' })} ${action(me, `/forums/${f.id}/leave`, 'No thanks')}</div></div>`)}`}
<h2>Your forums</h2>
${forums.length ? forums.map((f) => html`<div class="entry"><h3><a href="/forums/${f.id}">${f.name}</a></h3><p class="meta">${count(f.size, 'member')}</p>${f.about && html`<p>${f.about}</p>`}</div>`)
    : html`<p class="empty">You're not in a forum yet. Start one below and invite people by name.</p>`}
<h2>Start a forum</h2>
<form method="post" action="/forums" class="panel">${csrf(me)}
  <label>Forum name <input name="name" required maxlength="60" placeholder="Morning runners"></label>
  <label>What is it for? <small>Optional</small><input name="about" maxlength="300"></label>
  <label>Who do you want in it? <small>Their names, separated by spaces or commas. You can add more later.</small><textarea name="members" rows="2" maxlength="1000"></textarea></label>
  <button>Create forum</button></form>`;

const invitePage = ({ me, forum }) => html`
<h1>${forum.name}</h1>
<p>You've been invited. ${forum.about}</p>
<div class="actions">${action(me, `/forums/${forum.id}/accept`, 'Join this forum', { kind: '' })} ${action(me, `/forums/${forum.id}/leave`, 'No thanks')}</div>`;

const forumPage = ({ me, forum, members, threads, goals }) => {
  const owner = forum.owner_id === me.id;
  return html`
<p><a href="/forums">All forums</a></p>
<h1>${forum.name}</h1>
${forum.about && html`<p>${forum.about}</p>`}
<h2>Start a discussion</h2>
<form method="post" action="/forums/${forum.id}/threads" class="panel">${csrf(me)}
  <label>Title <input name="title" required maxlength="120"></label>
  <label>Message <textarea name="body" required maxlength="2000" rows="3"></textarea></label>
  ${goals.length > 0 && html`<label>Attach one of your resolutions <small>Optional. It shows your name on it.</small>
    <select name="goal"><option value="">None</option>${goals.map((g) => html`<option value="${g.id}">${g.title}</option>`)}</select></label>`}
  <button>Post</button></form>
<h2>Discussions</h2>
${threads.length ? threads.map((t) => html`<div class="entry"><h3><a href="/threads/${t.id}">${t.title}</a></h3><p class="meta">${who(t.pen)} <span>${ago(t.created_at)}</span> <span>${t.replies} ${t.replies === 1 ? 'reply' : 'replies'}</span></p></div>`)
    : html`<p class="empty">No discussions yet.</p>`}
<h2>Members</h2>
<ul class="roll">${members.map((m) => html`<li>${who(m.pen)} ${m.id === forum.owner_id && html`<span class="hint">started this forum</span>`} ${!m.joined && html`<span class="hint">invited</span>`}
  ${owner && m.id !== me.id && action(me, `/forums/${forum.id}/remove`, 'Remove', { kind: 'link', fields: { member: m.id } })}</li>`)}</ul>
${owner && html`<form method="post" action="/forums/${forum.id}/invite" class="row">${csrf(me)}<label>Add someone by name <input name="pen" required maxlength="40" autocomplete="off"></label><button class="quiet">Invite</button></form>`}
<details><summary>Leave this forum</summary>${action(me, `/forums/${forum.id}/leave`, 'Leave forum', { kind: 'danger' })}</details>`;
};

const threadPage = ({ me, forum, thread, goal, replies, care }) => {
  const tools = (p, label) => html`<div class="actions">${(p.member_id === me.id || forum.owner_id === me.id) && action(me, `/posts/${p.id}/delete`, label, { kind: 'link' })}
    ${p.member_id !== me.id && report(me, 'forum_posts', p.id)}</div>`;
  return html`
${care && careBox()}
<p><a href="/forums/${forum.id}">${forum.name}</a></p>
<h1>${thread.title}</h1>
<p class="meta">${who(thread.pen)} <span>${ago(thread.created_at)}</span></p>
<p class="latest">${thread.body}</p>
${goal && goalCard(me, goal, `/threads/${thread.id}`)}
${tools(thread, 'Delete discussion')}
<h2>Replies</h2>
${replies.map((r) => html`<div class="entry"><p class="meta">${who(r.pen)} <span>${ago(r.created_at)}</span></p><p>${r.body}</p>${tools(r, 'Delete reply')}</div>`)}
<form method="post" action="/threads/${thread.id}/replies" class="panel">${csrf(me)}<label>Your reply <textarea name="body" required maxlength="2000" rows="3"></textarea></label><button>Reply</button></form>`;
};

module.exports = { forumsPage, invitePage, forumPage, threadPage };
