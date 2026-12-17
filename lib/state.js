'use strict';
// Holds the board state. Polling is cheap by design:
//   * nothing is polled while nobody is watching,
//   * concurrent requests share one refresh,
//   * results are cached for `ttlMs`,
//   * subscribers (SSE) are only notified when something actually changed.
const fs = require('fs');
const { pollAgent } = require('../adapters');
const { slug } = require('./config');

const MAX_SEEN_EVENTS = 500;
const MAX_TASKS = 200;
const STATUSES = ['todo', 'doing', 'review', 'done'];

// tasks.json -> [{ id, title, agent (agent id or ''), status }] ; tolerant of bad input.
function parseTasks(text, agents) {
  let raw;
  try { raw = JSON.parse(text); } catch (e) { return []; }
  const list = Array.isArray(raw && raw.tasks) ? raw.tasks : [];
  const byName = new Map();
  agents.forEach(a => { byName.set(a.id, a.id); byName.set(a.name.toLowerCase(), a.id); });
  return list.slice(0, MAX_TASKS).filter(t => t && typeof t.title === 'string' && STATUSES.includes(t.status)).map((t, i) => ({
    id: String(t.id == null ? `task-${i}` : t.id).slice(0, 40),
    title: t.title.slice(0, 90),
    agent: byName.get(slug(t.agent || '')) || byName.get(String(t.agent || '').toLowerCase()) || '',
    status: t.status,
  }));
}

class StateStore {
  constructor({ config, tasksFile, ctx = {}, ttlMs }) {
    this.config = config;
    this.tasksFile = tasksFile;
    this.ctx = { home: undefined, exec: undefined, ...ctx, pushed: new Map() };
    this.ttlMs = ttlMs || Math.max(500, config.board.pollIntervalMs - 100);
    this.cache = null;
    this.cacheAt = 0;
    this.inflight = null;
    this.lastJson = '';
    this.seenEvents = new Set();
    this.firstPoll = true;
    this.seq = 0;
    this.subscribers = new Set();
    this.timer = null;
    this.tasksCache = { mtimeMs: -1, tasks: [] };
  }

  // Called by POST /api/agents/:id/status (generic adapter). Returns false for an unknown agent.
  push(agentId, status) {
    if (!this.config.agents.some(a => a.id === agentId)) { return false; }
    this.ctx.pushed.set(agentId, { at: Date.now(), status });
    this.cacheAt = 0;                         // next read sees it
    if (this.subscribers.size) { this.refresh(); }
    return true;
  }

  readTasks() {
    try {
      const st = fs.statSync(this.tasksFile);
      if (st.mtimeMs !== this.tasksCache.mtimeMs) {
        this.tasksCache = { mtimeMs: st.mtimeMs, tasks: parseTasks(fs.readFileSync(this.tasksFile, 'utf8'), this.config.agents) };
      }
    } catch (e) { this.tasksCache = { mtimeMs: -1, tasks: [] }; }
    return this.tasksCache.tasks;
  }

  async get() {
    if (this.cache && Date.now() - this.cacheAt < this.ttlMs) { return this.cache; }
    return this.refresh();
  }

  refresh() {
    if (this.inflight) { return this.inflight; }
    this.inflight = this.compute().then(state => {
      this.cache = state; this.cacheAt = Date.now();
      const json = JSON.stringify({ ...state, at: 0 });
      if (json !== this.lastJson) { this.lastJson = json; this.subscribers.forEach(fn => fn(state)); }
      return state;
    }).finally(() => { this.inflight = null; });
    return this.inflight;
  }

  async compute() {
    const now = Date.now(), ctx = { ...this.ctx, now };
    const results = await Promise.all(this.config.agents.map(a => pollAgent(a, ctx)));
    const events = [];
    const agents = this.config.agents.map((a, i) => {
      const r = results[i];
      r.events.forEach(e => {
        if (this.seenEvents.has(e.id)) { return; }
        this.seenEvents.add(e.id);
        if (!this.firstPoll) { events.push({ id: ++this.seq, agent: a.id, type: e.type, text: e.text }); }   // do not replay history on start
      });
      return { id: a.id, name: a.name, kind: a.kind, color: a.color, adapter: a.adapter, state: r.state, task: r.task, limits: r.limits };
    });
    if (this.seenEvents.size > MAX_SEEN_EVENTS) { this.seenEvents = new Set([...this.seenEvents].slice(-MAX_SEEN_EVENTS / 2)); }
    this.firstPoll = false;
    return { at: new Date(now).toISOString(), title: this.config.board.title, agents, tasks: this.readTasks(), events };
  }

  subscribe(fn) {
    this.subscribers.add(fn);
    this.startTimer();
    return () => { this.subscribers.delete(fn); if (!this.subscribers.size) { this.stopTimer(); } };
  }

  startTimer() {
    if (this.timer) { return; }
    this.timer = setInterval(() => { this.refresh().catch(() => {}); }, this.config.board.pollIntervalMs);
    this.timer.unref();
  }

  stopTimer() { clearInterval(this.timer); this.timer = null; }
}

module.exports = { StateStore, parseTasks, STATUSES };
