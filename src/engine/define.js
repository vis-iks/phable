// defineGame(): the engine layer between Room and a game's rules.
//
// A game declares WHAT happens (phases, rules); the engine does the plumbing every game used to repeat:
//   - a phase state machine with timers (`ms`), early exits (`until`) and enter/leave hooks
//   - roster + scores that survive restarts, kept in sync inside `state.players`
//   - a seeded RNG, the effects channel (`g.fx`), automatic fx pruning
//   - leave/layout policy (stop below minPlayers, restart or ignore on layout change)
// The result is a plain game module (start/input/tick/onLeave/onLayout), so Room needs no changes and old-style games keep working.
//
//   export default defineGame({
//     id: 'mygame', name: 'My Game', minPlayers: 2, hz: 30,
//     first: 'intro',
//     setup(g)  { g.state.round = 0 },                       // once per (re)start, after the roster exists
//     phases: {
//       intro: { ms: 2000, next: 'play' },
//       play:  { enter(g) {...}, tick(g, dt) {...}, until: (g) => g.state.done, next: 'result' },
//       result:{ ms: 4000, next: (g) => (g.state.round >= 5 ? 'end' : 'intro') },
//       end:   { ms: 8000, next: 'RESTART' },
//     },
//     input(g, player, m) {...},
//   });
import { fx as pushFx, fxPrune } from '../fx.js';
import { rng } from './rng.js';

const RESTART = 'RESTART';
const MAX_HOPS = 8;                          // a phase chain that never waits is a bug, not a game

export function defineGame(spec) {
  if (!spec.id || !spec.phases || !spec.first) throw new Error('defineGame: id, phases and first are required');
  for (const [name, ph] of Object.entries(spec.phases)) {
    if (ph.next !== undefined && typeof ph.next !== 'function' && ph.next !== RESTART && ph.next !== null && !spec.phases[ph.next]) throw new Error(`defineGame(${spec.id}): phase "${name}" -> unknown "${ph.next}"`);
  }
  if (!spec.phases[spec.first]) throw new Error(`defineGame(${spec.id}): unknown first phase "${spec.first}"`);

  /** The context handed to every hook. Cheap to build; holds no state of its own (state lives on room.state / room.data). */
  const ctx = (room) => {
    const d = room.data;
    const g = {
      room, data: d,
      /** Memory that outlives restarts and even stopping the game: it lasts as long as the room ("this table has seen the how-to"). Never sent to phones. */
      keep: ((room.keep ||= {})[spec.id] ||= {}),
      get state() { return room.state; },
      get world() { return room.world; },
      get players() { return room.players; },
      now: () => room.now(),
      rand: d.rand,
      fx: (kind, opts) => pushFx(room.state, kind, room.now(), opts),
      /** Add points to a player (also updates state.players for drawing). Returns the new total. */
      score(id, n) {
        d.scores[id] = (d.scores[id] || 0) + n;
        const p = room.state.players.find((q) => q.id === id); if (p) p.score = d.scores[id];
        return d.scores[id];
      },
      /** Rebuild state.players from the room's current roster (call when a round needs a fresh per-round field set). */
      roster(extra = () => ({})) {
        room.state.players = room.players.map((p) => ({ id: p.id, name: p.name, color: p.color, score: d.scores[p.id] || 0, ...extra(p) }));
        return room.state.players;
      },
      /** Move to another phase now. Runs leave() of the old one and enter() of the new one. */
      goto(name) {
        const guard = (d.depth || 0) + 1; d.depth = guard;
        try {
          if (guard > MAX_HOPS) throw new Error(`defineGame(${spec.id}): phase loop at "${name}"`);
          const s = room.state, old = spec.phases[s.phase];
          if (old?.leave) old.leave(g);
          if (name === RESTART) { restart(room); return; }
          const ph = spec.phases[name]; if (!ph) throw new Error(`defineGame(${spec.id}): unknown phase "${name}"`);
          s.phase = name;
          const ms = typeof ph.ms === 'function' ? ph.ms(g) : ph.ms;
          s.endsAt = ms ? room.now() + ms : 0;
          ph.enter?.(g);
        } finally { d.depth = guard - 1; }
      },
      stop() { room.stopGame(); },
    };
    return g;
  };

  function boot(room, scores = {}) {
    room.data = { scores, rand: rng(room.now() | 0) };
    for (const p of room.players) scores[p.id] ??= 0;
    room.state = { phase: null, endsAt: 0, players: [], fx: [] };
    const g = ctx(room);
    g.roster();
    spec.setup?.(g);
    g.goto(spec.first);
  }
  function restart(room) { boot(room, {}); }

  return {
    id: spec.id, name: spec.name, blurb: spec.blurb, needs: spec.needs, modes: spec.modes || ['screen', 'phones'],
    minPlayers: spec.minPlayers ?? 1, hz: spec.hz ?? 30, ...(spec.layout ? { layout: spec.layout } : {}),
    spec,

    start(room) { boot(room, {}); },

    input(room, player, m) {
      const s = room.state; if (!s || !spec.input) return;
      const ph = spec.phases[s.phase];
      if (ph?.input) ph.input(ctx(room), player, m); else spec.input(ctx(room), player, m);
    },

    tick(room, dt) {
      const s = room.state; if (!s) return;
      fxPrune(s, room.now());
      const g = ctx(room);
      let ph = spec.phases[s.phase];
      ph?.tick?.(g, dt);
      if (room.state !== s) return;                              // tick restarted the game
      ph = spec.phases[s.phase];
      if (!ph) return;
      const timeUp = s.endsAt > 0 && room.now() >= s.endsAt;
      if ((timeUp || ph.until?.(g)) && ph.next !== undefined && ph.next !== null) {
        const next = typeof ph.next === 'function' ? ph.next(g) : ph.next;
        if (next) g.goto(next);
      }
    },

    onLayout(room) {
      if (!room.state) return;
      const mode = spec.onLayout ?? 'ignore';
      if (mode === 'restart') boot(room, room.data?.scores || {});          // keep the points, rebuild the world
      else if (typeof mode === 'function') mode(ctx(room));
    },

    onLeave(room, dev) {
      const s = room.state; if (!s) return;
      s.players = s.players.filter((p) => p.id !== dev.id);
      spec.onLeave?.(ctx(room), dev);
      if (room.players.length < (spec.minPlayers ?? 1)) room.stopGame();
    },
  };
}
