// The first visit: three short screens, then the first goal.
const { html } = require('../html');
const { TOPICS, csrf } = require('../parts');
const { plant } = require('../plant');

const STEPS = [
  { title: 'Every goal starts as a seed', text: 'Write down one thing you want to do, under a made-up name. No email, no photos.', plants: [[0, 190]] },
  { title: 'Water it by keeping it', text: 'Mark each day done, partly or missed. Your plant grows, and missed days never shrink it.', plants: [[14, 190]] },
  { title: 'Grow beside other people', text: 'Join a small circle, share what you think, and help someone who is stuck. No follower counts.', plants: [[7, 110], [100, 180], [30, 130]] },
];

function welcomeSteps(n) {
  const step = STEPS[n - 1];
  return html`<div class="onboarding">
<div class="hero">${step.plants.map(([days, size]) => plant(days, size))}</div>
<ol class="dots" aria-label="Step ${n} of ${STEPS.length}">${STEPS.map((s, i) => (i === n - 1 ? html`<li aria-current="step"></li>` : html`<li></li>`))}</ol>
<h1>${step.title}</h1>
<p>${step.text}</p>
<a class="button" href="${n < STEPS.length ? `/welcome?step=${n + 1}` : '/signup'}">${n < STEPS.length ? 'Next' : 'Create my account'}</a>
<p class="under">${n > 1 && html`<a href="/welcome?step=${n - 1}">Back</a>`} <a href="/login">I already have an account</a></p>
</div>`;
}

const startPage = (me) => html`<div class="onboarding">
<div class="hero">${plant(0, 150)}</div>
<h1>Plant your first goal</h1>
<p>Pick something small enough to do this week. You can change it later.</p>
<form method="post" action="/goals">${csrf(me)}<input type="hidden" name="kind" value="resolution"><input type="hidden" name="from" value="start">
  <fieldset class="chips"><legend>What is it about?</legend>
    ${Object.entries(TOPICS).map(([key, name], i) => html`<label><input type="radio" name="topic" value="${key}" ${i === 0 ? 'checked' : ''}><span>${name}</span></label>`)}</fieldset>
  <label>This year, I will <input name="title" required maxlength="120" placeholder="Walk for ten minutes after dinner"></label>
  <button>Plant it</button></form>
<p class="under"><a href="/">Skip for now</a></p>
</div>`;

module.exports = { STEPS, welcomeSteps, startPage };
