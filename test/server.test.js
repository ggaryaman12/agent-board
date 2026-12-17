'use strict';
const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { parseConfig } = require('../lib/config');
const { StateStore, parseTasks } = require('../lib/state');
const { createHandler } = require('../lib/http');
const adapters = require('../adapters');

function start(lan = false) {
  const config = parseConfig({ agents: [{ name: 'Pusher', adapter: 'generic' }, { name: 'Sim', adapter: 'demo' }] }, adapters.names());
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'board-srv-'));
  const tasksFile = path.join(dir, 'tasks.json');
  fs.writeFileSync(tasksFile, JSON.stringify({ tasks: [{ id: 'a', title: 'T1', agent: 'pusher', status: 'doing' }, { id: 'b', title: 'bad', status: 'nope' }] }));
  const store = new StateStore({ config, tasksFile, ttlMs: 10 });
  const server = http.createServer(createHandler({ store, key: 'k'.repeat(48), lan }));
  return new Promise(res => server.listen(0, '127.0.0.1', () => res({ server, port: server.address().port, dir })));
}
const req = (port, method, p, { headers = {}, body } = {}) => new Promise((resolve, reject) => {
  const r = http.request({ port, host: '127.0.0.1', method, path: p, headers }, res => { let d = ''; res.on('data', c => { d += c; }); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: d })); });
  r.on('error', reject); if (body) { r.write(body); } r.end();
});

test('serves state, static files and security headers; refuses odd hosts and paths', async () => {
  const { server, port, dir } = await start();
  try {
    const st = await req(port, 'GET', '/api/state');
    assert.strictEqual(st.status, 200);
    const j = JSON.parse(st.body);
    assert.strictEqual(j.agents.length, 2);
    assert.strictEqual(j.tasks.length, 1);
    assert.strictEqual(j.tasks[0].agent, 'pusher');
    assert.ok(!JSON.stringify(j).includes(os.homedir()));
    const page = await req(port, 'GET', '/');
    assert.strictEqual(page.status, 200);
    assert.match(page.headers['content-security-policy'], /default-src 'self'/);
    assert.strictEqual(page.headers['x-content-type-options'], 'nosniff');
    assert.strictEqual((await req(port, 'GET', '/', { headers: { Host: 'evil.example' } })).status, 403);
    assert.strictEqual((await req(port, 'GET', '/..%2f..%2fpackage.json')).status, 404);
    assert.strictEqual((await req(port, 'GET', '/server.js')).status, 404);
    assert.strictEqual((await req(port, 'GET', '/.board-key')).status, 404);
  } finally { server.close(); fs.rmSync(dir, { recursive: true }); }
});

test('status push: validated, same-origin only, shows up in state', async () => {
  const { server, port, dir } = await start();
  try {
    const json = { 'Content-Type': 'application/json' };
    assert.strictEqual((await req(port, 'POST', '/api/agents/pusher/status', { headers: json, body: '{"state":"working","task":"Hello"}' })).status, 200);
    const s = JSON.parse((await req(port, 'GET', '/api/state')).body);
    assert.strictEqual(s.agents[0].state, 'working');
    assert.strictEqual(s.agents[0].task, 'Hello');
    assert.strictEqual((await req(port, 'POST', '/api/agents/pusher/status', { headers: json, body: '{"state":"x"}' })).status, 400);
    assert.strictEqual((await req(port, 'POST', '/api/agents/pusher/status', { headers: json, body: '{nope' })).status, 400);
    assert.strictEqual((await req(port, 'POST', '/api/agents/ghost/status', { headers: json, body: '{"state":"idle"}' })).status, 404);
    assert.strictEqual((await req(port, 'POST', '/api/agents/pusher/status', { headers: { 'Content-Type': 'text/plain' }, body: '{"state":"idle"}' })).status, 415);
    assert.strictEqual((await req(port, 'POST', '/api/agents/pusher/status', { headers: { ...json, Origin: 'http://evil.example' }, body: '{"state":"idle"}' })).status, 403);
    assert.strictEqual((await req(port, 'POST', '/api/agents/pusher/status', { headers: json, body: JSON.stringify({ state: 'idle', task: 'x'.repeat(20000) }) })).status, 413);
  } finally { server.close(); fs.rmSync(dir, { recursive: true }); }
});

test('SSE sends a first state frame', async () => {
  const { server, port, dir } = await start();
  try {
    const first = await new Promise((resolve, reject) => {
      const r = http.get({ port, host: '127.0.0.1', path: '/api/events' }, res => { res.setEncoding('utf8'); res.once('data', d => { r.destroy(); resolve(d); }); });
      r.on('error', e => { if (e.code !== 'ECONNRESET') { reject(e); } });
    });
    assert.match(first, /^data: \{"at":/);
  } finally { server.close(); fs.rmSync(dir, { recursive: true }); }
});

test('parseTasks tolerates garbage', () => {
  assert.deepStrictEqual(parseTasks('nope', []), []);
  assert.deepStrictEqual(parseTasks('{"tasks":[1,null,{"title":"x","status":"todo"}]}', []).map(t => t.title), ['x']);
});
