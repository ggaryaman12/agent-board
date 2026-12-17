'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { parseConfig } = require('../lib/config');
const adapters = require('../adapters');

const names = adapters.names();

test('parses a minimal config and fills defaults', () => {
  const c = parseConfig({ agents: [{ name: 'Alpha' }, { name: 'Beta', kind: 'robot', color: '#AABBCC', adapter: 'demo' }] }, names);
  assert.strictEqual(c.agents.length, 2);
  assert.strictEqual(c.agents[0].id, 'alpha');
  assert.strictEqual(c.agents[0].adapter, 'generic');
  assert.ok(['human', 'ghost', 'robot'].includes(c.agents[0].kind));
  assert.strictEqual(c.agents[1].color, '#aabbcc');
  assert.strictEqual(c.board.pollIntervalMs, 2000);
});

test('makes ids unique', () => {
  const c = parseConfig({ agents: [{ name: 'Bot' }, { name: 'Bot' }, { name: 'bot' }] }, names);
  assert.deepStrictEqual(c.agents.map(a => a.id), ['bot', 'bot-2', 'bot-3']);
});

test('accepts a JSON string', () => {
  assert.strictEqual(parseConfig('{"agents":[{"name":"X"}]}', names).agents.length, 1);
});

test('rejects bad input with readable messages', () => {
  const bad = (cfg, re) => assert.throws(() => parseConfig(cfg, names), re);
  bad('not json', /not valid JSON/);
  bad([], /JSON object/);
  bad({}, /non-empty array/);
  bad({ agents: [] }, /non-empty array/);
  bad({ agents: [{}] }, /name/);
  bad({ agents: [{ name: 'x'.repeat(40) }] }, /name/);
  bad({ agents: [{ name: 'A', kind: 'dragon' }] }, /kind/);
  bad({ agents: [{ name: 'A', color: 'red' }] }, /color/);
  bad({ agents: [{ name: 'A', adapter: 'nope' }] }, /unknown/);
  bad({ agents: [{ name: 'A', options: [] }] }, /options/);
  bad({ board: 5, agents: [{ name: 'A' }] }, /board/);
});

test('clamps the poll interval', () => {
  assert.strictEqual(parseConfig({ board: { pollIntervalMs: 5 }, agents: [{ name: 'A' }] }).board.pollIntervalMs, 500);
  assert.strictEqual(parseConfig({ board: { pollIntervalMs: 9e9 }, agents: [{ name: 'A' }] }).board.pollIntervalMs, 60000);
});

test('the bundled example config is valid', () => {
  const c = parseConfig(require('fs').readFileSync(require('path').join(__dirname, '..', 'agents.config.example.json'), 'utf8'), names);
  assert.ok(c.agents.length >= 3);
});
