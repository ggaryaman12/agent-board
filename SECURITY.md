# Security

* The server listens on `127.0.0.1` only unless you pass `--lan`.
* With `--lan`, any request from another device must carry the access key. The key is random (192 bits), created on first start and kept in `.board-key` (mode 600, git-ignored). Opening `http://<this-machine>:4321/?key=<key>` once stores it in an HttpOnly cookie and removes it from the address bar. Show the key with `node server.js key`; the server log only ever shows its first and last four characters.
* The board speaks plain HTTP. On shared or untrusted networks put it behind a VPN or an HTTPS tunnel you control. Do not expose it to the internet.
* Local mode rejects unknown `Host` headers (DNS-rebinding protection). Status pushes require `Content-Type: application/json`, a same-origin `Origin` if one is sent, a body under 8 KB, and are rate limited.
* The browser page is served with a strict Content-Security-Policy and renders all agent text with `textContent`.
* Adapters read local files and the process list. They only report short status text; nothing is sent to any third party.

Found a vulnerability? Please report it privately to the maintainers rather than in a public issue.

## Do not put it behind a reverse proxy on the same machine

Requests from the same machine (loopback) never need the key. A reverse proxy (nginx, Caddy, a tunnel) running on the
same machine makes every outside request look local, so the key would be skipped. Use `--lan` and the key instead, or
run the proxy with its own authentication. Never expose the board to the public internet: it shows what your agents
are working on.
