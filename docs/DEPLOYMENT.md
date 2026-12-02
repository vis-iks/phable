# Deployment

## Requirements

Node 22+ (the browser-style `WebSocket` global is used by the integration tests; CI runs 22). No database. `npm ci --omit=dev && node server.js`.

## Configuration (environment variables)

| Variable | Default | Meaning |
|---|---|---|
| `PORT` / `HOST` | 3000 / 0.0.0.0 | Listen address |
| `TLS_KEY` / `TLS_CERT` | – | Paths to a PEM key/cert: serve https+wss directly (LAN with mkcert, see VENUE.md) |
| `TRUST_PROXY` | off (`1` in the Docker image) | Read client IP from `X-Forwarded-For` (set when behind Fly, nginx, Cloudflare) |
| `MAX_ROOMS` | 200 | Cloud + LAN rooms combined |
| `MAX_CONNS_PER_IP` | 30 | Raise for a venue where everyone shares one NAT address |
| `MSG_PER_SEC` / `MSG_BURST` | 120 / 240 | Per-socket token bucket |
| `MAX_PAYLOAD` | 16384 | Bytes per websocket message |
| `HEARTBEAT_MS` | 10000 | Ping interval; a socket that misses one pong is dropped into its resume grace |
| `ALLOWED_ORIGINS` | any | Comma-separated origins allowed to open a websocket |
| `LOG_LEVEL` | info | `debug`/`info`/`warn`/`error`/`silent`; logs are one JSON object per line on stdout |

## Docker

```
docker build -t partytable .
docker run -p 3000:3000 --restart unless-stopped partytable
```

The image runs as the unprivileged `node` user and has a `HEALTHCHECK` on `/healthz`.
(The Dockerfile was written but could not be built in the authoring environment; CI builds and smoke-tests it.)

## Fly.io

```
fly launch --copy-config    # uses fly.toml: one machine, never auto-stopped, https forced, /healthz check
fly deploy
```

Pick `primary_region` closest to the players. **One instance only** (rooms are in memory).

## Quick public test from a laptop

`cloudflared tunnel --url http://localhost:3000` (or ngrok) gives phones an https URL immediately.

## Operating it

- Liveness: `GET /healthz`. Counters: `GET /stats` (`gameErrors` and `rateLimited` going up deserve a look at the logs).
- Restart: SIGTERM tells clients "Server restarting" and exits cleanly; games in progress are lost.
- Upgrade: no data to migrate. Deploy during quiet hours.
