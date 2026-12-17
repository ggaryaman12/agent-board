'use strict';
// HTTP layer: static files, JSON state, SSE stream, status push. No dependencies.
const fs = require('fs');
const path = require('path');
const sec = require('./security');
const { parseStatus } = require('../adapters/generic');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };
const CSP = "default-src 'self'; img-src 'self' data: blob:; style-src 'self'; script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";
const MAX_BODY = 8 * 1024;
const MAX_SSE = 60;
const POST_LIMIT_PER_MIN = 240;
const SSE_HEARTBEAT_MS = 25000;

function createHandler({ store, key, lan, publicDir = PUBLIC_DIR }) {
  const files = new Map();             // whitelist: url path -> { file, type }
  fs.readdirSync(publicDir).forEach(n => { files.set(`/${n}`, { file: path.join(publicDir, n), type: MIME[path.extname(n)] || 'application/octet-stream' }); });
  files.set('/', files.get('/index.html'));
  const hits = new Map();              // ip -> { count, resetAt }
  let sseCount = 0;

  const headers = extra => ({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': CSP, 'Cache-Control': 'no-store', ...extra });
  const send = (res, code, type, body, extra) => { res.writeHead(code, headers({ 'Content-Type': type, ...extra })); res.end(body); };
  const json = (res, code, obj) => send(res, code, 'application/json', JSON.stringify(obj));
  const limited = ip => {
    const now = Date.now(); let h = hits.get(ip);
    if (!h || now > h.resetAt) { h = { count: 0, resetAt: now + 60000 }; hits.set(ip, h); }
    if (hits.size > 1000) { hits.clear(); }
    return ++h.count > POST_LIMIT_PER_MIN;
  };

  return async function handle(req, res) {
    try {
      if (!sec.isHostAllowed(req.headers.host, lan)) { return send(res, 403, 'text/plain', 'Forbidden host'); }
      const url = new URL(req.url, 'http://board.local');
      const queryKey = url.searchParams.get('key');
      const remoteAddress = req.socket.remoteAddress;
      if (!sec.isAuthorized({ remoteAddress, queryKey, cookieHeader: req.headers.cookie }, key)) {
        return send(res, 403, 'text/plain', 'This board needs its access key. Open the link with ?key=<key> once.');
      }
      if (req.method === 'GET' && queryKey && key && sec.safeEqual(queryKey, key)) {      // remember it in a cookie, then drop it from the address bar
        url.searchParams.delete('key');
        return send(res, 302, 'text/plain', '', { Location: url.pathname + url.search, 'Set-Cookie': `board_key=${key}; Path=/; Max-Age=2592000; HttpOnly; SameSite=Strict` });
      }
      const p = url.pathname;
      if (req.method === 'GET' && p === '/api/state') { return json(res, 200, await store.get()); }
      if (req.method === 'GET' && p === '/api/events') { return sse(req, res); }
      const m = /^\/api\/agents\/([a-z0-9-]{1,40})\/status$/.exec(p);
      if (req.method === 'POST' && m) { return await push(req, res, m[1], remoteAddress); }
      if (req.method === 'GET' || req.method === 'HEAD') {
        const f = files.get(p);
        if (!f) { return send(res, 404, 'text/plain', 'Not found'); }
        return send(res, 200, f.type, req.method === 'HEAD' ? '' : fs.readFileSync(f.file), { 'Cache-Control': 'no-cache' });
      }
      return send(res, 405, 'text/plain', 'Method not allowed');
    } catch (e) {
      if (!res.headersSent) { send(res, 500, 'text/plain', 'Server error'); } else { res.end(); }
    }
  };

  function sse(req, res) {
    if (sseCount >= MAX_SSE) { return send(res, 503, 'text/plain', 'Too many viewers'); }
    sseCount++;
    res.writeHead(200, headers({ 'Content-Type': 'text/event-stream', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' }));
    const write = state => res.write(`data: ${JSON.stringify(state)}\n\n`);
    store.get().then(write).catch(() => {});
    const unsub = store.subscribe(write);
    const beat = setInterval(() => res.write(': keep-alive\n\n'), SSE_HEARTBEAT_MS);
    req.on('close', () => { clearInterval(beat); unsub(); sseCount--; });
  }

  async function push(req, res, id, ip) {
    if (!sec.isSameOrigin(req.headers.origin, req.headers.host)) { return json(res, 403, { error: 'cross-origin request refused' }); }
    if (!/^application\/json/.test(req.headers['content-type'] || '')) { return json(res, 415, { error: 'send Content-Type: application/json' }); }
    if (limited(ip)) { return json(res, 429, { error: 'slow down' }); }
    let body = '';
    for await (const chunk of req) { body += chunk; if (body.length > MAX_BODY) { return json(res, 413, { error: 'body too large' }); } }
    let status;
    try { status = parseStatus(JSON.parse(body)); } catch (e) { return json(res, 400, { error: e.message }); }
    if (!store.push(id, status)) { return json(res, 404, { error: 'unknown agent id' }); }
    return json(res, 200, { ok: true });
  }
}

module.exports = { createHandler };
