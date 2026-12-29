'use strict';
// Gemini CLI: reads session files under ~/.gemini/tmp/<project>/chats/*.json
// (point `geminiHome` elsewhere for a second account). A freshly-written
// session means the agent is working; a recent quota/rate-limit error in the
// newest session means it is resting (out of usage). Gemini CLI does not
// expose usage percentages locally, so no limits are reported.
const os = require('os');
const path = require('path');
const { readTail, newestFiles, cleanText, expandHome } = require('./util');

const DEFAULT_ACTIVE_SEC = 60;
const QUOTA_RE = /RESOURCE_EXHAUSTED|quota[^"\n]{0,40}exceeded|"code"\s*:\s*429/i;

// Last user prompt in a session file tail, best-effort ('' when not found).
function lastTask(text) {
  const matches = [...text.matchAll(/"type"\s*:\s*"user"[\s\S]{0,200}?"content"\s*:\s*"((?:[^"\\]|\\.)*)"/g)];
  if (!matches.length) { return ''; }
  try { return cleanText(JSON.parse(`"${matches[matches.length - 1][1]}"`), 40); }
  catch (e) { return ''; }
}

module.exports = {
  id: 'gemini-cli',
  description: 'Reads Gemini CLI session files (activity + out-of-usage detection)',
  lastTask,
  // options: { geminiHome, activeSec }
  async poll(agent, ctx) {
    const o = agent.options || {};
    const home = expandHome(o.geminiHome, ctx.home) || path.join(ctx.home || os.homedir(), '.gemini');
    const newest = newestFiles(path.join(home, 'tmp'), '.json', 4, 1)[0];
    if (!newest) { return { state: 'idle' }; }
    const active = (ctx.now - newest.mtimeMs) / 1000 < (Number(o.activeSec) || DEFAULT_ACTIVE_SEC);
    if (!active) { return { state: 'idle' }; }
    const text = readTail(newest.file, 400000);
    if (QUOTA_RE.test(text)) { return { state: 'resting', task: 'out of usage' }; }
    return { state: 'working', task: lastTask(text) || 'working' };
  },
};
