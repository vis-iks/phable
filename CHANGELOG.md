# Changelog

## 0.2.0
- Server split into `src/server/*` (config, logger, static files, limits); `createServer()` is testable in-process.
- Hardening: payload/rate/connection/room limits, input sanitising, name and screen-size validation, crash isolation for game code,
  path-traversal-safe static serving, security headers + CSP, graceful shutdown, `/healthz` and `/stats`, optional TLS.
- Lobby shows the connection type and latency.
- ESLint, CI (Node 22 + Docker smoke test), non-root Docker image, MIT license, docs/.

## 0.1.0
- Layout engine, six games (race, toss, bumper, curling, td, hockey), planck physics, binary snapshots, prediction,
  LAN mode over WebRTC with relay fallback, LTE support (room-wide render delay, resume), network simulator.
