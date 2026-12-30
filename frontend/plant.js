// The member's sprout: it grows with every day something was kept, and never shrinks or dies.
const { html } = require('./html');

// [days needed, name]
const STAGES = [[0, 'A seed'], [1, 'A shoot'], [3, 'A seedling'], [7, 'A young plant'], [14, 'In full leaf'], [30, 'In bud'], [60, 'In flower'], [100, 'In full bloom']];
const stageOf = (days) => STAGES.reduce((at, [need], i) => (days >= need ? i : at), 0);

const leaf = (y, side) => html`<path class="leaf" d="M50 ${y}q${side * 8} -13 ${side * 24} -9q${side * -7} 14 ${side * -24} 9z"/>`;
const flower = (x, y) => html`<g class="petal">${[[0, -6], [6, -2], [4, 5], [-4, 5], [-6, -2]].map(([dx, dy]) => html`<circle cx="${x + dx}" cy="${y + dy}" r="4.5"/>`)}</g><circle class="eye" cx="${x}" cy="${y}" r="3.5"/>`;

function plant(days, size = 120) {
  const stage = stageOf(days);
  const height = [0, 10, 20, 30, 42, 50, 56, 62][stage];
  const top = 76 - height;
  const pairs = [0, 1, 1, 2, 3, 3, 3, 4][stage];
  return html`<svg class="plant" viewBox="0 0 100 110" width="${size}" height="${Math.round(size * 1.1)}" role="img" aria-label="${STAGES[stage][1]}">
  ${stage === 0 ? html`<ellipse class="seed" cx="50" cy="75" rx="6" ry="4"/>` : html`<path class="stem" pathLength="100" d="M50 78V${top}"/>`}
  ${Array.from({ length: pairs }, (_, i) => { const y = 72 - i * (height / (pairs + 0.6)); return [leaf(y, -1), leaf(y - 4, 1)]; })}
  ${stage === 5 && html`<circle class="bud" cx="50" cy="${top}" r="6"/>`}
  ${stage >= 6 && flower(50, top)}
  ${stage === 7 && [flower(30, top + 18), flower(70, top + 14)]}
  <path class="pot" d="M26 78h48l-6 28H32z"/><path class="rim" d="M23 76h54v7H23z"/></svg>`;
}

function plantCard(days, keptToday) {
  const stage = stageOf(days);
  const next = STAGES[stage + 1];
  const left = next && next[0] - days;
  return html`<section class="box sprout">${plant(days)}<div>
  <h2>Your sprout</h2>
  <p>${STAGES[stage][1]}, grown from ${days} ${days === 1 ? 'day' : 'days'} kept.</p>
  <p class="hint">${keptToday ? 'Watered today.' : 'Keep something today to water it.'}${next && ` It changes after ${left} more ${left === 1 ? 'day' : 'days'}.`} Missed days never shrink it.</p>
</div></section>`;
}

// A week as squares, safe to paste anywhere: no names and no resolution text.
function shareText(days, kept) {
  const square = { done: '🟩', partly: '🟨', missed: '⬛', none: '⬜' };
  return `My week on Sprout\n${days.map((d) => square[d]).join('')}\n${kept} ${kept === 1 ? 'day' : 'days'} kept so far 🌱`;
}

module.exports = { plant, plantCard, shareText, stageOf };
