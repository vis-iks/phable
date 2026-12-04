# Writing a game

> New games should use the engine layer (`defineGame`, see [ENGINE.md](ENGINE.md)); this page describes the underlying module shape it produces.

A game is two small modules: a **server module** (authoritative state) and a **client module** (drawing + touch).
Add it to `src/games/index.js` and `public/games/`, and it appears in the lobby.

Server (`src/games/mygame.js`) – authoritative state, synced to all devices (≈30 Hz, only on change):

```js
export default {
  id: 'mygame', name: 'My Game', modes: ['screen', 'phones'],
  start(room)            { room.state = {...} },       // room.players, room.world (mm), room.now()
  input(room, player, m) { ... },                      // messages from phones
  tick(room, dt)         { ... },
  onLeave(room, dev)     { ... },
};
```

Client (`public/games/mygame.js`) – draw the **whole world** in mm; the Surface transforms + clips it:

```js
export function draw(ctx, { state, world, now, surface, me }) { ... }  // `now` = synced server ms
export function pointer(e) { /* e: {type:'down'|'up', u,v (0..1 of world), wx,wy (mm), vx,vy (mm/s)} */ return { ... } }
export const hint = 'Shown on controller phones in screen mode';
```


Optional server fields: `layout: {auto:'row'}` (table arrangement applied on start), `minPlayers`, `hz` (tick rate, default 30),
`needs` (text shown in the lobby), `onLayout(room)` (phones were rearranged).

**Layouts.** Tables can be mixed, rotated and free-form: see `docs/LAYOUTS.md`. Anchor phone-fixed UI with `surface.screen()`, and keep physics
objects off dead space with `getArena(room)` (`src/arena.js`).

**Your code runs inside a guard.** If `start`, `input` or `tick` throws, the room stops the game, tells the host, and stays alive;
other rooms are unaffected. Inputs reaching `input()` are already sanitised (`cleanInput` in `src/room.js`): `u`/`v` are finite and in 0..1,
`vx`/`vy` are clamped, unknown fields are dropped. Do not read anything else off the raw message.

## Physics

`src/physics.js` wraps planck.js (Box2D) in **millimetres**, the same unit as the world:

```js
import { Physics } from '../physics.js';
const phys = new Physics();                                   // gravity [0,0] = top-down; pass [0, 980] for side-on
phys.addCircle({ id: 'p1', x, y, r: 10, restitution: 0.85, damping: 2 });
phys.addCircle({ id: 'peg', x, y, r: 8, isStatic: true });
phys.steer('p1', vx, vy);   phys.kick('p1', dvx, dvy);        // finger-chasing / lunges (mm/s)
phys.step(dt);                                                // fixed 60 Hz substeps
room.state.bodies = phys.snapshot();                          // [[id,x,y,angle,vx,vy],...] dynamic bodies only
for (const c of phys.drainContacts()) { /* {a,b,x,y,impulse} -> sparks, sounds, damage */ }
```

Physics runs only on the server. On every device, draw with `sampleBodies(client.history, now - 100)`
(`public/lib/snapshots.js`). All phones render the **same server instant**, so a body crossing a seam appears on
both phones in the same frame regardless of network jitter. Cost: ~100 ms display delay. Effects (sparks) carry a
server timestamp so they also fire together. Games that need no interaction can skip all this and use closed-form motion (`toss`).

`src/games/bumper.js` is the reference: 2×2 sumo, 3 lives, shrinking arena, pegs, lunge on fresh touch.

## Games

| id | Needs | What it shows off |
|---|---|---|
| `race` | any | shared countdown, world-wide banners |
| `toss` | any | closed-form animation across seams |
| `bumper` | any (2×2 is great) | server physics + snapshot interpolation |
| `curling` | row of 2–6 | turn-based physics, curl (per-substep force hook), settle detection, slingshot aiming that all phones see |
| `td` | 3+ phones | Desktop-Tower-Defense: grid, 2x2 towers block cells, enemies take the shortest route (deterministic, computed on both sides); closed-form enemies re-anchored when towers change; build rules against bezel gaps; also has a Three.js diorama |
| `hockey` | row of 2–6 | kinematic paddles (`follow`), 60 Hz, 45 ms interpolation delay, local prediction of your own paddle |

Games can declare `layout: {auto:'row'}` (applied when started), `minPlayers`, `hz` (tick rate) and `needs` (shown in the lobby).

### Library pieces added for these games
* `Physics`: `follow/unfollow` (kinematic bodies driven at a speed cap, momentum transfers), `onStep(fn)` per-60 Hz-substep hook (curl, wind),
  `accel`, `isSettled(eps)`, `speed`, `setSpin`, `kinematic`/`angularDamping`/`fixedRotation` options, and `pushHits()` for timestamped impact events.
* `room.pointInViews(x, y, margin)`: "is this world point on a real screen, not a bezel gap?"
* `public/shared/path.js`: `makePath / pathAt / distToPath` (used by server and clients).
* Client: multi-touch (`e.id` per pointer, `touches` list in `draw()`), per-game `moveInterval`, haptics (only the phone whose screen contains an impact vibrates), `notice` messages.


## Testing a game

Games are plain objects with a `room` argument, so they can be unit-tested without sockets. See `test/games.test.js`
(`rowRoom(n)` builds a fake room of `n` phones with a fake clock). Run `npm run check` (lint + tests) before sending a change.

## Balancing a game

Do not tune by feel alone. `tools/td-sim.mjs` shows the pattern: scripted bots of different skill play whole games on a fake clock
(`node tools/td-sim.mjs` prints the table) and `test/td-balance.test.js` pins the results. Copy this for any game with a difficulty curve.
The bots play near-optimally, so real tables will do worse than the bots; keep that margin in mind.

## Controller phones

In screen mode phones have no view of the world. A client game may export `drawController(ctx, { state, w, h, color, now })` to draw
that phone's own UI (see `public/games/td.js`: tower picker + pad). Without it the phone shows `hint`.

## Juice: effects, shake, sound

Server side, announce a moment with `fx(state, kind, now, { x, y, s, c })` from `src/fx.js` (and call `fxPrune(state, now)` each tick).
Events live ~1.5 s in `state.fx` and carry a server timestamp, so every phone plays them at the same instant.
Client side, `newEvents(state.fx, seen, now)` from `public/lib/juice.js` gives you the fresh ones; turn them into `burst(...)` particles,
draw bodies with `withSquash` and `googlyEyes`, wobble shapes with `inkRect`/`inkCircle`, and add `paper(ctx, w, h)` for grain.
Screen shake and sound are applied by `app.js` from the same events (`fx` kinds: `splat smash boom coin win lose go jump boing place squeak`).
Examples: `src/games/course.js`, `public/games/course.js`, `public/games/bumper.js`.

Honest limit: "first to tap" games (Sports Day reflex) are decided by server arrival time, so network latency matters.


Example of a game with secret inputs, closed-form playback and one timed input: `joust` (the server fixes the approach of every duel when the charge starts and decides the duel at the moment the knights meet, from the hold and release times it has; a phone stamps its touches with the synced clock, `{k:'h', down, t}`, and the server credits a stamp at most 120 ms back; clients only replay the result).
