# Changelog

## Unreleased
- **One palette** (`public/shared/palette.js`): dusty candy colours on a warm plum ink instead of navy. Player colours, creature accents, the lobby, and each game's background now come from it; older hard-coded game colours were remapped onto it. Creature shadows lean plum and highlights lean cream instead of black and white. Backgrounds are 32-texel tiles with new patterns (grass tufts, waves, confetti, grain) and sprinkled grain on all of them.
- **Base graphics pass.** Characters are now creatures (`public/lib/creature.js`), a port of the Darwin Was Wrong creature drawer: a lumpy spine body, two-tone with stripes/dots/belly, googly eyes, six moods, two-bone legs with a walk cycle, optional tail, arms, horns, spikes and antenna, a ground shadow, all snapped to hard pixels with an ink outline. Each player's creature is seeded from their name, so nothing is sent. `kit.blob()` uses it, so every game got it at once; creatures walk when they move and face where they go. `/creatures.html` is a contact sheet.
- **Fonts**: DynaPuff (in-game text, titles, buttons) and Fredoka (lobby text), both OFL, shipped in `public/fonts`. In-game text is proportional now, and dark text gets its own cream-edged glyph set instead of turning into a blob.
- **Lobby restyle**: loud flat colours, ink outlines, hard drop shadows, slightly crooked cards.
- **Fixed on phones**: the lobby was wider than the screen (527 px on a 390 px phone), which makes mobile browsers zoom the page out and report the wrong size. Screen size in mm is now estimated per device (iPhones by model family, Android 6.0 px/mm) instead of one 5.6 guess; the calibration slider still overrides it. Safe-area insets are respected.
- **Tiny Battle Simulator** (`src/games/battle.js`, `public/shared/battle-model.js`, `public/games/battle*.js`): 2-8 players, two rounds. A vote picks versus (teams alternate, budgets are balanced for uneven teams, sides swap in round two) or co-op against a seeded AI army. Each player spends a budget (knight, archer, jelly, bomber, wizard, spikes, mine) on their side of the table, singly or as line/wedge/ring formations, with undo, then locks in. The battle is the server's physics: units steer to the nearest enemy, melee and ranged attacks, fireballs and explosions fling people about, and anyone knocked off the table falls to their doom. Kills (including ring-outs shortly after a hit) score. Placements are visible to everybody while planning. Verified only in headless Chromium; the balance test (mirrored armies, 14 seeds) is coarse and the units have not been tuned by actual play.
- **Tiny Joust** (`src/games/joust.js`, `public/shared/joust-model.js`, `public/games/joust*.js`): 2-8 players, four rounds, pairs in stacked lanes. Each player secretly sets mount (goose, pig, llama, snail, frog), stance, lance angle and speed, then everyone charges at once. The whole duel is resolved on the server from the two kits (height of the lance tip vs the target, closing speed, mass, stance) and sent as a closed-form description; phones play it back from the server clock, so nothing is streamed. Odd player out gets a bye. `tools/joust-sim.mjs` is the balance survey (random kits: every mount/stance ends within 28-52% of points). Verified only in headless Chromium with software WebGL.
- **Tower defense is now Desktop-Tower-Defense style.** The table is a grid (`public/shared/td-grid.js`); towers are 2x2 blocks; enemies walk the shortest 8-way route from the left edge to the castle on the right *around your towers*, so you build the maze. You can never wall them in completely (the placement is refused), you cannot build on an enemy, and a Sell pick refunds 70%. Routes are deterministic, so phones compute them from the towers and nothing per frame is sent; when the towers change, every enemy is re-anchored where it stands. Balance bots (`tools/td-sim.mjs`) now include a maze-aware player.
- **Three.js started** (`three` 0.170.0, pinned; `public/lib/stage3d.js`): a game may export `stage3d`. Each phone's slice is a straight-down orthographic camera framed and rotated exactly like Surface and the Phaser stage (so seams line up), low-res and unsmoothed, with a 2D HUD on top. A single screen that shows the whole table leans the camera back into a miniature-diorama view. First user: the tower-defense diorama (faces on towers, jelly springs, tentacle castle guards). A "3D"/"2D" button (and `?view=3d`) switches; the Phaser and Canvas renderers remain the fallbacks.
- Hard-pixel pass (`public/lib/pixelart.js`): draw with soft canvas calls, snap to solid pixels, wrap in a 1px ink outline. Procedural tentacles (`public/shared/tentacle.js`, FABRIK + travelling wave; `public/lib/tentacle-view.js` for Phaser: tapered, two-tone, shadow, tracking eyes). In Sports Day tug of war every blob reaches for the rope knot. `docs/ART.md` writes the art brief down as rules.
- Fixed: the tug-of-war scene was built before the server assigned teams, so no blobs showed up in that round.
- Every game now has a Phaser stage in the same Sokpop style (`*.stage.js`): race, toss, hockey, curling, bumper, Crazy Course, tower defense, Sports Day. They share `public/lib/kit.js` (blob, jelly spring, hats, glyph-atlas text `word()`, shouts, bursts, pill, title cards) and `public/lib/pixel.js` textures. Canvas `draw()` stays as fallback; pointer logic and prediction are unchanged. Verified only in headless Chromium with software WebGL.
- Phaser 4.2.1 renderer (`public/lib/stage.js`, `docs/PHASER.md`): a game exports `stage` and Phaser draws each phone's slice (camera = Surface transform at every
  rotation, upright UI camera, shared shake), lazy-loaded, with the Canvas `draw()` as fallback. Sports Day has a Sokpop-style look (pixel blobs with moods and silly hats, jelly squash, shouted words, bouncing letters, a loud colour world per minigame, tween title cards, podium finale).
- Server compresses vendor files once and keeps them in memory; `tools/stage-check.mjs` verifies the camera maths in a browser.
- Engine layer (`src/engine/`, `docs/ENGINE.md`): `defineGame()` with a phase state machine (timers, `until`, enter/leave), roster and scores, seeded RNG,
  effects, leave/layout policy. Sports Day and Crazy Course are built on it; the other games use the plain module shape (both work).
- Juice kit (`public/lib/juice.js`, `public/lib/sfx.js`, `src/fx.js`): squash & stretch, googly eyes, wobbly ink shapes, paper grain, particles, synthesised sound,
  and a server-timed effects channel (`state.fx`) so every phone plays the same splat/boom/coin at the same instant and the screen shake is shared.
- New game **Crazy Course** (`course`): chicken-horse on the table. Pick a piece, place it secretly on your phone, reveal, everybody runs the course.
  Platformer physics (`Physics.grounded`), blocks/planks/spikes/springs/belts/saws, trap points, and "everyone finished = too easy = nobody scores".
- New game **Sports Day** (`sports`): reflex, tug of war and whack-a-blob over six rounds with a champion. Taps only, any layout.
- Bumper and hockey use the juice kit.
- Layouts: free placement (drag phones on a to-scale map, snapping), per-phone rotation (0/90/180/270), start/center/end alignment, mixed portrait/landscape.
- Dead-space-aware arenas (`src/arena.js`): hockey walls, bumper void, curling lane, so nothing is ever lost where no screen shows it.
- `surface.screen()` for upright phone-fixed UI; pointer events carry `lx, ly`; swipe velocities are rotated into world axes.
- `test/lte.test.js` made robust (it asserted things that are random under a simulated network).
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
