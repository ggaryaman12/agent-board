'use strict';
// Demo adapter: makes up believable activity so you can try the board without any real agent.
// options: { seed, scale }  scale > 1 speeds things up. Fully deterministic for a given time and seed.
const TASKS = ['Refactor auth module', 'Fix flaky checkout test', 'Write migration', 'Add dark mode', 'Review pull request',
  'Optimise image loader', 'Update API docs', 'Debug race condition', 'Add rate limiting', 'Upgrade dependencies',
  'Write unit tests', 'Profile slow query'];

// small deterministic hash -> [0, 1)
function rnd(n) { let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16; return (x >>> 0) / 4294967296; }
const hash = s => { let h = 7; for (let i = 0; i < s.length; i++) { h = Math.imul(h, 31) + s.charCodeAt(i) | 0; } return h; };

// The state of one demo agent at time `now` (ms).
function demoState(id, now, o = {}) {
  const base = hash(id) + (Number(o.seed) || 0), scale = Number(o.scale) || 1;
  const slot = Math.floor(now * scale / 1000 / 24);             // a new "mood" every 24 s
  const r = rnd(base + slot * 977);
  const usedFive = Math.round(rnd(base + 5) * 70 + (slot % 30));
  const limits = { fiveHour: { usedPercent: Math.min(99, usedFive), resetsAt: now + 3 * 3600e3 }, week: { usedPercent: Math.round(rnd(base + 9) * 60), resetsAt: now + 4 * 86400e3 } };
  if (r < 0.14) {
    limits.fiveHour.usedPercent = 100;
    return { state: 'resting', task: 'out of usage', limits, events: [] };
  }
  if (r < 0.62) {
    const task = TASKS[Math.floor(rnd(base + slot * 31) * TASKS.length)];
    const events = rnd(base + slot * 7) < 0.45 ? [{ id: `${id}:${slot}`, type: 'push', text: 'git push' }] : [];
    return { state: 'working', task, limits, events };
  }
  return { state: 'idle', task: '', limits, events: [] };
}

module.exports = {
  id: 'demo',
  description: 'Simulated agent for trying the board',
  demoState,
  async poll(agent, ctx) { return demoState(agent.id, ctx.now, agent.options); },
};
