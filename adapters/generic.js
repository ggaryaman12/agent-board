'use strict';
// Generic adapter: any tool can report its status, in one of two ways.
//   1. Write a JSON file and set options.statusFile   -> {"state":"working","task":"Fixing tests"}
//   2. HTTP push:  POST /api/agents/<id>/status        (same JSON body; from this machine, or with the key)
// Body fields: state ("working" | "idle" | "resting"), task, limits {fiveHour:{usedPercent,resetsAt}, week:{...}},
//              event {type:"commit"|"push"|"file", text}
// A status older than options.ttlSec (default 120) is treated as idle.
const fs = require('fs');
const { cleanText, expandHome } = require('./util');

const DEFAULT_TTL_SEC = 120;

// Validate a pushed / file status body. Returns a normalised object or throws Error.
function parseStatus(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) { throw new Error('body must be a JSON object'); }
  if (!['working', 'idle', 'resting'].includes(body.state)) { throw new Error('state must be working, idle or resting'); }
  const out = { state: body.state, task: cleanText(body.task, 90) };
  if (body.limits && typeof body.limits === 'object') { out.limits = body.limits; }
  if (body.event && typeof body.event === 'object') {
    out.event = { type: body.event.type, text: cleanText(body.event.text, 90) };
  }
  return out;
}

module.exports = {
  id: 'generic',
  description: 'JSON status file or HTTP push',
  parseStatus,
  // options: { statusFile, ttlSec }
  async poll(agent, ctx) {
    const o = agent.options || {};
    const ttl = (Number(o.ttlSec) || DEFAULT_TTL_SEC) * 1000;
    let status = null, at = 0;
    if (o.statusFile) {
      const file = expandHome(o.statusFile);
      try {
        const st = fs.statSync(file);
        status = parseStatus(JSON.parse(fs.readFileSync(file, 'utf8')));
        at = st.mtimeMs;
      } catch (e) { status = null; }
    }
    const pushed = ctx.pushed && ctx.pushed.get(agent.id);
    if (pushed && pushed.at > at) { status = pushed.status; at = pushed.at; }
    if (!status || ctx.now - at > ttl) { return { state: 'idle' }; }
    const events = status.event ? [{ id: `${agent.id}:${at}`, type: status.event.type, text: status.event.text }] : [];
    return { state: status.state, task: status.task, limits: status.limits, events };
  },
};
