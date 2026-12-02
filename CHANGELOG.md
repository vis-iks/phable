# Changelog

## Unreleased
- Tower defense rebuilt: three tower kinds (gun, blast with splash, frost with slow), five enemy kinds (grunt, runner, swarm, tank, boss),
  per-wave compositions, per-phone tower picker (phones mode) and pad picker (screen mode), best score per room.
- Phones may join or leave mid-game: the path is re-laid between waves, towers stay attached to their phone, a departed phone's towers are refunded.
- `tools/td-sim.mjs`: headless bots play whole games; `test/td-balance.test.js` pins the difficulty (idle loses wave 1, a decent mixed defence wins).
- Games may export `drawController(ctx, f)` to draw the controller phone in screen mode; game input may carry a one-letter choice `k`.

## 0.2.0
- Server split into `src/server/*` (config, logger, static files, limits); `createServer()` is testable in-process.
- Hardening: payload/rate/connection/room limits, input sanitising, name and screen-size validation, crash isolation for game code,
  path-traversal-safe static serving, security headers + CSP, graceful shutdown, `/healthz` and `/stats`, optional TLS.
- Lobby shows the connection type and latency.
- ESLint, CI (Node 22 + Docker smoke test), non-root Docker image, MIT license, docs/.

## 0.1.0
- Layout engine, six games (race, toss, bumper, curling, td, hockey), planck physics, binary snapshots, prediction,
  LAN mode over WebRTC with relay fallback, LTE support (room-wide render delay, resume), network simulator.
