# The engine

PartyTable is layered so a game only contains **rules**, never plumbing.

```
games         src/games/*.js          rules: what happens, in which phase, for how many points
engine        src/engine/*            defineGame(), phases, roster/scores, rng, fx, re-exports of the toolkit
toolkit       physics.js arena.js layout.js fx.js     physics in mm, dead-space-aware arenas, table geometry, effects
room          src/room.js             devices, layout, input sanitising, snapshots, crash isolation
transport     src/server/* + WebRTC   WebSocket server, LAN host in a browser tab
client        public/app.js lib/*     Surface (Canvas 2D) or Stage (Phaser 4) per game, interpolation, prediction, juice, sound
```

Rule of thumb: a game imports from `../engine/index.js` only. If a game needs something the engine does not offer, add it to the engine
(or the toolkit) so the next game gets it too.

## `defineGame(spec)`

```js
import { defineGame, Physics, getArena } from '../engine/index.js';

export default defineGame({
  id: 'mygame', name: 'My Game', blurb: '…', needs: '2+ phones',
  minPlayers: 2, hz: 30,
  first: 'intro',                 // phase a (re)start begins in
  onLayout: 'ignore',             // 'ignore' (default) | 'restart' (rebuild the world, keep points) | (g) => {…}
  setup(g) { … },                 // once per (re)start, roster already exists
  phases: {
    intro:  { ms: 2000, next: 'play', enter(g) {…} },
    play:   { tick(g, dt) {…}, until: (g) => g.state.done, next: 'result', leave(g) {…} },
    result: { ms: 4000, next: (g) => (g.data.round >= 5 ? 'end' : 'intro') },
    end:    { ms: 8000, next: 'RESTART' },
  },
  input(g, player, m) { … },      // already sanitised by Room (see PROTOCOL.md)
  onLeave(g, dev) { … },          // roster shrink and "stop below minPlayers" are done for you
});
```

**Phases.** A phase ends when its timer runs out (`ms`, sets `state.endsAt`) or when `until(g)` is true, then goes to `next`
(a name, a function returning a name, `'RESTART'`, or nothing to stay). `enter`/`leave` hooks run on every transition.
`g.goto(name)` jumps at once. Mistakes (unknown phase names, an `enter` loop that never waits) throw when the game is defined or started.

**The context `g`** (given to every hook):

| | |
|---|---|
| `g.state` | what every device receives (synced automatically) |
| `g.data` | server-only memory: nothing here is sent to phones |
| `g.keep` | server-only memory that outlives restarts and stopping the game: it lasts as long as the room |
| `g.players`, `g.world` | the roster and the table in mm |
| `g.now()` | synced time in ms |
| `g.rand()` | seeded random; also `.int(n) .range(a,b) .pick(list) .chance(p)` |
| `g.score(id, n)` | add points; they survive rounds and appear in `state.players[].score` |
| `g.roster(extra)` | rebuild `state.players` for a new round, with per-round fields from `extra(player)` |
| `g.fx(kind, {x,y,s,c})` | announce a moment (splat, coin, boom…): all phones play it together |
| `g.room` | the Room, for toolkit calls such as `getArena(g.room)` |

State shape convention: `state.phase`, `state.endsAt`, `state.players[]`, `state.fx[]` are owned by the engine.

## Testing without a network

A game is a plain object, so tests need no sockets: build a fake room (`players`, `world`, `now`, `stopGame`), call `start`, `input`, `tick`.
See `test/engine.test.js` and the bots in `test/course.test.js` and `test/sports.test.js`.

## Migrating an old-style game

Old games (`start/input/tick/onLeave/onLayout` objects) still work unchanged: `defineGame` returns exactly that shape. Move one at a time:
list its phases, move per-phase code into `enter/tick/until/leave`, replace hand-rolled timers with `ms`, `room.data.scores` with `g.score`.
Sports Day and Crazy Course are migrated; race, toss, bumper, curling, hockey and td are not yet.
