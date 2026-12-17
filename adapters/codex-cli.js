'use strict';
// Codex CLI: reads session logs in ~/.codex/sessions/YYYY/MM/DD/*.jsonl (point `codexHome` elsewhere for a second account).
// Those logs contain the 5-hour and weekly usage windows, so this adapter reports limits and "resting" when one is used up.
const os = require('os');
const path = require('path');
const { readTail, newestFiles, cleanText, expandHome } = require('./util');

const DEFAULT_ACTIVE_SEC = 60;

// Newest rate_limits record in a log tail -> { fiveHour, week } (or null).
function parseLimits(text) {
  const lines = text.split('\n').filter(l => l.includes('"rate_limits"'));
  for (let i = lines.length - 1; i >= 0; i--) {
    let obj; try { obj = JSON.parse(lines[i]); } catch (e) { continue; }
    const rl = obj && obj.payload && obj.payload.rate_limits;
    if (!rl) { continue; }
    const win = w => (w && typeof w.used_percent === 'number' ? { usedPercent: w.used_percent, resetsAt: w.resets_at || null } : null);
    return { fiveHour: win(rl.primary), week: win(rl.secondary) };
  }
  return null;
}

function lastTask(text) {
  const lines = text.split('\n');
  for (let i = lines.length - 1; i >= 0; i--) {
    if (!lines[i].includes('"function_call"')) { continue; }
    let obj; try { obj = JSON.parse(lines[i]); } catch (e) { continue; }
    if (obj.payload && obj.payload.name) { return cleanText(String(obj.payload.name).replace(/_/g, ' '), 40); }
  }
  return '';
}

function gitEvents(text) {
  const out = [];
  for (const line of text.split('\n')) {
    if (!/git\s+(commit|push)/.test(line) || !line.includes('"function_call"')) { continue; }
    let obj; try { obj = JSON.parse(line); } catch (e) { continue; }
    const p = obj.payload || {};
    const args = typeof p.arguments === 'string' ? p.arguments : '';
    if (/\bgit\s+(commit|push)\b/.test(args)) { out.push({ id: String(p.call_id || p.id || line.length + args.slice(0, 20)), type: /\bgit\s+push\b/.test(args) ? 'push' : 'commit', text: 'git ' + (/\bpush\b/.test(args) ? 'push' : 'commit') }); }
  }
  return out.slice(-3);
}

const exhausted = (limits, now) => !!limits && ['fiveHour', 'week'].some(k => {
  const w = limits[k];
  if (!w || w.usedPercent < 100) { return false; }
  const reset = w.resetsAt ? new Date(w.resetsAt < 1e12 ? w.resetsAt * 1000 : w.resetsAt).getTime() : Infinity;
  return reset > now;
});

module.exports = {
  id: 'codex-cli',
  description: 'Reads Codex CLI session logs (activity + 5-hour/weekly limits)',
  parseLimits, exhausted,
  // options: { codexHome, activeSec }
  async poll(agent, ctx) {
    const o = agent.options || {};
    const home = expandHome(o.codexHome, ctx.home) || path.join(ctx.home || os.homedir(), '.codex');
    const newest = newestFiles(path.join(home, 'sessions'), '.jsonl', 4, 1)[0];
    if (!newest) { return { state: 'idle' }; }
    const text = readTail(newest.file, 400000);
    const limits = parseLimits(text);
    const active = (ctx.now - newest.mtimeMs) / 1000 < (Number(o.activeSec) || DEFAULT_ACTIVE_SEC);
    if (exhausted(limits, ctx.now)) { return { state: 'resting', task: 'out of usage', limits, events: gitEvents(text) }; }
    return { state: active ? 'working' : 'idle', task: active ? lastTask(text) || 'working' : '', limits, events: gitEvents(text) };
  },
};
