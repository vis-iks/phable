# Realtime: where the latency goes

Where the latency goes, and what each piece does about it:

| Cost | Fix |
|---|---|
| Wire size / parse time | Physics games send a **10-byte-per-body binary frame** per tick (`public/shared/frames.js`) instead of the whole state as JSON; the rest of the state ("meta") is JSON only when it changes. 4-player bumper: **768 B → 60 B** per tick (180 → 14 KB/s at 60 Hz × 4 phones). Identical frames (everything at rest) are not resent. |
| Server loop jitter | Drift-corrected tick loop instead of `setInterval`; state is serialised once and shared by all devices; bumper steering moved into the 60 Hz substep hook (it was being applied once per tick, i.e. at half strength). |
| Fixed 100 ms interpolation delay | **Adaptive**: `client.interpDelay()` = 2 × snapshot interval + 3 × jitter, so a clean LAN link renders ~35–50 ms behind and a bad link backs off automatically. |
| Clock error | Median offset of the 5 lowest-RTT pongs, re-synced every 2 s. |
| Your own input feels late | **Client-side prediction + reconciliation** for your own object. Inputs carry a `seq`; snapshots echo the highest applied `seq` (acks). The client takes the newest snapshot of your body and replays your unacknowledged inputs with the *same movement law* the server uses (`public/shared/bumper-model.js`, including swept collisions with static pegs), then low-passes the visual error. A test checks it stays within ~1.5 mm of the real server sim with a 133 ms-old snapshot. Hockey draws your paddle at your finger immediately. |
| Cloud round trip | **⚡ LAN mode**: a browser tab (the TV/laptop, or one phone) hosts the authoritative `Room` — the engine and all games are pure ES modules — and phones connect over **WebRTC DataChannels**: reliable-ordered for lobby/meta, **unreliable-unordered for snapshots, pings and finger moves** (no head-of-line blocking). The cloud server only does signalling. If WebRTC cannot connect (guest-wifi client isolation, blocked mDNS), the same link keeps working through the server **relay** and upgrades to direct as soon as the channels open. |
| Out-of-order delivery | Stale unreliable moves are dropped by `seq`; frames carry the version (`idv`) of the body-id list they were built for and are ignored if it does not match (meta and frames travel on different channels). |
| Display path | `canvas {alpha:false, desynchronized:true}`, coalesced pointer events, 60 Hz finger sampling in hockey. |

**Debug HUD:** open with `?debug=1`, or tap the top-left corner 5×. Shows link type (`ws` / `rtc` / `relay` / `local`), RTT + jitter, clock offset, snapshot Hz + jitter, the adaptive delay, KB/s, FPS and `ack/seq`.

LAN mode caveats: the host tab must stay open and in the foreground (browsers throttle background timers); the host device does the physics, so a TV-connected laptop is the best host; STUN is intentionally not used (same-LAN only, no third party sees your IP) — add one to `ICE` in `public/lib/p2p.js` to host across networks.


## Playing over 4G / LTE


Use **cloud mode** (the default). LAN mode (a browser tab hosts the room over WebRTC) does not work on cellular: carrier-grade NAT blocks peer connections.

**Deploy** near the players, behind TLS (phones need `https` for wake lock, vibration and `wss`):

```
fly launch --copy-config && fly deploy      # see docs/DEPLOYMENT.md
# quick test from your laptop:  cloudflared tunnel --url http://localhost:3000
```

Rooms live in memory, so run **one instance** (`auto_stop_machines = false`).

What the engine does for cellular links:

- **One room-wide render delay.** Each phone measures its own jitter; the server picks the slowest surface phone's need and broadcasts it, so every phone renders the same server instant and animations cross seams coherently. The price: the room runs at the pace of its worst connection (40-300 ms of delay).
- **Reconnect and resume.** A dropped socket (tunnel, handover Wi-Fi to LTE) reconnects with a session token and takes back the same seat. The seat is held for 45 s and shows as `away` to the others.
- **Heartbeats** detect half-open connections; frames are binary and deduplicated; static assets are gzipped and cached.
- `tools/netsim.mjs` is a latency/jitter/stall proxy with `wifi`, `lteGood`, `lte` and `lteBad` profiles; `test/lte.test.js` runs two phones through it.

Caveats, stated plainly: all measurements come from the simulator and headless Chromium, **not real LTE devices**. TCP head-of-line blocking can stall a whole stream for a second or more on a bad link. A phone that goes away mid-turn can stall curling for up to 45 s. WebTransport/WebRTC-to-server and TURN are future work.

