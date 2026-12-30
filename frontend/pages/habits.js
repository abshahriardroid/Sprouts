const { html } = require('../html');
const { count, who, csrf, report, careBox, record } = require('../parts');
const { plantCard, shareText } = require('../plant');

const questionPage = ({ me, question, mine, others, total, care }) => html`
${care && careBox()}
<h1>Today's question</h1>
<p class="letter">${question}</p>
${mine
  ? html`${others.map((a) => html`<div class="comment"><p class="meta">${a.mine ? html`<b>You</b>` : who(a.pen)}</p><p class="latest">${a.body}</p>${!a.mine && report(me, 'answers', a.id)}</div>`)}
    <p class="hint">A new question arrives at midnight UTC.</p>`
  : html`<form method="post" action="/question" class="panel">${csrf(me)}
      <label>Your answer <small>Others see it under ${me.pen}. ${total > 0 ? `Answer to read ${count(total, 'other answer')}.` : 'You would be the first today.'}</small><textarea name="body" required maxlength="500" rows="4"></textarea></label>
      <button>Share answer</button></form>`}`;

const reminderForm = () => html`
<form method="get" action="/reminder" class="panel row">
  <label>Remind me every day at <input type="time" name="time" value="20:00" required></label><button>Add to my calendar</button>
  <small>Downloads a calendar file. Open it to set a daily reminder on your phone or computer.</small>
</form>`;

function weekPage({ me, kept, goals, got, current, previous }) {
  const days = goals.flatMap((g) => g.days.slice(-7));
  const tally = (s) => days.filter((d) => d.state === s).length;
  // Each day shows the best result across resolutions.
  const best = Array.from({ length: 7 }, (_, i) => ['done', 'partly', 'missed'].find((s) => goals.some((g) => g.days.slice(-7)[i]?.state === s)) || 'none');
  return html`
<h1>Your week</h1>
${plantCard(kept.total, kept.today)}
<section class="box"><h2>Share your week</h2><p class="hint">Just the squares. No name and nothing you wrote.</p>
  <textarea id="share" readonly rows="3" aria-label="Your week as text">${shareText(best, kept.total)}</textarea>
  <button type="button" data-copy="share">Copy</button></section>
<div class="figures">
  <div><b>${tally('done')}</b> days done</div><div><b>${tally('partly')}</b> partly</div><div><b>${tally('missed')}</b> missed</div>
  <div><b>${got.responses}</b> responses to you</div><div><b>${got.letters}</b> letters received</div><div><b>${got.answers}</b> questions answered</div>
</div>
${goals.map((g) => html`<section class="box"><h2><a href="/goals/${g.id}">${g.title}</a></h2><p class="meta"><span>Day ${g.dayNumber}</span> <span>${g.streak} day streak</span></p>${record(g.days)}</section>`)}
${!goals.length && html`<p class="empty box">Nothing to review yet. <a href="/new">Write a resolution</a></p>`}
${previous && html`<section class="box"><h2>Last week you chose to focus on</h2><p>${previous}</p></section>`}
<form method="post" action="/week" class="panel">${csrf(me)}
  <label>One thing to focus on this week <small>Only you can see this.</small><input name="body" required maxlength="200" value="${current}"></label>
  <button>Save focus</button></form>
<h2>Daily reminder</h2>
${reminderForm()}
<script src="/share.js"></script>`;
}

module.exports = { questionPage, weekPage };
