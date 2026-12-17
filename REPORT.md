https://ggaryaman12.github.io/agent-board/

DONE

# Report: Agent Board open-source build

Status: first build was reviewed locally; the repository is now public at https://github.com/ggaryaman12/agent-board (see the Pages section below).
The running board in the original folder was not touched (only read); its port was never used by this work.

## What was done

* New project in this folder, written from scratch (the original is tightly bound to one company's setup, so nothing was copied except the idea and the overall look). No `.key`, no `tasks.json` content, no textures from the old folder.
* **Server** (`server.js`, `lib/`): zero dependencies. Config parsing and validation, state store with caching and a shared in-flight refresh, SSE stream plus `/api/state`, generic status push endpoint, static file whitelist, CSP and other headers.
* **Security**: binds to `127.0.0.1`; `--lan` is an explicit flag; random 192-bit key created at first start in `.board-key` (gitignored, mode 600), checked in constant time, moved into an HttpOnly cookie, and only ever logged as `abcd…wxyz`; `node server.js key` prints it on request; Host allow-list (DNS rebinding), same-origin + content-type + size + rate limit on pushes.
* **Adapters** (one file each, `adapters/`): Claude Code, Kiro CLI, Codex CLI (with 5-hour/weekly limits), generic (JSON file / HTTP push), and `demo`. Interface documented in `docs/ADAPTERS.md`.
* **Front end** (`public/`): isometric canvas office, pixel characters (human, ghost, robot), walking, sitting and typing with scrolling code on screens, roaming when idle, sleeping on sofas (or at the desk when there are more sleepers than sofas) when the limit is used up, folder-carry to the server rack with light beam on commit/push, folder fetch from the shelf on a new task, flying folders on task moves, hover/tap card with 5-hour and weekly limits, day/night (auto), pan/zoom/pinch, phone layout.
* **Scaling**: layout is procedural (`public/layout.js`). Checked visually with 3, 12 and 50 agents, and by unit test for 1, 2, 3, 12, 50 and 200 (no overlaps, everything inside the room, all places reachable through aisles).
* **Performance**: one `requestAnimationFrame` loop; sprites, furniture, text labels and the whole static room are pre-rendered once; fixed object pools for particles, beams and flying folders; insertion sort on a nearly sorted list; off-screen culling; stream closed while the tab is hidden. Measured in headless Chrome at device pixel ratio 2: 60 fps with 3 agents and with 50 agents, worst frame 17 ms, JS heap change over 6 s with a forced GC before and after: 0 KB (3 agents) and 19 KB (50 agents). Not measured: Lighthouse scores and a real phone on Wi-Fi (the page was only checked at a 390 px wide phone viewport).
* **Tests**: `npm test` (Node's built-in runner): 29 tests, all passing. Config parsing, all adapters (with temp-file fixtures), layout at several sizes, security helpers, and the HTTP server (headers, bad Host, path traversal, push validation, SSE).
* **Docs**: README, LICENSE (MIT), CONTRIBUTING, CODE_OF_CONDUCT, SECURITY, `docs/ADAPTERS.md`.

## LAN mode check (done by hand)

With `--lan`: a request from the machine's LAN address without a key got 403; with a wrong key 403; with the right key 302 (cookie set, key stripped from the URL); the cookie then got 200. Default start listened on `127.0.0.1` only; `--lan` on all interfaces. The log did not contain the key.

## Media

The two recordings (`KIRO CODEX.mov`, 36 s; `KIRO CODEX 2.mov`, 9 s) were extracted every 2 s (18 + 4 frames) and every frame was looked at. **Every frame was unusable and all of it was cut:** each one shows the old board's title bar naming the company, task and commit titles with internal work item text in the side panel and floating labels, server-rack labels with product/environment names, the browser address bar with the local port and a browser profile name. Cropping would not have removed the labels baked into the 3D scene, so per the brief I recorded a fresh demo of this OSS build instead (demo adapter, fictional agent names, no real data):

* `docs/media/demo.gif`: 960 px wide, 12 fps, 20 s, 5.4 MB (limit 8 MB)
* `docs/media/demo.mp4`: H.264, 1280x720, 1.4 MB (limit 15 MB)
* `docs/media/office-50-night.png`, `docs/media/office-8-day.png`: screenshots

Recorded with a throw-away headless Chrome script kept outside the repository. The media contain no metadata beyond the encoder tag.

## Secret scan

gitleaks is not installed, so the fallback grep from the brief was used: secret-key prefixes (`gsk_`, `sk-`, `AKIA`), `BEGIN .*KEY`, `/Users/`, `172.`, `192.168`, `10.`, plus the company, client and product keywords from the brief (not repeated here so this file stays clean), case-insensitive, over every file except `.git` (binary files through `strings`). Extra greps for the owner's user name, the machine host name, e-mail-like text, `window id`, `.key`, `password|token|secret`.

Result:

```
text files:   ./lib/state.js:23:    id: String(t.id == null ? `task-${i}` : t.id).slice(0, 40),
              (false positive: "sk-" inside "task-")
binary files: demo.gif 1 match, office-50-night.png 1 match  (random bytes in compressed image data,
              e.g. "DS)@y10."), demo.mp4 0, office-8-day.png 0
extra greps:  only the words "keys", "tokens", "secret" in docs/CONTRIBUTING and `.key`/`.board-key` property names in code
              (the `key` field of sprite objects); no user name, host name, e-mail address or path found
```

The generated `.board-key` from my test runs was deleted before committing (it is gitignored anyway). A second scan of the committed tree is at the end of this file.

## Not done / notes

* `npx agent-board` only works after publishing to npm (the README says so); locally use `node server.js` or `npm run demo`.
* The Claude Code and Kiro CLI adapters report no limits (those tools do not write them locally). Kiro CLI detection is CPU based, so a very short task can be missed.
* Adapter formats of Claude Code and Codex logs are read defensively but were only tested against fixtures I wrote from the old code's knowledge of the Codex format and from the Claude Code transcript shape; run them once against real sessions.
* Not tested: Windows, Safari, a real phone.

## How to run

```sh
cd agent-board-oss
npm test
npm run demo                  # http://127.0.0.1:4321 with 8 simulated agents
node server.js --demo 50      # stress test
cp agents.config.example.json agents.config.json && node server.js
node server.js --lan          # share on Wi-Fi; node server.js key  prints the key
```
(If port 4321 is busy with the live board, add `--port 4400`.)

## Second scan (committed tree, all commits, same pattern)

```
 REPORT.md:36:gitleaks is not installed, so the fallback grep from the brief was used: secret-key prefixes (`gsk_`, `sk-`, `AKIA`)
 REPORT.md:41:text files:   ./lib/state.js:23:    id: String(t.id == null ? `task-${i}` : t.id).slice(0, 40),
 REPORT.md:42:              (false positive: "sk-" inside "task-")
 REPORT.md:44:              e.g. "DS)@y10."), demo.mp4 0, office-8-day.png 0
 lib/state.js:23:    id: String(t.id == null ? `task-${i}` : t.id).slice(0, 40),
 lib/state.js:23:    id: String(t.id == null ? `task-${i}` : t.id).slice(0, 40),
 lib/state.js:23:    id: String(t.id == null ? `task-${i}` : t.id).slice(0, 40),
 lib/state.js:23:    id: String(t.id == null ? `task-${i}` : t.id).slice(0, 40),
 files:       40
co-author lines in commit messages: 0; tracked key/config files: none
```

## GitHub Pages demo (second task)

Live: https://ggaryaman12.github.io/agent-board/ (try `?demo=50&theme=night`)

* `public/demo-core.js` (new, works in Node and the browser) now holds the demo simulation. `adapters/demo.js`, `server.js --demo` and the browser use it, so there is one implementation (a test asserts the adapter function is the same object and that server and browser describe the same agents).
* `public/app.js`: `?demo=N` (1 to 200, optional `&speed=`) forces browser demo mode. Without it the page asks `api/state`; if there is no server there (404, non-JSON, network error) it switches to the demo. A 403 (missing access key) does not fall back, it tells you a key is needed. A server that was reachable once is never replaced by the demo.
* `public/index.html` and `app.js` use relative paths so the site works under `/agent-board/`; a test guards this.
* `.github/workflows/pages.yml`: on push to `main`, runs `npm test`, then deploys `public/` with the official Pages actions. Pages was switched to "GitHub Actions" source through the API. First run: both jobs green.
* Verified in headless Chrome: static hosting under a sub-path, `?demo=50`, the real server (still "live"), and the deployed site; no console errors in any of them. Tests: 36 passing.
* Commits are authored as "Agent Board contributors <noreply@example.invalid>", one-line messages, no co-author lines. Scan of the changed files: only hit is the owner's public GitHub handle in the Pages URL.
* Not mine, left alone: the working tree has an uncommitted deletion of `docs/media/office-8-day.png`, which the README still references. Restore it (`git checkout docs/media/office-8-day.png`) or remove the README column before committing that deletion.
* The workflow prints a notice that Node 20 based actions are being forced to Node 24; harmless for now.
