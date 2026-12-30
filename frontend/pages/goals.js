const { html } = require('../html');
const { OUTCOMES, record, outcomeTag, entryForm, state, KINDS, REACTIONS, TOPICS, count, ago, who, csrf, topicOptions, action, report, careBox, stamp, goalCard } = require('../parts');
const { plantCard } = require('../plant');
const { opinionCard } = require('./opinions');

const welcome = (me, g) => html`<section class="box back"><h2>Good to see you</h2>
  <p>You've been away from "${g.title}". Missing days is normal. Start again from today.</p>
  ${action(me, `/goals/${g.id}/comeback`, 'Start again today', { kind: '' })}</section>`;

function helpCard(me, { goal, today, people }) {
  const tally = people > 0 && html`<p class="hint">You've written to ${people === 1 ? '1 person' : `${people} people`} here.</p>`;
  if (today) return html`<section class="box"><h2>Help one person</h2><p>You helped someone keep going today.</p>${tally}</section>`;
  if (!goal) return null;
  return html`<section class="box help-one"><h2>Help one person</h2>
  <p>${goal.stuck ? 'Someone is asking for help with' : 'Someone could use a word on'} <a href="/goals/${goal.id}">${goal.title}</a></p>
  ${goal.latest && html`<p class="latest">${goal.latest}</p>`}
  <form method="post" action="/goals/${goal.id}/notes">${csrf(me)}<input type="hidden" name="kind" value="help">
    <label>What would you tell them? <textarea name="body" required maxlength="1000" rows="2"></textarea></label><button>Send</button></form>
  ${tally}</section>`;
}

const dailyCard = (d) => html`<section class="box question"><h2>Today's question</h2><p>${d.question}</p>
  <p class="links"><a class="button" href="/question">${d.answered ? 'Read the answers' : 'Answer it'}</a> <a href="/bottles">Open a bottle</a> <a href="/rooms">Join a room</a> <a href="/week">Your week</a> <a href="/how">How others did it</a></p>
  <p class="hint">${d.focus.live ? html`<a href="/rooms/focus">A focus hour is on now</a>` : html`Next <a href="/rooms/focus">focus hour</a> at ${d.focus.next.at}, your time.`}</p></section>`;

// Write a goal or an opinion without leaving the home page.
const composer = (me, write) => html`
<section class="box compose">
  <nav class="tabs" aria-label="What to share">
    <a href="/?write=goal" aria-current="${write === 'goal' ? 'page' : 'false'}">Share a goal</a>
    <a href="/?write=opinion" aria-current="${write === 'opinion' ? 'page' : 'false'}">Share an opinion</a>
  </nav>
  ${write === 'goal'
    ? html`<form method="post" action="/goals">${csrf(me)}<input type="hidden" name="kind" value="resolution">
        <label>This year, I will <input name="title" required maxlength="120" placeholder="Walk 30 minutes every morning"></label>
        <label>Topic <select name="topic">${topicOptions()}</select></label>
        <button>Share goal</button> <a href="/new">Add a plan and daily tasks</a></form>`
    : html`<form method="post" action="/opinions">${csrf(me)}
        <label>What do you think? <textarea name="body" required maxlength="600" rows="3" placeholder="Small goals beat big ones, because..."></textarea></label>
        <label>Topic <select name="topic">${topicOptions()}</select></label>
        <button>Share opinion</button></form>`}
  <p class="hint">Posted as ${me.pen}. Leave out names and places.</p>
</section>`;

function feedPage({ me, posts, more, page, sort, show, type, write, due, topic, search, stuck }) {
  const path = stuck ? '/help' : '/';
  const url = (change = {}) => {
    const next = { sort, show, type, topic, q: search, page: 1, ...change };
    const keep = Object.entries(next).filter(([k, v]) => v && !(k === 'page' && v === 1) && !(k === 'sort' && v === 'active') && !((k === 'show' || k === 'type') && v === 'all'));
    return keep.length ? `${path}?${new URLSearchParams(keep)}` : path;
  };
  const tab = (to, label, on) => html`<a href="${to}" aria-current="${on ? 'page' : 'false'}">${label}</a>`;
  const plain = !stuck && sort === 'active';
  const heading = stuck ? 'Asking for help' : search ? `Results for "${search}"` : topic ? TOPICS[topic] : 'Home';
  const empty = stuck ? 'Nobody is stuck right now. Good day for it.'
    : search ? 'Nothing matches those words.'
      : show === 'keeping' ? "Nothing here yet. Choose \"Keep up with\" on someone's name to find their posts here."
        : show === 'done' ? 'Nothing achieved yet. Yours could be the first.'
          : 'Nothing has been shared yet. Yours can be the first.';
  return html`
<h1>${heading}</h1>
${!stuck && !search && composer(me, write)}
${due > 0 && html`<p class="box due-line"><a href="/today">Record today's entry</a> ${due === 1 ? '1 goal is' : `${due} goals are`} waiting.</p>`}
<nav class="tabs" aria-label="Which posts">
  ${tab(url({ show: 'all', sort: 'active', type: 'all', q: '' }), 'Everything', plain && show === 'all' && type === 'all')}
  ${tab(url({ show: 'all', sort: 'active', type: 'goals', q: '' }), 'Goals', plain && show === 'all' && type === 'goals')}
  ${tab(url({ show: 'all', sort: 'active', type: 'opinions', q: '' }), 'Opinions', plain && show === 'all' && type === 'opinions')}
  ${!stuck && [tab(url({ show: 'keeping', sort: 'active', type: 'all', q: '' }), 'Keeping up', show === 'keeping'), tab(url({ show: 'done', type: 'all', q: '' }), 'Achieved', show === 'done')]}
  ${tab('/help', 'Asking for help', stuck)}
</nav>
${posts.length ? posts.map((p) => (p.goal ? goalCard(me, p.goal, url({ page })) : opinionCard(me, p.opinion, url({ page })))) : html`<p class="empty box">${empty}</p>`}
<p class="pager">${page > 1 && html`<a href="${url({ page: page - 1 })}">Previous page</a>`} ${more && html`<a href="${url({ page: page + 1 })}">Next page</a>`}</p>`;
}

// Writing a new page, or editing one when `g` is given.
const goalForm = (me, g) => html`
<h1>${g ? 'Edit resolution' : 'This year, I will'}</h1>
<form method="post" action="${g ? `/goals/${g.id}/edit` : '/goals'}" class="panel">
  ${csrf(me)}
  <label>Finish the sentence <small>Say what you will do, not only what you will stop. "Walk after dinner" beats "stop sitting around".</small>
    <input name="title" value="${g?.title}" required maxlength="120" placeholder="Walk 30 minutes every morning"></label>
  <fieldset><legend>Your if-then plan</legend>
    <small>Deciding when and where you'll act makes it easier to begin.</small>
    <label>If <input name="plan_if" value="${g?.plan_if}" maxlength="120" placeholder="it is 7 in the morning"></label>
    <label>then I will <input name="plan_then" value="${g?.plan_then}" maxlength="120" placeholder="put on my shoes and step outside"></label>
  </fieldset>
  <label>A note to yourself: why does this matter? <small>Optional</small><textarea name="why" maxlength="1000" rows="3">${g?.why}</textarea></label>
  <label>Type <select name="kind"><option value="resolution">New year resolution</option><option value="goal" ${g?.kind === 'goal' ? 'selected' : ''}>Any other goal</option></select></label>
  <label>Topic <select name="topic">${topicOptions(g?.topic)}</select></label>
  <label>Target date <small>Optional</small><input type="date" name="target_date" value="${g?.target_date}"></label>
  ${!g && html`<label>Daily tasks <small>One per line, up to 10</small><textarea name="tasks" rows="3" maxlength="1300" placeholder="Walk for 30 minutes"></textarea></label>
  <p class="hint">Others will see this under ${me.pen}. Leave out names and places that would give you away.</p>`}
  <button>${g ? 'Save changes' : 'Write it down'}</button>
</form>
${!g && html`<p><a href="/how">See how others did it</a></p>`}`;

const taskToggle = (me, t, back) => html`
<form method="post" action="/tasks/${t.id}/toggle" class="task">
  ${csrf(me)}<input type="hidden" name="back" value="${back}">
  <button class="check ${t.done ? 'done' : ''}" aria-pressed="${t.done ? 'true' : 'false'}"><span>${t.title}</span></button>
</form>`;

function goalPage({ me, g, lesson, care, respond, reactions, tasks, updates, notes, keeping }) {
  // Diary entries and responses in the order they happened.
  const timeline = [...updates.map((u) => ({ ...u, entry: true })), ...notes].sort((a, b) => a.created_at - b.created_at);
  const event = (e) => e.entry
    ? html`<li class="event entry-event">
        <p class="meta">${outcomeTag(e.outcome)} ${who(g.pen)} <span>${ago(e.created_at)}</span> ${e.stuck && html`<span class="stamp">asked for help</span>`}</p>
        <p class="latest">${e.body}</p></li>`
    : html`<li class="event"><div class="comment">
        <p class="meta">${who(e.pen)} <span>${ago(e.created_at)}</span> <span class="tag">${KINDS[e.kind].label}</span> ${e.helped && html`<span class="tick">This helped</span>`}</p>
        <p class="latest">${e.body}</p>
        <div class="actions">
          ${e.mine ? action(me, `/notes/${e.id}/delete`, 'Delete response', { kind: 'link' }) : report(me, 'notes', e.id)}
          ${g.mine && !e.mine && !e.helped && action(me, `/notes/${e.id}/helped`, 'This helped me', { kind: 'link' })}
        </div></div></li>`;
  const done = tasks.filter((t) => t.done).length;
  return html`
${care && careBox()}
<header class="issue">
  <h1>${g.title}</h1>
  <p class="meta">${state(g)} ${who(g.pen)} <span>Day ${g.dayNumber}</span></p>
</header>
${g.hidden && html`<p class="error">Reports have hidden this from others until a moderator looks at it.</p>`}
${g.came_back && html`<p class="box back"><b>Back after a break.</b> ${g.mine ? 'Today is a fresh start.' : 'A cheer or a few words would mean a lot.'}</p>`}
${g.lapsed && welcome(me, g)}
${g.mine && g.status === 'active' && /^\s*(i will )?(stop|quit|no |don'?t|do not|avoid|give up|never|less )/i.test(g.title) && html`<p class="box">Goals that say what you will do tend to be kept more often. <a href="/goals/${g.id}/edit">Add what you'll do instead</a></p>`}
<div class="issue-grid">
<div class="thread">
  ${lesson && html`<section class="box"><h2>How I did it</h2><p class="latest">${lesson.body}</p>${!g.mine && report(me, 'lessons', lesson.id)}</section>`}
  ${g.mine && g.status === 'done' && html`<form method="post" action="/goals/${g.id}/lesson" class="panel">${csrf(me)}
    <label>How did you do it? <small>One short note for someone starting the same thing.</small><textarea name="body" required maxlength="600" rows="3">${lesson?.body}</textarea></label><button>${lesson ? 'Update note' : 'Share note'}</button></form>`}
  ${(g.why || g.plan_if || g.plan_then) && html`<div class="comment">
    ${g.why && html`<p class="latest">${g.why}</p>`}
    ${(g.plan_if || g.plan_then) && html`<p class="plan">If ${g.plan_if || '…'}, then I will ${g.plan_then || '…'}.</p>`}</div>`}

  <section class="box">
    <h2>Last four weeks</h2>
    ${record(g.days, 28)}
    <p class="hint">${g.streak} day streak. One missed day a week counts as rest.</p>
  </section>

  ${g.mine && g.status === 'active' && html`<section class="box"><h2>Today's entry</h2>${g.loggedToday && html`<p class="hint">You've recorded today. Saving again replaces today's mark.</p>`}${entryForm(me, g, `/goals/${g.id}`)}</section>`}

  <section class="box">
    <h2>Daily checklist ${tasks.length > 0 && html`<code>${done} of ${tasks.length} today</code>`}</h2>
    ${tasks.length
      ? g.mine
        ? tasks.map((t) => html`<div class="task-row">${taskToggle(me, t, `/goals/${g.id}`)}${action(me, `/tasks/${t.id}/delete`, 'Remove', { kind: 'link' })}</div>`)
        : html`<ul>${tasks.map((t) => html`<li>${t.title} ${t.done ? html`<span class="tick">done today</span>` : null}</li>`)}</ul>`
      : html`<p class="empty">No daily tasks yet.</p>`}
    ${g.mine && html`<form method="post" action="/goals/${g.id}/tasks" class="row">${csrf(me)}
      <label>New daily task <input name="title" required maxlength="120"></label><button class="quiet">Add task</button></form>`}
  </section>

  <h2>Updates and responses</h2>
  ${timeline.length ? html`<ol class="timeline">${timeline.map(event)}</ol>` : html`<p class="empty">Nothing has happened yet.</p>`}

  <form method="post" action="/goals/${g.id}/notes" class="panel" id="notes">${csrf(me)}
    ${!g.mine && html`<label>What are you offering? <select name="kind">${Object.entries(KINDS).map(([key, k]) => html`<option value="${key}" ${key === respond ? 'selected' : ''}>${k.label}</option>`)}</select></label>`}
    <label>${g.mine ? 'Reply' : 'Your message'} <textarea name="body" required maxlength="1000" rows="3"></textarea></label>
    <button>Send</button>
  </form>
</div>

<div class="facts">
  ${!g.mine && html`<div><a class="button" href="/letterbox/${g.pen}">Write a letter</a></div>`}
  <div><h3>About</h3><p class="tags"><a class="tag ${g.topic}" href="/?topic=${g.topic}">${TOPICS[g.topic]}</a> <span class="tag">${g.kind === 'resolution' ? 'New year resolution' : 'Goal'}</span></p></div>
  ${g.target_date && html`<div><h3>Target date</h3><p>by ${g.target_date}</p></div>`}
  <div><h3>Reactions</h3><div class="reactions">${Object.entries(REACTIONS).map(([type, label]) => {
      const n = reactions[type]?.n || 0;
      return g.mine ? html`<span class="pill">${label} ${n}</span>`
        : action(me, `/goals/${g.id}/react`, `${label} ${n}`, { kind: reactions[type]?.mine ? 'pill on' : 'pill', fields: { type } });
    })}</div></div>
  <div class="actions">
    ${g.mine
      ? [g.status === 'active'
          ? [action(me, `/goals/${g.id}/status`, 'I did it', { kind: '', fields: { status: 'done' } }), action(me, `/goals/${g.id}/status`, 'Set aside', { fields: { status: 'rest' } })]
          : action(me, `/goals/${g.id}/status`, 'Reopen', { fields: { status: 'active' } }),
        html`<a href="/goals/${g.id}/edit">Edit</a>`]
      : [action(me, `/follow/${g.pen}`, keeping ? 'Stop keeping up' : 'Keep up', { fields: { back: `/goals/${g.id}` } }), report(me, 'goals', g.id)]}
  </div>
  ${g.mine && html`<details><summary>Delete</summary><p>Removes the checklist, timeline and responses. It can't be undone.</p>
    ${action(me, `/goals/${g.id}/delete`, 'Delete resolution', { kind: 'danger' })}</details>`}
</div>
</div>`;
}

const todayPage = ({ me, planted, goals, kept, help, daily }) => html`
<h1>Today</h1>
${planted && html`<p class="box due-line" role="status"><b>Planted.</b> Come back once you've done it, and record the day below to water it.</p>`}
${goals.filter((g) => g.lapsed).map((g) => welcome(me, g))}
${plantCard(kept.total, kept.today)}
${goals.length
  ? goals.map((g) => html`<section class="goal">
      <h2><a href="/goals/${g.id}">${g.title}</a></h2>
      <p class="meta"><span>Day ${g.dayNumber}</span> <span>${g.streak} day streak</span></p>
      ${(g.plan_if || g.plan_then) && html`<p class="plan">If ${g.plan_if || '…'}, then I will ${g.plan_then || '…'}.</p>`}
      ${record(g.days)}
      ${g.tasks.map((t) => taskToggle(me, t, '/today'))}
      ${g.loggedToday ? html`<p class="hint">Today's entry is in.</p>` : entryForm(me, g, '/today')}
    </section>`)
  : html`<p class="empty">Nothing on your list yet. <a href="/new">Write your first resolution</a></p>`}
<p><a href="/new">Add another resolution</a></p>
${helpCard(me, help)}
${dailyCard(daily)}`;

module.exports = { feedPage, goalForm, goalPage, todayPage };
