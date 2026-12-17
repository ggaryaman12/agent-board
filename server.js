#!/usr/bin/env node
'use strict';
// Agent Board server. Zero dependencies. Run:  node server.js [--config file] [--port 4321] [--lan] [--demo N]
const http = require('http');
const fs = require('fs');
const path = require('path');
const { loadConfig, parseConfig } = require('./lib/config');
const { StateStore } = require('./lib/state');
const { createHandler } = require('./lib/http');
const sec = require('./lib/security');
const adapters = require('./adapters');
const DemoCore = require('./public/demo-core.js');

const KEY_FILE = path.join(__dirname, '.board-key');

function parseArgs(argv) {
  const o = { port: Number(process.env.PORT) || 4321, lan: process.env.BOARD_LAN === '1', config: process.env.BOARD_CONFIG || '', tasks: '', demo: 0, command: '' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--lan') { o.lan = true; }
    else if (a === '--port') { o.port = Number(argv[++i]); }
    else if (a === '--config') { o.config = argv[++i]; }
    else if (a === '--tasks') { o.tasks = argv[++i]; }
    else if (a === '--demo') { o.demo = Math.max(1, Math.min(200, Number(argv[++i]) || 8)); }
    else if (a === 'key') { o.command = 'key'; }
    else if (a === '-h' || a === '--help') { o.command = 'help'; }
    else { console.error(`unknown argument: ${a}`); process.exit(2); }
  }
  if (!Number.isInteger(o.port) || o.port < 1 || o.port > 65535) { console.error('invalid --port'); process.exit(2); }
  return o;
}

const HELP = `Agent Board
  node server.js [options]
    --config <file>   agents file (default: ./agents.config.json, else the bundled example)
    --tasks <file>    tasks file (default: ./tasks.json)
    --port <n>        port (default 4321)
    --lan             also listen on your local network (needs the access key from another device)
    --demo <n>        ignore the config and show n simulated agents
  node server.js key  print the access key (for opening the board from your phone)`;

function demoConfig(n) {
  const agents = DemoCore.demoAgents(n).map(a => ({ name: a.name, kind: a.kind, color: a.color, adapter: 'demo', options: { seed: a.seed } }));
  return parseConfig({ board: { title: `Demo office · ${agents.length} agents` }, agents }, adapters.names());
}

function resolveConfig(opts) {
  if (opts.demo) { return demoConfig(opts.demo); }
  const candidates = opts.config ? [opts.config] : [path.resolve('agents.config.json'), path.join(__dirname, 'agents.config.json'), path.join(__dirname, 'agents.config.example.json')];
  const file = candidates.find(f => fs.existsSync(f));
  if (!file) { throw new Error('no agents config found'); }
  if (path.basename(file) === 'agents.config.example.json') { console.log('No agents.config.json found: using agents.config.example.json (copy it and edit it).'); }
  return loadConfig(file, adapters.names());
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.command === 'help') { return console.log(HELP); }
  if (opts.command === 'key') { return console.log(sec.loadOrCreateKey(KEY_FILE)); }
  let config;
  try { config = resolveConfig(opts); } catch (e) { console.error(`Config error: ${e.message}`); process.exit(1); }
  const key = sec.loadOrCreateKey(KEY_FILE);
  const store = new StateStore({ config, tasksFile: opts.tasks || (fs.existsSync(path.resolve('tasks.json')) ? path.resolve('tasks.json') : path.join(__dirname, 'tasks.json')) });
  const server = http.createServer(createHandler({ store, key, lan: opts.lan }));
  const host = opts.lan ? '0.0.0.0' : '127.0.0.1';
  server.on('error', e => { console.error(e.code === 'EADDRINUSE' ? `Port ${opts.port} is already in use (try --port).` : `Server error: ${e.message}`); process.exit(1); });
  server.listen(opts.port, host, () => {
    console.log(`Agent Board · ${config.agents.length} agents · http://127.0.0.1:${opts.port}`);
    if (opts.lan) { console.log(`LAN sharing is ON. Other devices need the access key (${sec.maskKey(key)}). Show it with: node server.js key`); }
    else { console.log('Local only (127.0.0.1). Use --lan to share on your network.'); }
  });
  const stop = () => { server.close(); process.exit(0); };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
}

if (require.main === module) { main(); }
module.exports = { parseArgs, resolveConfig, demoConfig };
