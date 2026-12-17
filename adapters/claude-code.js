'use strict';
// Claude Code: reads the session transcripts Claude Code writes to ~/.claude/projects/**/*.jsonl.
// An agent is "working" while a transcript was written to within `activeSec`.
// Claude Code does not store its usage limits locally, so no limits are reported.
const os = require('os');
const path = require('path');
const { readTail, newestFiles, cleanText, expandHome } = require('./util');

const DEFAULT_ACTIVE_SEC = 45;

// Last tool call (name + short target) and recent `git commit` / `git push` commands in a transcript tail.
function parseTranscript(text) {
  let task = '';
  const events = [];
  for (const line of text.split('\n')) {
    if (!line.includes('"tool_use"')) { continue; }
    let obj;
    try { obj = JSON.parse(line); } catch (e) { continue; }   // first line of a tail can be cut in half
    const parts = obj && obj.message && Array.isArray(obj.message.content) ? obj.message.content : [];
    for (const p of parts) {
      if (!p || p.type !== 'tool_use') { continue; }
      const input = p.input || {};
      const target = input.file_path ? path.basename(String(input.file_path)) : (input.pattern || input.description || '');
      task = cleanText(`${p.name} ${target}`.trim(), 60);
      const cmd = typeof input.command === 'string' ? input.command : '';
      if (/\bgit\s+(commit|push)\b/.test(cmd)) {
        events.push({ id: String(p.id), type: /\bgit\s+push\b/.test(cmd) ? 'push' : 'commit', text: cleanText(cmd.replace(/^.*?git\s+/, 'git '), 60) });
      }
    }
  }
  return { task, events: events.slice(-3) };
}

module.exports = {
  id: 'claude-code',
  description: 'Reads Claude Code transcripts in ~/.claude/projects',
  parseTranscript,
  // options: { projectsDir, activeSec, projectContains }
  async poll(agent, ctx) {
    const o = agent.options || {};
    const dir = expandHome(o.projectsDir, ctx.home) || path.join(ctx.home || os.homedir(), '.claude', 'projects');
    const needle = o.projectContains ? String(o.projectContains) : '';
    const files = newestFiles(dir, '.jsonl', 2, 30).filter(f => !needle || f.file.includes(needle));
    const newest = files[0];
    if (!newest) { return { state: 'idle' }; }
    const active = (ctx.now - newest.mtimeMs) / 1000 < (Number(o.activeSec) || DEFAULT_ACTIVE_SEC);
    const { task, events } = parseTranscript(readTail(newest.file, 120000));
    return { state: active ? 'working' : 'idle', task: active ? task || 'working' : '', events };
  },
};
