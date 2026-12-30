// The activity graph: one square per day, greener the more you did.
const { html } = require('./html');

const DAY = 86400000;
const iso = (t) => new Date(t).toISOString().slice(0, 10);
const month = (t) => new Date(t).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });

function graph({ counts, today }, weeks = 26) {
  const end = Date.parse(today);
  // Columns are weeks that start on Sunday; the last one ends today.
  const start = end - (new Date(end).getUTCDay() + (weeks - 1) * 7) * DAY;
  const cells = [];
  const labels = [];
  let active = 0;
  for (let t = start, i = 0; t <= end; t += DAY, i++) {
    const n = counts.get(iso(t)) || 0;
    const x = Math.floor(i / 7) * 13;
    if (n) active++;
    cells.push(html`<rect x="${x}" y="${14 + (i % 7) * 13}" width="10" height="10" rx="2" class="d${Math.min(n, 4)}"><title>${iso(t)}: ${n} done</title></rect>`);
    // A month that only just shows at the left edge gets no label, so names don't collide.
    const firstColumn = i === 0 && month(t) === month(t + 14 * DAY);
    if (i % 7 === 0 && (firstColumn || (i > 0 && month(t) !== month(t - 7 * DAY))) && x < (weeks - 2) * 13) labels.push(html`<text x="${x}" y="9">${month(t)}</text>`);
  }
  return html`<figure class="graph">
    <svg viewBox="0 0 ${weeks * 13 - 3} 105" role="img" aria-label="Active on ${active} days in the last ${weeks} weeks">${labels}${cells}</svg>
    <figcaption>${active} active ${active === 1 ? 'day' : 'days'} in the last ${weeks} weeks</figcaption>
  </figure>`;
}

module.exports = { graph };
