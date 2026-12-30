const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { get, all, migrate, pool } = require('./db');
const { HttpError, fail, sha, routes, redirect, render } = require('./http');
const { html } = require('../frontend/html');

require('./routes/auth');
require('./routes/goals');
require('./routes/community');
require('./routes/forums');
require('./routes/letterbox');
require('./routes/rooms');
require('./routes/habits');
require('./routes/bottles');
require('./routes/together');
require('./routes/opinions');
require('./routes/me');

const ADMIN = (process.env.ADMIN_USERNAME || '').trim().toLowerCase();
const PUBLIC = path.join(__dirname, '..', 'frontend', 'public');
const assets = { '/style.css': 'text/css', '/tz.js': 'text/javascript', '/chat.js': 'text/javascript', '/share.js': 'text/javascript' };

async function currentUser(req) {
  const token = /(?:^|;\s*)sid=([a-f0-9]{64})/.exec(req.headers.cookie || '')?.[1];
  if (!token) return null;
  const me = await get(`SELECT m.id, m.username, m.pen, m.timezone, s.csrf, s.token_hash,
      (SELECT COUNT(*) FROM notices WHERE member_id = m.id AND NOT seen) AS unread,
      (SELECT COUNT(*) FROM messages x WHERE x.to_id = m.id AND NOT x.seen AND NOT x.hidden
        AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.member_id = m.id AND b.blocked_id = x.from_id) OR (b.member_id = x.from_id AND b.blocked_id = m.id))) AS letters,
      (SELECT COUNT(*) FROM bottle_messages y JOIN bottles o ON o.id = y.bottle_id WHERE NOT o.ended AND NOT o.hidden AND NOT y.hidden AND y.member_id <> m.id
        AND ((o.member_id = m.id AND y.id > o.writer_seen) OR (o.finder_id = m.id AND y.id > o.finder_seen))) AS bottle_unread,
      (SELECT COUNT(*) FROM circle_messages y JOIN circle_members x ON x.circle_id = y.circle_id AND x.member_id = m.id AND NOT x.gone
        JOIN circles c ON c.id = y.circle_id WHERE c.starts > to_char((now() AT TIME ZONE 'UTC') - interval '30 days', 'YYYY-MM-DD')
        AND y.member_id <> m.id AND NOT y.hidden AND y.id > x.seen) AS circle_unread
    FROM sessions s JOIN members m ON m.id = s.member_id WHERE s.token_hash = ? AND s.expires > ?`, sha(token), Date.now());
  if (!me) return null;
  // Shown in the side menu on every page.
  const forums = await all('SELECT f.id, f.name FROM forums f JOIN forum_members fm ON fm.forum_id = f.id WHERE fm.member_id = ? AND fm.joined ORDER BY f.id DESC LIMIT 6', me.id);
  return { ...me, forums, admin: Boolean(ADMIN) && me.username.toLowerCase() === ADMIN };
}

async function readForm(req) {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 30000) fail(413, 'That was too long to save.');
  }
  return new URLSearchParams(body);
}

async function handle(req, res) {
  res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; frame-ancestors 'none'; form-action 'self'; base-uri 'none'");
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  let me = null;
  try {
    const url = new URL(req.url, 'http://localhost');
    if (req.method === 'GET' && Object.hasOwn(assets, url.pathname)) {
      res.writeHead(200, { 'Content-Type': assets[url.pathname] });
      return res.end(fs.readFileSync(path.join(PUBLIC, url.pathname)));
    }
    // The host checks this often; it must not wake the database.
    if (url.pathname === '/healthz') return res.end('ok');
    me = await currentUser(req);
    for (const r of routes) {
      const match = r.method === req.method && r.pattern.exec(url.pathname);
      if (!match) continue;
      if (!r.open && !me) return redirect(res, req.method === 'GET' && url.pathname === '/' ? '/welcome' : '/login');
      let form;
      if (req.method === 'POST') {
        if (req.headers['sec-fetch-site'] === 'cross-site') fail(403, 'That request came from another site.');
        form = await readForm(req);
        if (!r.open && form.get('csrf') !== me.csrf) fail(403, 'This page is out of date. Reload it and try again.');
      }
      // Behind the host's proxy, set TRUST_PROXY=1 so rate limits see the visitor's address. It is never saved.
      const forwarded = req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for']?.split(',')[0].trim();
      const ip = (process.env.TRUST_PROXY && forwarded) || req.socket.remoteAddress;
      return await r.handler({ req, res, me, url, form, ip, params: match.slice(1) });
    }
    fail(404, "We couldn't find that page.");
  } catch (e) {
    if (!(e instanceof HttpError)) console.error(e);
    if (res.headersSent) return res.end();
    const message = e instanceof HttpError ? e.message : 'Something went wrong on our side. Try again.';
    render(res, me, 'Problem', html`<p><a href="/">Back to the open pages</a></p>`, { status: e.status || 500, error: message });
  }
}

const server = http.createServer(handle);
if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  migrate()
    .then(() => server.listen(port, () => console.log(`Sprout is running on port ${port}`)))
    .catch((e) => { console.error('Could not start:', e.message); process.exit(1); });
}
module.exports = { server, migrate, pool };
