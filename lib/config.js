'use strict';
// Parse and validate agents.config.json. Pure functions: no I/O except loadConfig().
const fs = require('fs');

const KINDS = ['human', 'ghost', 'robot'];
const PALETTE = ['#d97757', '#7c6cf2', '#14b8a6', '#f59e0b', '#ec4899', '#3b82f6', '#84cc16', '#ef4444', '#06b6d4', '#a855f7'];
const MAX_AGENTS = 200;
const DEFAULT_POLL_MS = 2000;
const MIN_POLL_MS = 500;
const MAX_POLL_MS = 60000;

const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'agent';
const isPlainObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);

// Returns { board, agents }. Throws Error with a readable message on invalid input.
function parseConfig(input, knownAdapters) {
  const raw = typeof input === 'string' ? safeJson(input) : input;
  if (!isPlainObject(raw)) { throw new Error('config must be a JSON object'); }
  if (!Array.isArray(raw.agents) || raw.agents.length === 0) { throw new Error('config.agents must be a non-empty array'); }
  if (raw.agents.length > MAX_AGENTS) { throw new Error(`config.agents has more than ${MAX_AGENTS} entries`); }

  const board = parseBoard(raw.board);
  const usedIds = new Set();
  const agents = raw.agents.map((a, i) => {
    const where = `agents[${i}]`;
    if (!isPlainObject(a)) { throw new Error(`${where} must be an object`); }
    const name = typeof a.name === 'string' ? a.name.trim() : '';
    if (!name || name.length > 32) { throw new Error(`${where}.name must be 1-32 characters`); }
    const kind = a.kind === undefined ? KINDS[i % KINDS.length] : a.kind;
    if (!KINDS.includes(kind)) { throw new Error(`${where}.kind must be one of ${KINDS.join(', ')}`); }
    const color = a.color === undefined ? PALETTE[i % PALETTE.length] : a.color;
    if (typeof color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(color)) { throw new Error(`${where}.color must look like #rrggbb`); }
    const adapter = a.adapter === undefined ? 'generic' : a.adapter;
    if (typeof adapter !== 'string' || (knownAdapters && !knownAdapters.includes(adapter))) {
      throw new Error(`${where}.adapter "${adapter}" is unknown${knownAdapters ? ` (known: ${knownAdapters.join(', ')})` : ''}`);
    }
    const options = a.options === undefined ? {} : a.options;
    if (!isPlainObject(options)) { throw new Error(`${where}.options must be an object`); }
    let id = slug(name), n = 2;
    while (usedIds.has(id)) { id = `${slug(name)}-${n++}`; }
    usedIds.add(id);
    return { id, name, kind, color: color.toLowerCase(), adapter, options };
  });
  return { board, agents };
}

function parseBoard(b) {
  if (b === undefined) { return { title: 'Agent Office', pollIntervalMs: DEFAULT_POLL_MS }; }
  if (!isPlainObject(b)) { throw new Error('config.board must be an object'); }
  const title = b.title === undefined ? 'Agent Office' : String(b.title).slice(0, 60);
  let poll = b.pollIntervalMs === undefined ? DEFAULT_POLL_MS : Number(b.pollIntervalMs);
  if (!Number.isFinite(poll)) { throw new Error('config.board.pollIntervalMs must be a number'); }
  poll = Math.min(MAX_POLL_MS, Math.max(MIN_POLL_MS, Math.round(poll)));
  return { title, pollIntervalMs: poll };
}

function safeJson(text) {
  try { return JSON.parse(text); } catch (e) { throw new Error(`config is not valid JSON: ${e.message}`); }
}

function loadConfig(file, knownAdapters) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { throw new Error(`cannot read config ${file}: ${e.code || e.message}`); }
  return parseConfig(text, knownAdapters);
}

module.exports = { parseConfig, loadConfig, KINDS, PALETTE, MAX_AGENTS, slug };
