'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const DemoCore = require('../public/demo-core.js');
const { demoConfig } = require('../server.js');
const { demoState } = require('../adapters/demo.js');

test('the server demo adapter and the browser demo share one implementation', () => {
  assert.strictEqual(demoState, DemoCore.demoState);
});

test('server --demo config and browser demo describe the same agents', () => {
  const cfg = demoConfig(12).agents, mine = DemoCore.demoAgents(12);
  assert.deepStrictEqual(cfg.map(a => [a.id, a.name, a.kind, a.color, a.options.seed]), mine.map(a => [a.id, a.name, a.kind, a.color, a.seed]));
});

test('clampCount handles junk', () => {
  assert.strictEqual(DemoCore.clampCount('50'), 50);
  assert.strictEqual(DemoCore.clampCount('abc'), DemoCore.DEFAULT_AGENTS);
  assert.strictEqual(DemoCore.clampCount(0), 1);
  assert.strictEqual(DemoCore.clampCount(99999), DemoCore.MAX_AGENTS);
});

for (const n of [3, 12, 50]) {
  test(`browser demo with ${n} agents produces a valid /api/state shaped object`, () => {
    const demo = DemoCore.createDemo(n), t0 = 1.7e12;
    const first = demo.poll(t0);
    assert.strictEqual(first.agents.length, n);
    assert.deepStrictEqual(first.events, [], 'no history replay on the first poll');
    first.agents.forEach(a => {
      assert.ok(['working', 'idle', 'resting'].includes(a.state));
      assert.ok(a.limits.fiveHour.usedPercent >= 0 && a.limits.fiveHour.usedPercent <= 100);
      assert.ok(!Number.isNaN(Date.parse(a.limits.week.resetsAt)));
    });
    assert.ok(first.tasks.every(t => first.agents.some(a => a.id === t.agent)));
    const ids = new Set(), states = new Set();
    for (let i = 1; i <= 60; i++) {
      const s = demo.poll(t0 + i * 24000);
      s.events.forEach(e => { assert.ok(!ids.has(e.id), 'event ids are unique'); ids.add(e.id); assert.ok(first.agents.some(a => a.id === e.agent)); });
      s.agents.forEach(a => states.add(a.state));
    }
    if (n >= 12) { assert.ok(ids.size > 0, 'pushes happen'); assert.strictEqual(states.size, 3); }
  });
}

test('the page only uses relative asset paths, so it works under /repo-name/ on GitHub Pages', () => {
  const dir = path.join(__dirname, '..', 'public');
  const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  const refs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(m => m[1]).filter(r => !r.startsWith('data:'));
  assert.ok(refs.length >= 7);
  refs.forEach(r => { assert.ok(!r.startsWith('/') && !/^https?:/.test(r), `relative: ${r}`); assert.ok(fs.existsSync(path.join(dir, r)), `exists: ${r}`); });
  const app = fs.readFileSync(path.join(dir, 'app.js'), 'utf8');
  assert.ok(!/fetch\('\//.test(app) && !/EventSource\('\//.test(app), 'no absolute API paths');
});
