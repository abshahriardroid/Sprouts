// Every value placed in html`` is escaped unless it is itself the result of html``.
class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const out = (v) =>
  v instanceof Safe ? v.s : Array.isArray(v) ? v.map(out).join('') : v === null || v === undefined || v === false ? '' : esc(v);
const html = (strings, ...values) =>
  new Safe(strings.reduce((acc, s, i) => acc + s + (i < values.length ? out(values[i]) : ''), ''));

module.exports = { html };
