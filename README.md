# PartyTable

Party-game engine where **phones on a table become one shared screen**, or where phones are controllers for a big screen.

- **Phones-only:** lay phones in a row (`n×1`), a 2×2, any grid, or drag them into any shape (**free layout**), mixed portrait/landscape, each turned in 90° steps. They form one continuous canvas: pucks, horses and enemies cross from one phone to the next.
- **Screen mode:** a TV/laptop shows the game; phones join by QR and are controllers (Jackbox style).
- **Three ways to connect:** a cloud server (4G/5G/Wi-Fi), a **venue server** on your own Wi-Fi/hotspot (no internet needed), or **LAN mode** where one browser tab hosts the game over WebRTC.
- **Renderers:** Canvas 2D, or **Phaser 4** (WebGL, sprites, tweens, 16-bit cutscenes) per game, with automatic fallback.
- **Realtime physics** (Box2D in mm), binary snapshots, client prediction, per-room render delay, reconnect/resume.

```
npm install
npm start          # prints the address + a QR code for phones on your network
npm run check      # lint + tests
```

Games: `race`, `toss`, `bumper` (2×2 sumo), `curling`, `td` (co-op Desktop-Tower-Defense: build the maze with gun/blast/frost towers, 5 enemy types, 8 waves; has a 3D diorama view), `hockey`, `course` (Crazy Course: build the obstacle course together, then race it), `sports` (Sports Day: reflex, tug of war, whack-a-blob), `joust` (start on one of twenty real animals, breed your mount with a neighbour's or a wild one before every round, and joust on the child: legs, neck, horns, hop and shell are inherited; trunks, tails, ears, antlers and wings hang, swing and flap by themselves; a feature is drawn at a size you can name or not at all, one per place on the animal (head top, face, back, rump, shoulder), an animal always keeps its three strongest features, and the knight is drawn to the size of his mount, tiny on a frog and full size on an elephant, so the animal shows, see `/joust-full.html`; the lance is carried upright and only swings down just before the hit; the fitting room shows the animal alone; from round 3 a lab escapee turns up among the wild partners and brings jets, wheels, pogo legs or a claw arm into the family; the knight is an armoured rider you shape in an editor and dress from a coin shop: helm, plate and shield change the duel, plume and cape are flair, and a pennant on the lance earns a point extra per win), `battle` (Tiny Battle Simulator: spend a budget on knights, archers, jellies, bombers, wizards and traps, alone or in formations; lock in and the armies fight by themselves on the server physics, the table edge is a cliff; versus or co-op against an AI army, 2 rounds, sides swap).

## Docs

| | |
|---|---|
| [docs/VENUE.md](docs/VENUE.md) | **Running it at a cafe**: setups, hotspot, Wi-Fi pitfalls, troubleshooting |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Config, Docker, Fly.io, health checks |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | How the pieces fit, trust boundaries, failure model |
| [docs/PHASER.md](docs/PHASER.md) | **Phaser 4 renderer**: how a phone's slice becomes a camera, writing a stage game, costs and limits |
| [docs/ENGINE.md](docs/ENGINE.md) | **The engine layer**: `defineGame`, phases, scores, layering |
| [docs/WRITING-A-GAME.md](docs/WRITING-A-GAME.md) | Server + client game API, physics helper |
| [docs/ILLUSION.md](docs/ILLUSION.md) | How separate phones act as one screen |
| [docs/LAYOUTS.md](docs/LAYOUTS.md) | Grids, mixed portrait/landscape, rotation, free placement, dead space |
| [docs/REALTIME.md](docs/REALTIME.md) | Where latency goes, 4G/LTE behaviour |
| [docs/PROTOCOL.md](docs/PROTOCOL.md) | Wire messages and binary frames |
| [CONTRIBUTING.md](CONTRIBUTING.md) · [SECURITY.md](SECURITY.md) · [CHANGELOG.md](CHANGELOG.md) | |

## Status

Tested: 136 automated tests (layout, physics, game rules, wire format, prediction accuracy, hostile-client robustness, simulated-LTE
integration), configured to run in CI on Node 22. Browser behaviour has been checked in headless Chromium (cloud, LAN/WebRTC, relay).

**Not yet verified:** real phones (iOS Safari especially), real venue Wi-Fi, real LTE. All latency numbers are from a simulator or from one
machine. Rehearse on your actual devices before relying on it. See [docs/VENUE.md](docs/VENUE.md).

## Ideas not built

Tilt-as-gravity, auto-detected phone arrangement, rotation-aware layouts, persistence, horizontal scaling (rooms are in memory: one instance),
WebTransport / TURN, more co-op games, a Colyseus/Phaser adapter (`Room.handle` and `layout.js` are the seams).

MIT licensed.
