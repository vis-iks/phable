# Running it at a cafe (or any venue)

The goal: someone behind the counter starts it, shows a QR code, and a table of strangers is playing in under a minute,
even on bad Wi-Fi.

## Pick a setup

| Setup | Latency | Needs internet? | Use when |
|---|---|---|---|
| **A. Venue server + hotspot** | lowest (same Wi-Fi hop) | no | You control the hardware. Most reliable. |
| **B. Venue server on the cafe Wi-Fi** | low | no | The Wi-Fi lets phones talk to each other |
| **C. Cloud server** | depends on 4G/Wi-Fi (see REALTIME.md) | yes | Guests on mixed networks, or nothing to host on |
| **D. LAN mode (one phone/laptop hosts)** | lowest | only to load the page | No spare computer; everyone on the same Wi-Fi |

### A. Venue server + hotspot (recommended)

1. A laptop or Raspberry Pi at the venue runs `npm ci && npm start` (or `docker run -p 3000:3000 partytable`).
2. A phone or small travel router makes a Wi-Fi network (hotspot) and the laptop joins it. Guests join the same network.
3. The terminal prints a **QR code and the address** (`http://192.168.x.x:3000`). Show it on a screen or print it on the table card.
4. Guests scan, tap *Table* or *Screen*, share the 4-letter room code.

The hotspot is private: no client isolation, no crowd, no captive portal, and it keeps working with no internet at all.
Traffic never leaves the room.

### B. Cafe Wi-Fi

Often fails: many cafe networks enable **client isolation** (phones cannot reach other devices on the Wi-Fi), so a phone
cannot open the laptop's address. Test once: open the printed address on a phone. If it does not load, use setup A or C.

### D. LAN mode

Tick *LAN mode* before creating the room. That device runs the game and phones connect to it over WebRTC. Keep its tab open and in the foreground.
If direct links are blocked the game continues through the relay at cloud-mode latency and upgrades to direct when it can.

## Phone settings that matter

- **Screen sleep.** Browsers only keep the screen on over `https` (Wake Lock). On a plain `http://192.168…` address phones may dim
  during a long game. Either raise *Screen timeout* in the phone settings, or serve https on the LAN:
  ```
  mkcert -install && mkcert 192.168.1.20          # the server's LAN address
  TLS_KEY=192.168.1.20-key.pem TLS_CERT=192.168.1.20.pem npm start
  ```
  Guests' phones must trust the mkcert root CA for that to work without a warning, which is impractical for strangers.
  For public venues prefer setup C (real certificate) or raise the screen timeout.
- **Calibration.** Settings → hold a bank card (85.6 mm) against the screen. Needed once per phone for exact size matching across phones.
- **Bezels.** Set the table gap in the lobby to the actual distance between screens (mm).

## Hardware checklist

- Laptop/Pi + a hotspot phone or router. A Pi 4 handles several rooms; the server work per room is tiny (see REALTIME.md).
- Flat table, phones in a row with a card or tape marking the gap.
- Printed QR card with the address (it only changes if the server's IP changes: give the server a DHCP reservation, or use a hostname).
- Charger for the hotspot phone; it works hard.

## Cooperative play

`td` (tower defense, 3+ phones) is the co-op game: everyone builds on the shared table. Curling and hockey are team-friendly
(pairs share a phone). New co-op games are the best contribution: see WRITING-A-GAME.md.

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Phone cannot open the address | Client isolation, or different network | Use a hotspot; check both are on the same Wi-Fi |
| "Room not found" | Typo, or the server restarted | Create a new room |
| Phone shows "reconnecting" | Wi-Fi blip or phone locked | It resumes its seat within 45 s; keep the page open |
| Phones disagree at the seams | Gap or calibration wrong | Re-run calibration; set the table gap |
| Laggy | Many devices on a weak hotspot, or cloud mode on 4G | Check the Connection card in the lobby (`?debug=1` for the HUD) |
| Server says "too many connections" | A big group behind one address | Raise `MAX_CONNS_PER_IP` |

## Be honest about limits

Nothing here has been measured on real phones or real venue Wi-Fi yet; the numbers in REALTIME.md come from a simulator and headless
browsers. Do a rehearsal with the actual phones and network before opening night, and note `/stats` and the HUD numbers.
