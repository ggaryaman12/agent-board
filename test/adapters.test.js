'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { adapters, pollAgent, names } = require('../adapters');
const { normalize } = require('../adapters/util');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'board-test-'));
const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };

test('registry has the documented adapters, each with id and poll()', () => {
  assert.deepStrictEqual(names().sort(), ['claude-code', 'codex-cli', 'demo', 'gemini-cli', 'generic', 'kiro-cli']);
  Object.values(adapters).forEach(a => { assert.strictEqual(typeof a.id, 'string'); assert.strictEqual(typeof a.poll, 'function'); });
});

test('normalize clamps and cleans whatever an adapter returns', () => {
  const r = normalize({ state: 'bogus', task: 'a\u0000b\n' + 'x'.repeat(200), limits: { fiveHour: { usedPercent: 250, resetsAt: 'nonsense' }, week: null },
    events: [{ id: 'e1', type: 'weird', text: 'hi' }, { nope: true }] });
  assert.strictEqual(r.state, 'idle');
  assert.ok(r.task.length <= 90 && !/[\u0000\n]/.test(r.task));
  assert.strictEqual(r.limits.fiveHour.usedPercent, 100);
  assert.strictEqual(r.limits.fiveHour.resetsAt, null);
  assert.strictEqual(r.events.length, 1);
  assert.strictEqual(r.events[0].type, 'push');
  assert.deepStrictEqual(normalize(null), { state: 'idle', task: '', limits: null, events: [] });
});

test('claude-code: working while a transcript is fresh, finds commits', async () => {
  const home = tmp();
  const file = path.join(home, '.claude', 'projects', 'proj-a', 's1.jsonl');
  const line = JSON.stringify({ message: { content: [{ type: 'tool_use', id: 'tu1', name: 'Edit', input: { file_path: '/some/dir/auth.js' } }] } });
  const commit = JSON.stringify({ message: { content: [{ type: 'tool_use', id: 'tu2', name: 'Bash', input: { command: 'git commit -m "fix"' } }] } });
  write(file, `{"cut\n${line}\n${commit}\n`);
  const a = adapters['claude-code'];
  const fresh = await a.poll({ options: {} }, { now: Date.now(), home });
  assert.strictEqual(fresh.state, 'working');
  assert.strictEqual(fresh.events[0].type, 'commit');
  assert.strictEqual(fresh.events[0].id, 'tu2');
  const stale = await a.poll({ options: {} }, { now: Date.now() + 10 * 60e3, home });
  assert.strictEqual(stale.state, 'idle');
  const none = await a.poll({ options: { projectsDir: path.join(home, 'missing') } }, { now: Date.now() });
  assert.strictEqual(none.state, 'idle');
  fs.rmSync(home, { recursive: true });
});

test('kiro-cli: busy process means working', async () => {
  const a = adapters['kiro-cli'];
  const ps = ' 0.0 /usr/bin/other\n 12.5 kiro-cli chat\n 3.0 /x/kiro-cli/runtime/node tui.js\n';
  assert.strictEqual(a.kiroCpu(ps).count, 2);
  assert.strictEqual((await a.poll({ options: {} }, { now: 0, exec: async () => ps })).state, 'working');
  assert.strictEqual((await a.poll({ options: {} }, { now: 0, exec: async () => ' 0.4 kiro-cli chat\n' })).state, 'idle');
  assert.strictEqual((await a.poll({ options: {} }, { now: 0, exec: async () => '' })).state, 'idle');
});

test('codex-cli: reports limits and rests when one is used up', async () => {
  const home = tmp(), now = Date.now();
  const rl = (p, s) => JSON.stringify({ payload: { rate_limits: { primary: { used_percent: p, resets_at: Math.floor(now / 1000) + 3600 }, secondary: { used_percent: s, resets_at: Math.floor(now / 1000) + 86400 } } } });
  const file = path.join(home, 'sessions', '2026', '01', '02', 'a.jsonl');
  write(file, rl(40, 10) + '\n');
  const a = adapters['codex-cli'];
  const ok = await a.poll({ options: { codexHome: home } }, { now });
  assert.strictEqual(ok.state, 'working');
  assert.strictEqual(ok.limits.fiveHour.usedPercent, 40);
  write(file, rl(100, 10) + '\n');
  const rest = await a.poll({ options: { codexHome: home } }, { now });
  assert.strictEqual(rest.state, 'resting');
  assert.strictEqual((await pollAgent({ adapter: 'codex-cli', options: { codexHome: home } }, { now })).limits.fiveHour.resetsAt.slice(0, 2), '20');
  assert.strictEqual(a.parseLimits('no limits here'), null);
  fs.rmSync(home, { recursive: true });
});

test('gemini-cli: fresh session is working, quota error rests, stale is idle', async () => {
  const home = tmp(), now = Date.now();
  const file = path.join(home, '.gemini', 'tmp', 'proj', 'chats', 'session-1.json');
  const session = (extra) => JSON.stringify({ messages: [{ type: 'user', content: 'Fix the tests' }, extra] });
  write(file, session({ type: 'gemini', content: 'on it' }));
  const a = adapters['gemini-cli'];
  const fresh = await a.poll({ options: {} }, { now, home });
  assert.strictEqual(fresh.state, 'working');
  assert.strictEqual(fresh.task, 'Fix the tests');
  write(file, session({ type: 'error', content: 'RESOURCE_EXHAUSTED: quota exceeded' }));
  assert.strictEqual((await a.poll({ options: {} }, { now, home })).state, 'resting');
  assert.strictEqual((await a.poll({ options: {} }, { now: now + 10 * 60e3, home })).state, 'idle');
  assert.strictEqual((await a.poll({ options: { geminiHome: path.join(home, 'missing') } }, { now })).state, 'idle');
  fs.rmSync(home, { recursive: true });
});

test('generic: validates pushes, honours the ttl, reads a status file', async () => {
  const a = adapters.generic;
  assert.throws(() => a.parseStatus({ state: 'dancing' }), /state/);
  assert.throws(() => a.parseStatus([]), /object/);
  const ok = a.parseStatus({ state: 'working', task: 'Fix it', event: { type: 'commit', text: 'git commit' } });
  const now = Date.now(), pushed = new Map([['bot', { at: now - 1000, status: ok }]]);
  const live = await a.poll({ id: 'bot', options: {} }, { now, pushed });
  assert.strictEqual(live.state, 'working');
  assert.strictEqual(live.events.length, 1);
  const old = await a.poll({ id: 'bot', options: { ttlSec: 1 } }, { now: now + 5000, pushed });
  assert.strictEqual(old.state, 'idle');
  const dir = tmp(), file = path.join(dir, 's.json');
  write(file, JSON.stringify({ state: 'resting', task: 'sleepy' }));
  assert.strictEqual((await a.poll({ id: 'x', options: { statusFile: file } }, { now: Date.now(), pushed: new Map() })).state, 'resting');
  write(file, '{broken');
  assert.strictEqual((await a.poll({ id: 'x', options: { statusFile: file } }, { now: Date.now(), pushed: new Map() })).state, 'idle');
  fs.rmSync(dir, { recursive: true });
});

test('demo adapter is deterministic and covers all states', () => {
  const { demoState } = adapters.demo;
  assert.deepStrictEqual(demoState('a', 1e12), demoState('a', 1e12));
  const seen = new Set();
  for (let i = 0; i < 200; i++) { seen.add(demoState('agent-' + (i % 10), 1.7e12 + i * 24000).state); }
  assert.deepStrictEqual([...seen].sort(), ['idle', 'resting', 'working']);
});

test('pollAgent survives a crashing adapter and an unknown one', async () => {
  const reg = { boom: { poll() { throw new Error('kaput'); } } };
  const r = await pollAgent({ adapter: 'boom' }, { now: 0 }, reg);
  assert.strictEqual(r.state, 'idle');
  assert.match(r.error, /kaput/);
  assert.strictEqual((await pollAgent({ adapter: 'missing' }, { now: 0 }, reg)).state, 'idle');
});
