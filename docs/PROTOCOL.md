# Wire protocol

WebSocket at `/ws`. Text frames are JSON objects with a string `type`. Binary frames are physics snapshots.
(Over WebRTC the same messages travel on two DataChannels: reliable `r` and unreliable `u`.)

## Client → server

| type | fields | notes |
|---|---|---|
| `hello` | `create:'phones'\|'screen'` or `room:'ABCD'`, `name`, `screen:{w,h,pxPerMm}`; or `resume:{room,id,token}`; `host:'p2p'` with `create` starts a LAN room | first message on a socket |
| `input` | `u`,`v` (0..1 of the world), `vx`,`vy`, `down`,`up`,`tap`,`ph`, `k`, `seq`, `ur`, `t` | sanitised by `cleanInput`; `seq` is acked in snapshot frames; `t` is the phone's synced clock (ms) when it happened, which a game may credit within a bound it chooses (Tiny Joust: 120 ms) |
| `ping` | `t0`, `need` | clock sync; `need` = the render delay this phone wants (ms) |
| `startGame` / `endGame` | `id` | owner only |
| `layout` | `auto:'row'\|'col'`, or `cols`,`rows`, or `free:true` | grid shape / switch to free placement |
| `rotate` | `rot:0\|90\|180\|270` (omit: +90°), `id?` | a phone turns itself; the owner may turn anyone |
| `place` | `x`,`y` (mm), `id?` | free layout: top-left of a phone's footprint |
| `align` | `'start'\|'center'\|'end'` | grid cross-axis alignment |
| `gap` / `swap` / `screen` / `name` | see `Room.handle` | lobby and calibration |
| `bye` | | leave now, no grace period |

## Server → client

| type | fields |
|---|---|
| `welcome` | `id`, `code`, `mode`, `role`, `color`, `token`, `resumed?` |
| `lobby` | players (with `away`, `rot`), slots, layout, `world`, all `views`, games list, owner |
| `layout` | `world`, this device's `view` (`x,y,w,h` footprint, `dw,dh` screen size, `rot`), `slot` |
| `state` | `game`, `state` (meta), `ids`, `idv`, `t` (server ms) |
| `sync` | `rd` = the room-wide render delay in ms, `who` = the phone that sets it |
| `pong` | `t0`, `ts` |
| `notice` / `error` | `message` |

## Binary frame

`u8 kind, f64 t, u16 idv, u16 n`, then `n` bodies of 10 bytes, then acks. `idv` is the version of the body-id list sent in the
last `state` message; a frame whose `idv` does not match is dropped (meta and frames can arrive in any order over WebRTC).
See `public/shared/frames.js` for the exact layout.

## HTTP

`GET /healthz` → `{"ok":true}` · `GET /stats` → counters (rooms, devices, messages, rate-limited, game errors). Neither exposes room codes.
