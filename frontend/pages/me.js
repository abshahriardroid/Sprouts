const { html } = require('../html');
const { count, longDay, avatar, who, csrf, action, careBox } = require('../parts');
const { welcomePage } = require('./auth');
const { graph } = require('../graph');

// [name, how to earn it, how far along, goal]
const badges = (t) => [
  ['First resolution', 'Write a resolution', t.pages, 1],
  ['First day', 'Tick a daily task', t.stars, 1],
  ['One week strong', 'Reach a 7 day streak', t.streak, 7],
  ['Hundred days', 'Keep 100 days', t.stars, 100],
  ['Finisher', 'Achieve a goal', t.done, 1],
  ['Cheerleader', 'Cheer 10 resolutions', t.cheers, 10],
  ['Helping hand', 'Write a response that helps someone', t.helped, 1],
];

const coverPage = ({ me, activity, totals, keeping, blocked }) => html`
<h1 class="profile">${avatar(me.pen, 56)} ${me.pen}</h1>
<p><a href="/u/${me.pen}">See your page as others do</a></p>
<p><a href="/letters">Letters to your future self</a></p>
<section class="box"><h2>Your activity</h2>${graph(activity)}</section>
<h2>Badges</h2>
<p class="hint">Only you can see these.</p>
<ul class="badges">${badges(totals).map(([name, how, have, need]) => html`<li class="${have >= need ? 'earned' : ''}"><strong>${name}</strong><span>${have >= need ? 'Earned' : `${how} (${have} of ${need})`}</span></li>`)}</ul>
<h2>Writers you keep up with</h2>
${keeping.length ? html`<ul>${keeping.map((f) => html`<li>${who(f.pen)}</li>`)}</ul>` : html`<p class="empty">Nobody yet.</p>`}
${blocked.length > 0 && html`<h2>Blocked</h2><ul>${blocked.map((b) => html`<li>${who(b.pen)}</li>`)}</ul>`}
<p><a href="/rules">Rules and privacy</a></p>
<details><summary>Get a new recovery code</summary><p>Your old code stops working.</p>
  <form method="post" action="/me/recovery" class="panel">${csrf(me)}
    <label>Your password <input type="password" name="password" required autocomplete="current-password"></label><button>Get new code</button></form></details>
${action(me, '/logout', 'Sign out')}
<details><summary>Delete my account</summary><p>This removes everything you wrote. It can't be undone.</p>
  <form method="post" action="/me/delete" class="panel">${csrf(me)}
    <label>Your password <input type="password" name="password" required autocomplete="current-password"></label><button class="danger">Delete account</button></form></details>`;

const lettersPage = ({ me, letters, earliest, care }) => html`
${care && careBox()}
<h1>Letters to your future self</h1>
<p>Write now, seal it, and open it on the day you choose. Nobody else can read it on the site.</p>
<form method="post" action="/letters" class="panel">${csrf(me)}
  <label>Dear me <textarea name="body" required maxlength="3000" rows="5"></textarea></label>
  <label>Open on <input type="date" name="opens_on" required min="${earliest}"></label>
  <button>Seal the letter</button></form>
${letters.map((l) => html`<div class="entry"><p class="meta">Written ${longDay(l.written_on)}</p>
  ${l.body === null ? html`<p class="sealed">Sealed until ${longDay(l.opens_on)}</p>` : html`<p>${l.body}</p>`}
  ${action(me, `/letters/${l.id}/delete`, 'Throw away', { kind: 'link' })}</div>`)}
${!letters.length && html`<p class="empty">No letters yet. What do you hope is different in ${count(3, 'month')}?</p>`}`;

module.exports = { coverPage, lettersPage, codePage: welcomePage };
