'use strict';
// Helpers shared by the adapters.
const fs = require('fs');
const { execFile } = require('child_process');

const os = require('os');

// "~/x" -> absolute path in the home directory.
const expandHome = (p, home) => (typeof p === 'string' && (p === '~' || p.startsWith('~/')) ? (home || os.homedir()) + p.slice(1) : p);

const STATES = ['working', 'idle', 'resting'];

// Run a command, resolve with its stdout ('' on any error). Never rejects.
const run = (cmd, args, ms = 5000) => new Promise(resolve => {
  execFile(cmd, args, { timeout: ms, maxBuffer: 4 << 20 }, (err, out) => resolve(err ? '' : String(out)));
});

// Last `bytes` of a file as text ('' if unreadable).
function readTail(file, bytes = 200000) {
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const size = fs.fstatSync(fd).size, len = Math.min(size, bytes), buf = Buffer.alloc(len);
    fs.readSync(fd, buf, 0, len, size - len);
    return buf.toString('utf8');
  } catch (e) { return ''; } finally { if (fd !== undefined) { try { fs.closeSync(fd); } catch (e) { /* ignore */ } } }
}

// All files under `dir` (depth-limited) ending with `ext`, newest first: [{ file, mtimeMs }]
function newestFiles(dir, ext, maxDepth = 4, limit = 40) {
  const out = [];
  const walk = (d, depth) => {
    let names;
    try { names = fs.readdirSync(d, { withFileTypes: true }); } catch (e) { return; }
    for (const n of names) {
      const p = `${d}/${n.name}`;
      if (n.isDirectory()) { if (depth < maxDepth) { walk(p, depth + 1); } }
      else if (n.name.endsWith(ext)) { try { out.push({ file: p, mtimeMs: fs.statSync(p).mtimeMs }); } catch (e) { /* vanished */ } }
    }
  };
  walk(dir, 0);
  return out.sort((a, b) => b.mtimeMs - a.mtimeMs).slice(0, limit);
}

// Plain text only, no control characters, bounded length.
const cleanText = (s, max = 80) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max);

const clampPct = n => { const v = Number(n); return Number.isFinite(v) ? Math.min(100, Math.max(0, v)) : null; };
const isoOrNull = v => {
  if (v == null) { return null; }
  const d = typeof v === 'number' ? new Date(v < 1e12 ? v * 1000 : v) : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};
const windowOf = w => (w && clampPct(w.usedPercent) !== null ? { usedPercent: clampPct(w.usedPercent), resetsAt: isoOrNull(w.resetsAt) } : null);

// Turn whatever an adapter returned into the one shape the server and the page rely on.
function normalize(r) {
  const o = r && typeof r === 'object' ? r : {};
  const limits = o.limits && typeof o.limits === 'object'
    ? { fiveHour: windowOf(o.limits.fiveHour), week: windowOf(o.limits.week) } : null;
  const events = (Array.isArray(o.events) ? o.events : []).slice(0, 10)
    .filter(e => e && typeof e.id === 'string')
    .map(e => ({ id: e.id.slice(0, 80), type: ['commit', 'push', 'file'].includes(e.type) ? e.type : 'push', text: cleanText(e.text, 90) }));
  return { state: STATES.includes(o.state) ? o.state : 'idle', task: cleanText(o.task, 90), limits: limits && (limits.fiveHour || limits.week) ? limits : null, events };
}

module.exports = { expandHome, STATES, run, readTail, newestFiles, cleanText, clampPct, isoOrNull, windowOf, normalize };
