<h1 align="center">Agent Board</h1>
<p align="center"><b>An animated isometric office for your AI coding agents.</b><br>
They walk to their desks when they work, wander when they are free, and fall asleep on the sofa when their usage limit runs out.</p>

<p align="center">
<a href="https://github.com/ggaryaman12/agent-board/stargazers"><img src="https://img.shields.io/github/stars/ggaryaman12/agent-board?style=flat&color=yellow" alt="Stars"></a>
<a href="https://www.npmjs.com/package/ai-agent-office"><img src="https://img.shields.io/npm/v/ai-agent-office?color=cb3837" alt="npm"></a>
<a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT"></a>
<img src="https://img.shields.io/badge/dependencies-0-brightgreen" alt="Zero dependencies">
<img src="https://img.shields.io/badge/works%20with-Claude%20Code%20%7C%20Codex%20%7C%20Kiro-8a63d2" alt="Works with Claude Code, Codex, Kiro">
<a href="https://github.com/ggaryaman12/agent-board/issues?q=is%3Aopen+label%3A%22good+first+issue%22"><img src="https://img.shields.io/github/issues/ggaryaman12/agent-board/good%20first%20issue?color=7057ff&label=good%20first%20issues" alt="Good first issues"></a>
</p>

<p align="center"><img src="docs/media/demo.gif" alt="Agents working, walking and pushing code in an isometric office" width="860"></p>

<p align="center">Zero dependencies · one canvas · runs on a phone · 2 or 50 agents · MIT</p>


<p align="center"><b>If your agents made you smile, give the repo a ⭐ so other people running agent teams can find it.</b></p>

## In real use

The author's own setup: Claude Code, Kiro and two Codex accounts shipping one product together. Desk task labels are blurred because they named private work.

<p align="center"><img src="docs/media/real-setup.gif" alt="A real team of four AI coding agents in the office: walking, coding, asking each other for briefs" width="860"></p>

Full clip: [docs/media/real-setup.mp4](docs/media/real-setup.mp4)

## Features

* **A living office.** Agents sit at desks with scrolling code on their screens while they work, carry a folder to the server rack when they commit or push (with a light beam), fetch a new task from the shelf, roam and chat when idle, and sleep (zzz) when they hit a usage limit.
* **Hover card.** Hover (or tap) an agent to see what it is doing and how much of its **5-hour** and **weekly** limit is left, with reset times.
* **Scales.** The office is laid out procedurally from `agents.config.json`: 2 agents get a cosy room, 50 get a full floor with more desks, sofas and server racks. Tested at 3, 12 and 50 agents.
* **Pluggable adapters.** Claude Code, Kiro CLI, Codex CLI, plus a generic JSON-file / HTTP-push adapter so *anything* can report status. One small file per adapter: [docs/ADAPTERS.md](docs/ADAPTERS.md).
* **Fast.** One `requestAnimationFrame` loop, pauses when the tab is hidden, pre-rendered sprites and static layers, no allocation in the frame loop (heap stays flat), culling of off-screen items. The server only polls while someone is watching, caches results, and pushes changes over SSE (with polling fallback and exponential backoff).
* **Pretty.** Pixel-art characters (human, ghost, robot), eased movement, typing particles, day/night mode (auto by local time), pan / zoom / pinch.
* **Private by default.** Local only; LAN sharing is opt-in and protected by a random key.

| 50 agents, night mode | 8 agents, day |
| --- | --- |
| <img src="docs/media/office-50-night.png" width="420"> | <img src="docs/media/office-8-day.png" width="420"> |

## Quick start

**No install:** open the [live demo](https://ggaryaman12.github.io/agent-board/) (simulated agents running entirely in your browser). Add `?demo=50` for 50 agents, `&speed=2` for twice the activity, `&theme=night` for night mode.

Needs Node.js 18 or newer. No dependencies.

```sh
npx ai-agent-office --demo 12      # 12 simulated agents: http://127.0.0.1:4321
```

Or from source:

```sh
git clone https://github.com/ggaryaman12/agent-board && cd agent-board
npm run demo                 # 8 simulated agents, no setup: http://127.0.0.1:4321
```

With your own agents:

```sh
cp agents.config.example.json agents.config.json   # edit names / colours / adapters
npx ai-agent-office                                 # reads ./agents.config.json, then open http://127.0.0.1:4321
```

Options:

| flag | meaning |
| --- | --- |
| `--config <file>` | agents file (default `./agents.config.json`, else the bundled example) |
| `--tasks <file>` | tasks file (default `./tasks.json`) |
| `--port <n>` | port (default 4321) |
| `--lan` | also listen on your network (see Security) |
| `--demo <n>` | show `n` simulated agents, ignoring the config |
| `node server.js key` | print the access key |

The page also runs without any server (GitHub Pages, any static host): if `/api/state` is not reachable it switches to a browser-only demo, and `?demo=N` forces it. It uses the same simulation code as the `demo` adapter (`public/demo-core.js`). A GitHub Actions workflow publishes `public/` to Pages on every push to `main`.

## Configuration

`agents.config.json`:

```json
{
  "board": { "title": "Agent Office", "pollIntervalMs": 2000 },
  "agents": [
    { "name": "Claude", "kind": "human", "color": "#d97757", "adapter": "claude-code" },
    { "name": "Kiro",   "kind": "ghost", "color": "#7c6cf2", "adapter": "kiro-cli" },
    { "name": "Codex",  "kind": "robot", "color": "#14b8a6", "adapter": "codex-cli",
      "options": { "codexHome": "~/.codex-second-account" } },
    { "name": "Custom bot", "kind": "robot", "color": "#f59e0b", "adapter": "generic" }
  ]
}
```

| field | values |
| --- | --- |
| `name` | 1 to 32 characters (also gives the agent id: `"Custom bot"` → `custom-bot`) |
| `kind` | `human`, `ghost` or `robot` (the look of the character) |
| `color` | `#rrggbb`: shirt, desk panel and effects |
| `adapter` | `claude-code`, `kiro-cli`, `codex-cli`, `gemini-cli`, `generic`, `demo` |
| `options` | adapter specific, see below |
| `board.pollIntervalMs` | 500 to 60000, default 2000 |

`tasks.json` is an optional task board (To do / Doing / Review / Done). Folders on the shelf, the counts, and a flying folder when a task moves all come from it. A `doing` task is not required to show what an agent is working on; adapters report that themselves.

```json
{ "tasks": [ { "id": "t1", "title": "Refactor auth module", "agent": "Claude", "status": "doing" } ] }
```

## Adapters

| adapter | how it knows | limits on the hover card |
| --- | --- | --- |
| `claude-code` | newest transcript in `~/.claude/projects` was written to in the last 45 s; shows the last tool call; spots `git commit` / `git push` | not available locally |
| `kiro-cli` | a `kiro-cli` process is using CPU | not available locally |
| `codex-cli` | newest session log in `~/.codex/sessions`; reads 5-hour and weekly usage; sleeps at 100% | yes |
| `gemini-cli` | newest session file in `~/.gemini/tmp`; sleeps on a quota error | not available locally |
| `generic` | `POST /api/agents/<id>/status` or a JSON status file | whatever you send |
| `demo` | made up | made up |

Report status from any script:

```sh
curl -X POST http://127.0.0.1:4321/api/agents/custom-bot/status \
  -H 'Content-Type: application/json' \
  -d '{"state":"working","task":"Refactor auth module"}'
```

Writing your own adapter takes one file: see **[docs/ADAPTERS.md](docs/ADAPTERS.md)**.

## Security notes

* Binds to `127.0.0.1` by default. `--lan` listens on all interfaces; other devices then need a random 192-bit key, generated at first start and stored in `.board-key` (git-ignored, mode 600). Open `http://<your-machine>:4321/?key=<key>` once on your phone (`node server.js key` shows it). The server log never prints more than the first and last 4 characters.
* Plain HTTP: use a VPN or an HTTPS tunnel on untrusted networks. Never expose it to the internet.
* Strict CSP, `Host` allow-list (DNS-rebinding protection), same-origin and size/rate limits on pushes.
* Adapters read local files and the process list and only report short status text. Nothing leaves your machine.

More in [SECURITY.md](SECURITY.md).

## Roadmap

* More adapters (Gemini CLI, Aider, Cursor, OpenCode, GitHub Actions runs)
* Click an agent to open its terminal / session
* Rooms and teams (group agents by project), custom floor plans
* Sound effects and more animations (meetings, whiteboard, pizza on release day)
* Tilemap editor and community skins for characters
* Optional HTTPS and per-device keys

## Development

```sh
npm test      # unit tests for config, adapters, layout, security and the HTTP server
```

See [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md). Licensed under the [MIT License](LICENSE).
