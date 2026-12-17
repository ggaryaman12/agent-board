'use strict';
// Simulated agents. One source of truth for the `demo` adapter (server) and for the browser-only demo
// mode (GitHub Pages, ?demo=N). Pure functions: no I/O, no globals except the UMD wrapper.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); } else { root.DemoCore = factory(); }
}(typeof self !== 'undefined' ? self : this, function () {
  const KINDS = ['human', 'ghost', 'robot'];
  const PALETTE = ['#d97757', '#7c6cf2', '#14b8a6', '#f59e0b', '#ec4899', '#3b82f6', '#84cc16', '#ef4444', '#06b6d4', '#a855f7'];
  const TASKS = ['Refactor auth module', 'Fix flaky checkout test', 'Write migration', 'Add dark mode', 'Review pull request',
    'Optimise image loader', 'Update API docs', 'Debug race condition', 'Add rate limiting', 'Upgrade dependencies',
    'Write unit tests', 'Profile slow query'];
  const STATUSES = ['todo', 'doing', 'review', 'done'];
  const MAX_AGENTS = 200, DEFAULT_AGENTS = 8, MAX_SEEN_EVENTS = 500;
  const MOOD_SECONDS = 24, TASK_SECONDS = 40;

  // small deterministic hash -> [0, 1)
  function rnd(n) { let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16; return (x >>> 0) / 4294967296; }
  const hash = s => { let h = 7; for (let i = 0; i < s.length; i++) { h = Math.imul(h, 31) + s.charCodeAt(i) | 0; } return h; };

  // The state of one demo agent at time `now` (ms).
  function demoState(id, now, o = {}) {
    const base = hash(id) + (Number(o.seed) || 0), scale = Number(o.scale) || 1;
    const slot = Math.floor(now * scale / 1000 / MOOD_SECONDS);        // a new "mood" every 24 s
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

  const clampCount = n => { const v = Math.floor(Number(n)); return Number.isFinite(v) ? Math.min(MAX_AGENTS, Math.max(1, v)) : DEFAULT_AGENTS; };

  // [{ id, name, kind, color, seed }] for n made-up agents. The server config and the browser demo both use this.
  function demoAgents(n) {
    return Array.from({ length: clampCount(n) }, (_, i) => ({ id: `agent-${i + 1}`, name: `Agent ${i + 1}`, kind: KINDS[i % KINDS.length], color: PALETTE[i % PALETTE.length], seed: i }));
  }

  // A small task board that moves along over time, so folders fly between shelf, desks and the cabinet.
  function demoTasks(agents, now, scale = 1) {
    const count = Math.min(24, Math.max(4, Math.round(agents.length * 1.5))), slot = Math.floor(now * scale / 1000 / TASK_SECONDS), out = [];
    for (let i = 0; i < count; i++) {
      const status = STATUSES[Math.floor(rnd(i * 131 + slot * 17 + 3) * 4)];
      out.push({ id: `demo-${i}`, title: TASKS[i % TASKS.length], agent: agents[i % agents.length].id, status });
    }
    return out;
  }

  // The same state object the server sends from /api/state, computed in the browser.
  // Events are reported once and never for history: the first poll only records what already exists.
  function createDemo(n, { scale = 1, title } = {}) {
    const agents = demoAgents(n);
    let seen = new Set(), first = true, seq = 0;
    return {
      agents,
      poll(now) {
        const events = [];
        const list = agents.map(a => {
          const r = demoState(a.id, now, { seed: a.seed, scale });
          r.events.forEach(e => {
            if (seen.has(e.id)) { return; }
            seen.add(e.id);
            if (!first) { events.push({ id: ++seq, agent: a.id, type: e.type, text: e.text }); }
          });
          return { id: a.id, name: a.name, kind: a.kind, color: a.color, adapter: 'demo', state: r.state, task: r.task, limits: isoLimits(r.limits) };
        });
        if (seen.size > MAX_SEEN_EVENTS) { seen = new Set([...seen].slice(-MAX_SEEN_EVENTS / 2)); }
        first = false;
        return { at: new Date(now).toISOString(), title: title || `Demo office · ${agents.length} agents`, agents: list, tasks: demoTasks(agents, now, scale), events };
      },
    };
  }

  const isoLimits = l => ({
    fiveHour: { usedPercent: l.fiveHour.usedPercent, resetsAt: new Date(l.fiveHour.resetsAt).toISOString() },
    week: { usedPercent: l.week.usedPercent, resetsAt: new Date(l.week.resetsAt).toISOString() },
  });

  return { KINDS, PALETTE, TASKS, MAX_AGENTS, DEFAULT_AGENTS, rnd, demoState, demoAgents, demoTasks, createDemo, clampCount };
}));
