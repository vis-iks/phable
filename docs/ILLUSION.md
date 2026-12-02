# How the "one screen" illusion works

| Problem | Solution | Where |
|---|---|---|
| Phones differ in size | Everything lives in a **world measured in mm**. Each phone gets a `view` rect (`computeLayout`), sized from its CSS px ÷ `pxPerMm` | `src/layout.js` |
| Phones have bezels | A configurable **gap** (mm) is left in the world; things travel "behind" the bezel at the right speed | `room.gap` |
| px ≠ mm differs per phone | **Calibration**: hold a bank card (85.6 mm) to the screen, slide until it matches; saved per device | `app.js` |
| Clocks differ | **NTP-lite sync** (min-RTT sample of ping/pong); `client.now()` returns server time | `public/lib/client.js` |
| Animations must stay in sync | Games send *(origin, velocity, t0)* or *startAt* and every device simulates locally from the shared clock; no per-frame traffic | `games/toss.js`, `race.js` |
| Who sits where? | Phones take slots in join order; tap a slot to move. Row / Column / 2×2 / 3×2 presets | lobby UI |

A big screen is just a surface of one device, so **the same `draw()` code serves both modes**.

