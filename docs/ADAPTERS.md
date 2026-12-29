# Writing an adapter

An adapter tells the board what one agent is doing. It is one small file in `adapters/` that exports an object:

```js
module.exports = {
  id: 'my-tool',                       // the name used in agents.config.json ("adapter": "my-tool")
  description: 'What it reads',
  async poll(agent, ctx) {
    return { state: 'working', task: 'Fixing tests' };
  },
};
```

Then add the file name to the list in `adapters/index.js`.

## `poll(agent, ctx)`

`agent` is the entry from `agents.config.json`: `{ id, name, kind, color, adapter, options }`.
`options` is whatever the user wrote under `"options"`.

`ctx`:

| field | meaning |
| --- | --- |
| `now` | current time in ms (use this instead of `Date.now()` so tests can fake time) |
| `home` | home directory override (tests); fall back to `os.homedir()` |
| `exec(cmd, args)` | optional command runner override (tests); fall back to `adapters/util.run` |
| `pushed` | `Map` of statuses sent over HTTP (used by the generic adapter) |

Return (all fields optional except `state`):

```js
{
  state: 'working' | 'idle' | 'resting',   // resting = usage limit used up, the agent sleeps
  task: 'short text shown at the desk',     // max 90 characters
  limits: {                                 // shown on the hover card
    fiveHour: { usedPercent: 42, resetsAt: '2026-01-01T12:00:00Z' },
    week:     { usedPercent: 10, resetsAt: '2026-01-05T00:00:00Z' }
  },
  events: [{ id: 'unique-id', type: 'commit' | 'push' | 'file', text: 'git push' }]
}
```

* `events` trigger the carry-a-folder-to-the-server animation. Give every event a stable `id`; the server shows each id once and ignores events that already existed when it started.
* Never throw on missing data: return `{ state: 'idle' }`. A crash or a poll slower than 6 s is turned into `idle` for you.
* Keep polls cheap. They run every `pollIntervalMs` (default 2 s) and only while someone has the board open. Read the tail of a file, not the whole file; cache what does not change.
* Return plain text only. The server strips control characters and clamps lengths and percentages, but do not pass secrets through `task`.

## Built-in adapters

| adapter | reads | options |
| --- | --- | --- |
| `claude-code` | `~/.claude/projects/**/*.jsonl` (newest transcript) | `projectsDir`, `activeSec` (45), `projectContains` |
| `kiro-cli` | process list (`ps`), CPU of `kiro-cli` processes | `cpuThreshold` (4), `processPattern` |
| `codex-cli` | `~/.codex/sessions/**/*.jsonl`, including 5-hour and weekly limits | `codexHome`, `activeSec` (60) |
| `gemini-cli` | `~/.gemini/tmp/**/chats/*.json` (newest session); rests on a quota/rate-limit error | `geminiHome`, `activeSec` (60) |
| `generic` | a JSON status file and/or HTTP push | `statusFile`, `ttlSec` (120) |
| `demo` | nothing, makes up activity | `seed`, `scale` |

## The generic adapter

Any tool, script or CI job can report status.

HTTP push (from the same machine; from another device the URL needs `?key=<access key>`, see SECURITY.md):

```sh
curl -X POST http://127.0.0.1:4321/api/agents/custom-bot/status \
  -H 'Content-Type: application/json' \
  -d '{"state":"working","task":"Refactor auth module","limits":{"fiveHour":{"usedPercent":35}}}'
```

`custom-bot` is the agent id: the name in lower case with dashes (`"Custom bot"` becomes `custom-bot`).
Add `"event":{"type":"commit","text":"git commit"}` to trigger the folder-carry animation.

Status file: set `"options": { "statusFile": "/path/to/status.json" }` and write the same JSON body to that file whenever the state changes.

A status older than `ttlSec` counts as `idle`, so a crashed tool does not stay "working" forever.

## Testing an adapter

Pass fake `ctx` values and temp directories, as in `test/adapters.test.js`. Run everything with `npm test`.
