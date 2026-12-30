const { html } = require('./html');
const { TOPICS, count, avatar, csrf } = require('./parts');

const ICONS = {
  home: 'M3 11l9-8 9 8M5 10v10h14V10', circles: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 9a3 3 0 100 6 3 3 0 000-6z', bottles: 'M10 3h4v4l3 4v9a1 1 0 01-1 1H8a1 1 0 01-1-1v-9l3-4zM7 14h10', rooms: 'M3 5h12v9H8l-5 4zM15 9h6v9l-4-3h-7v-1', week: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4', today: 'M5 4h14v17H5zM8 12l3 3 5-6', box: 'M3 6h18v13H3zM3 7l9 7 9-7',
  forum: 'M4 5h16v11H9l-5 4z', help: 'M8 12l3-3 3 3 3-3M4 6h16v12H4z', me: 'M12 4a4 4 0 100 8 4 4 0 000-8zM4 21c1-6 15-6 16 0',
  bell: 'M6 16v-6a6 6 0 0112 0v6l2 2H4zM10 21h4', admin: 'M12 3l8 3v6c0 5-8 9-8 9s-8-4-8-9V6z',
};
const icon = (name) => html`<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="${ICONS[name]}"/></svg>`;

// Original lines, one per day.
const LINES = [
  'You do not have to feel ready. Begin with the small version.',
  'A missed day is a comma, not a full stop.',
  'Do it badly today. Do it better next week.',
  'Ten quiet minutes still count.',
  'Future you is grateful for ordinary days like this one.',
  'You have started again before. You can do it now.',
  'Keep the promise small enough to keep.',
];
const MILESTONES = [3, 7, 14, 21, 30, 60, 100, 200, 365];

function rightRail(me, { today, year, left, dayOfYear, stars, streak, tasks, todo, stuck }) {
  const next = MILESTONES.find((m) => m > streak);
  return html`
<aside>
  <section class="box">
    <h2>Your standing</h2>
    <p class="counts"><span><b>${streak}</b> day streak</span> <span><b>${stars}</b> days kept</span></p>
    ${next && html`<p class="hint">${count(next - streak, 'more day')} to a ${next} day streak</p>`}
  </section>
  <section class="box">
    <h2>Today's tasks</h2>
    ${todo
      ? todo.length
        ? todo.map((t) => html`<form method="post" action="/tasks/${t.id}/toggle" class="task">${csrf(me)}<input type="hidden" name="back" value="/">
            <button class="check ${t.done ? 'done' : ''}" aria-pressed="${t.done ? 'true' : 'false'}"><span>${t.title}</span></button></form>`)
        : html`<p class="hint">Add daily tasks to a resolution and tick them off here.</p>`
      : html`<p>${tasks.done} of ${tasks.total} tasks ticked today.</p>`}
  </section>
  ${stuck?.length > 0 && html`<section class="box">
    <h2>Asking for help</h2>
    ${stuck.map((g) => html`<p class="mini"><a href="/goals/${g.id}?respond=help#notes">${g.title}</a><small>${g.pen}</small></p>`)}
  </section>`}
  <section class="box">
    <p><strong>${left === 0 ? `Last day of ${year}` : `${count(left, 'day')} left in ${year}`}</strong></p>
    <p class="hint">${LINES[dayOfYear % LINES.length]}</p>
  </section>
  <p class="hint"><a href="/rules">Rules and privacy</a></p>
</aside>`;
}

module.exports = function layout({ title, me, body, error, side, url }) {
  const onboard = url.pathname === '/welcome' || url.pathname === '/start';
  const topic = url.searchParams.get('topic');
  const show = url.searchParams.get('show');
  const here = (path) => ((url.pathname === path || (path !== '/' && url.pathname.startsWith(`${path}/`))) && !topic && !show ? 'page' : 'false');
  const item = (path, name, label, badge = 0, current = here(path)) => html`<a href="${path}" aria-current="${current}">${name && icon(name)} <span>${label}</span>${badge > 0 && html`<b class="badge" aria-label="${badge} unread">${badge}</b>`}</a>`;
  return html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>${title} | Sprout</title>
<link rel="stylesheet" href="/style.css">
</head>
<body class="${me ? 'in' : 'out'}${onboard ? ' onboard' : ''}">
<header class="top">
  <a class="brand" href="/">Sprout</a>
  ${me && !onboard
    ? html`<form class="find" method="get" action="/" role="search"><input type="search" name="q" maxlength="60" value="${url.searchParams.get('q')}" placeholder="Search resolutions" aria-label="Search resolutions"></form>
      <a class="button" href="/new"><i>New<span> resolution</span></i></a>
      <a class="icon" href="/mail" aria-label="Notifications, ${me.unread} unread">${icon('bell')}${me.unread > 0 && html`<b>${me.unread}</b>`}</a>
      <a class="mine" href="/me">${avatar(me.pen, 32)} <span>${me.pen}</span></a>`
    : !me && html`<a class="button" href="/login">Sign in</a>`}
</header>
<div class="shell ${side ? 'with-side' : ''}">
${me && !onboard && html`<nav class="rail" aria-label="Main">
  <div class="main-links">
    ${item('/', 'home', 'Home')}${item('/today', 'today', 'Today')}${item('/circles', 'circles', 'Circles', me.circle_unread)}${item('/bottles', 'bottles', 'Bottles', me.bottle_unread)}${item('/rooms', 'rooms', 'Rooms')}${item('/letterbox', 'box', 'Letterbox', me.letters)}${item('/forums', 'forum', 'Forums')}${item('/me', 'me', 'Me')}
  </div>
  <div class="extra">
    ${item('/week', 'week', 'Your week')}${item('/help', 'help', 'Asking for help')}${me.admin && item('/admin', 'admin', 'Moderation')}
    <h2>Topics</h2>
    ${Object.entries(TOPICS).map(([key, name]) => item(`/?topic=${key}`, null, name, 0, topic === key ? 'page' : 'false'))}
    <h2>Your forums</h2>
    ${me.forums.map((f) => item(`/forums/${f.id}`, null, f.name))}
    ${item('/forums', null, 'Start a forum', 0, 'false')}
    <h2>Yours</h2>
    ${item('/?show=done', null, 'Achieved', 0, show === 'done' ? 'page' : 'false')}${item('/letters', null, 'Letters to your future self')}
  </div>
</nav>`}
<main>
${error && html`<p class="error" role="alert">${error}</p>`}
${body}
</main>
${side && rightRail(me, side)}
</div>
${!side && html`<footer><a href="/rules">Rules and privacy</a></footer>`}
</body>
</html>`.s;
};
