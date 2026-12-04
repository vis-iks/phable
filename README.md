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

Games: `race`, `toss`, `bumper` (2×2 sumo), `curling`, `td` (co-op Desktop-Tower-Defense: build the maze with gun/blast/frost towers, 5 enemy types, 8 waves; has a 3D diorama view), `hockey`, `course` (Crazy Course: build the obstacle course together, then race it), `sports` (Sports Day: reflex, tug of war, whack-a-blob), `joust` (start on one of twenty real animals, breed your mount with a neighbour's or a wild one before every round, and joust on the child: it inherits like a real animal, with two copies of every gene, dominant traits that show and recessive ones that hide and come back a generation later (table below); trunks, tails, ears, antlers and wings hang, swing and flap by themselves; a feature is drawn at a size you can name or not at all, one per place on the animal (head top, face, back, rump, shoulder), and the knight is drawn to the size of his mount, tiny on a frog and full size on an elephant, so the animal shows, see `/joust-full.html`; the lance is carried upright and only swings down just before the hit; the lance is held in the knight's hand, with the gauntlet drawn over the shaft; the fitting room is a carousel with one big animal that you swipe (the slide you stop on is your pick), with pixel icons and bars in place of words; the wild partners are the way to the recessive traits: purebred animals with a rare trait in round 2, and from round 3 two bred animals that each show two recessive features (wings, shell, trunk, quills) on a rare coat with both copies, plus a lab escapee that brings jets, wheels, pogo legs or a claw arm into the family; the knight is an armoured rider you shape in an editor and dress from a coin shop: helm, plate and shield change the duel, plume and cape are flair, and a pennant on the lance earns a point extra per win), `battle` (Tiny Battle Simulator: spend a budget on knights, archers, jellies, bombers, wizards and traps, alone or in formations; lock in and the armies fight by themselves on the server physics, the table edge is a cliff; versus or co-op against an AI army, 2 rounds, sides swap).

### Tiny Joust: what is dominant

Every mount has two copies of each gene, one from each parent, and passes one of the two on at random. Starting animals and lab escapees are purebred (both copies the same), so a first cross shows the dominant traits of both parents and hides the rest; hidden traits come back when two carriers meet, in about one child in four. The fitting room shows what the animal on show carries hidden as a row of ghostly icons in dashed frames (a dot for a hidden colour). The duel only reads what shows. The whole table is `DOMINANCE` in `public/shared/joust-genes.js`; `/joust-full.html?set=demo` shows it in pictures.

| Trait | What shows |
|---|---|
| Horns, antlers, nose horn, tusks, big ears, pincer, hop | Dominant: one copy is enough, at the size the ancestor had |
| Jet, wheels, pogo legs, claw arm | Dominant, and only from an animal that has them: a mutation never invents one |
| Wings, shell, trunk, quills | Recessive: both copies needed |
| Coat pattern | plain, then pale belly, spots, patches, band, bare neck; stripes are the most recessive |
| Coat colour | black, brown, grey, purple, green, red, tan, ginger, gold, pink, silver, cream, white: the darker one shows, never a mix |
| Second colour (belly, patches, stripes, shell) | its own gene: dark, rust, red, orange, ochre, pink, lilac, lime, rose, mist, straw, peach, bone, ivory |
| Head | jaw, beak, snout, wide, round, pointed, muzzle, plain, stalk eyes |
| Feet, tail, build | webbed over hoof over crab over pad; long over thick over stub over curl over puff over feather over none; box over cat over bird over deer over low over round |
| Two or four legs | four |
| Legs, neck, bulk, length | Blend between the two copies (legs lean toward the longer), with a little drift |

One child in eight has a mutation: one copy of one gene changes.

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

## Credits

Fonts, shipped in `public/fonts` with their licences beside them (all SIL Open Font License 1.1): DynaPuff (`OFL-DynaPuff.txt`), Fredoka (`OFL-Fredoka.txt`) and Pixelify Sans 700 by the Pixelify Sans Project Authors (`OFL-PixelifySans.txt`; the Latin subset from `@fontsource/pixelify-sans` 5.3.0), which Tiny Joust is set in. The icons of Tiny Joust are drawn in code (`public/games/joust-art/icons.js`).

MIT licensed.
