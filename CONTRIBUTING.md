# Contributing

Thanks for helping. The project is small on purpose: **no runtime dependencies**, plain Node.js (18+) and plain browser JavaScript.

## Setup

```sh
git clone <your fork>
cd agent-board
npm test            # unit tests (node:test, no install step needed)
npm run demo        # 8 simulated agents on http://127.0.0.1:4321
node server.js --demo 50   # stress the layout
```

## Where things are

| path | what |
| --- | --- |
| `server.js`, `lib/` | CLI, config parsing, state cache, HTTP/SSE, security helpers |
| `adapters/` | one file per agent type (see [docs/ADAPTERS.md](docs/ADAPTERS.md)) |
| `public/layout.js` | procedural office layout (shared with the tests) |
| `public/sim.js` | what agents do (walk, sit, sleep); no drawing |
| `public/app.js`, `sprites.js`, `furniture.js` | canvas rendering, pixel sprites, isometric furniture |
| `test/` | tests |

## Guidelines

* Keep the render loop allocation-free: no `new`, array/object literals, string building or closures inside per-frame code. Build things once and reuse them (see how sprites and text labels are cached).
* Keep adapters cheap and defensive: never throw, never block, bounded reads.
* New adapter or config option: add a test and a line in the docs.
* Never commit keys, tokens, real hostnames, usernames, home paths or screenshots of real work. Demo media must come from the demo adapter.
* Commit messages: one short line, imperative ("Add Gemini adapter").
* Check three sizes before sending a layout or rendering change: `--demo 3`, `--demo 12`, `--demo 50`.

By contributing you agree your work is released under the MIT license.
