# Architecture

```
                    ┌────────────────────────── server.js (thin entry: banner, signals) ───────────────────────────┐
 phone / TV browser │  src/server/index.js  createServer()                                                         │
 ┌──────────────┐   │   http: static files (src/server/static.js), /healthz, /stats                                │
 │ public/app.js│◄─►│   ws /ws: rate limit, size limit, per-IP cap, heartbeat                                       │
 │ PartyClient  │   │        │ cloud rooms                          │ LAN rooms (browser is host)                   │
 │ Surface      │   │        ▼                                      ▼                                              │
 │ games/*.js   │   │   src/room.js  Room  ◄── src/games/*.js   signalling + relay only (no game logic)            │
 └──────────────┘   │        │             └─ src/physics.js (planck, mm)                                          │
        ▲           └────────┼─────────────────────────────────────────────────────────────────────────────────────┘
        │  WebRTC (LAN)      └─ the SAME Room runs inside a browser tab in LAN mode (public/lib/host.js)
        └──────────── direct to the host tab, unreliable + reliable channels
```

## The one idea that shapes everything

`src/room.js` and `src/games/*` are **pure ES modules with no Node-only APIs**. The authoritative `Room` can therefore run

- in the Node server (cloud mode, venue server), or
- in a browser tab (LAN mode, `public/lib/host.js`), with the phones connected over WebRTC.

Games never know which. Transports are interchangeable (`WsTransport`, `P2PClientTransport`, loopback for the host's own client).

## Layers

| Layer | Files | Responsibility |
|---|---|---|
| Geometry | `src/layout.js`, `src/arena.js`, `public/shared/xform.js`, `public/lib/surface.js` | World in mm, a `view` per phone (grid or free, rotated), bezel gaps, dead space, px↔mm calibration |
| Room | `src/room.js` | Devices, slots, lobby, game lifecycle, state sync (JSON meta + binary frames), room-wide render delay, resume/grace |
| Games | `src/games/*`, `public/games/*` | Rules (server) and drawing/touch (client) |
| Physics | `src/physics.js`, `public/shared/bumper-model.js` | Server Box2D in mm; client prediction mirrors the server law |
| Wire | `public/shared/frames.js`, `docs/PROTOCOL.md` | 10 B/body binary snapshots, JSON for everything else |
| Client | `public/lib/client.js`, `snapshots.js`, `p2p.js` | Clock sync, jitter buffer, prediction replay, reconnect, WebRTC |
| Server shell | `src/server/*` | Config, logging, static files, limits, signalling relay, health |

## Trust boundaries

Everything a client sends is untrusted. Defences, in the order a message meets them:

1. `maxPayload` (16 KiB) and a per-socket token bucket (`src/server/index.js`).
2. Type checks on `hello`; room code, name and screen size are normalised (`toMm`, `cleanName` in `src/room.js`).
3. Game `input` goes through `cleanInput` (finite, clamped, whitelisted fields).
4. Owner-only commands (`startGame`, `endGame`) are checked against `room.owner`.
5. Game code runs inside `Room.guard`, so an exception stops one game, not the process.

## Failure model

| Event | What happens |
|---|---|
| Phone loses connection | Seat kept 45 s (`GRACE_MS`), shown as "reconnecting"; the phone resumes with its session token |
| Host tab closes (LAN mode) | The LAN room ends; peers are told "Host left" |
| Game throws | Game stopped, host notified, room alive (`Room.guard`) |
| Server gets SIGTERM | Clients are told, sockets closed, process exits (5 s deadline) |
| Uncaught exception | Logged as `fatal`, process exits; a supervisor (Docker/Fly/systemd) restarts it. Rooms are in memory and are lost |

Rooms live in memory: **run one instance per deployment**. Scaling out needs sticky routing by room code and is not built.
