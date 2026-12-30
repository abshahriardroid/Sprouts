// Small helpers shared by every route: errors, forms, rate limits, routing and replies.
const crypto = require('node:crypto');
const layout = require('../frontend/layout');

class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
const fail = (status, message) => { throw new HttpError(status, message); };
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

// Ids come from the address bar and forms: reject anything Postgres can't hold as an integer.
const asId = (value) => (/^\d{1,9}$/.test(String(value)) ? Number(value) : fail(404, "We couldn't find that."));

function text(form, name, max, { required = true, label = name } = {}) {
  const value = (form.get(name) || '').replace(/\0/g, '').replace(/\r\n/g, '\n').trim();
  if (required && !value) fail(400, `Fill in ${label}.`);
  if (value.length > max) fail(400, `Keep ${label} to ${max} characters or fewer.`);
  return value;
}
const pickKey = (object, key, fallback) => (Object.hasOwn(object, key) ? key : fallback);

// In-memory rate limit: enough for a single server process.
const hits = new Map();
function limit(key, max, minutes) {
  const now = Date.now();
  const entry = hits.get(key);
  if (!entry || entry.until < now) return void hits.set(key, { n: 1, until: now + minutes * 60000 });
  if (++entry.n > max) fail(429, 'Too many tries. Wait a few minutes and try again.');
}
setInterval(() => { for (const [k, e] of hits) if (e.until < Date.now()) hits.delete(k); }, 600000).unref();

const routes = [];
const route = (method, pattern, handler, { open = false } = {}) => routes.push({ method, pattern, handler, open });

const redirect = (res, to) => { res.writeHead(303, { Location: to }); res.end(); };
function render(res, me, title, body, { status = 200, error, side } = {}) {
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(layout({ title, me, body, error, side, url: new URL(res.req.url, 'http://localhost') }));
}
// Only paths on this site, so a form can't send people elsewhere.
const safeBack = (to, fallback = '/') => (/^\/([a-z]+(\/\d+)?|u\/\w+)?(\?[\w=&+%-]*)?(#[a-z]\d+)?$/.test(to || '') ? to || fallback : fallback);

module.exports = { HttpError, fail, sha, asId, text, pickKey, limit, routes, route, redirect, render, safeBack };
