'use strict';
// Adapter registry. An adapter is one small file exporting:
//   { id: string, description: string, poll(agent, ctx) -> Promise<{ state, task?, limits?, events? }> }
// See docs/ADAPTERS.md.
const { normalize } = require('./util');

const adapters = {};
for (const name of ['claude-code', 'kiro-cli', 'codex-cli', 'gemini', 'generic', 'demo']) {
  const a = require(`./${name}`);
  adapters[a.id] = a;
}

const names = () => Object.keys(adapters);
const POLL_TIMEOUT_MS = 6000;

// Poll one agent; an adapter that throws or hangs just reports "idle".
async function pollAgent(agent, ctx, registry = adapters) {
  const adapter = registry[agent.adapter];
  if (!adapter) { return normalize({}); }
  let timer;
  try {
    const result = await Promise.race([
      Promise.resolve(adapter.poll(agent, ctx)),
      new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('adapter timeout')), POLL_TIMEOUT_MS); }),
    ]);
    return normalize(result);
  } catch (e) {
    return { ...normalize({}), error: String(e.message || e).slice(0, 100) };
  } finally { clearTimeout(timer); }
}

module.exports = { adapters, names, pollAgent };
