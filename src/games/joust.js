// Tiny Joust: two tiny knights on ridiculous mounts. Each round the table is split into lanes, one duel per pair (an odd player out
// gets a bye). Before the charge everyone secretly sets four things: mount, stance, lance angle and speed. Then every pair charges at
// once and the physics decides who falls off. Four rounds, points for staying on, a champion at the end.
//
// The whole duel is resolved the moment both knights are locked in (public/shared/joust-model.js) and sent as a closed-form
// description; phones play it back from the server clock. Nothing is sent per frame.
import { defineGame } from '../engine/index.js';
import { MOUNTS, STANCES, cleanKit, angleFromU, speedFromU, resolveDuel, duelPoints, pairings, BYE_POINTS } from '../../public/shared/joust-model.js';

export const JOUST = { rounds: 4, introMs: 2200, setupMs: 18000, preMs: 900, flightMs: 3400, resultMs: 3600, doneMs: 9000 };

export default defineGame({
  id: 'joust',
  name: 'Tiny Joust',
  blurb: 'Pick a mount, set your lance, charge. Physics decides who falls off. Everyone duels at once.',
  needs: '2+ phones, any layout',
  minPlayers: 2,
  hz: 20,
  first: 'intro',

  setup(g) { Object.assign(g.state, { round: 0, rounds: JOUST.rounds, lanes: [], note: '' }); Object.assign(g.data, { round: 0, kits: {}, locked: new Set() }); },

  phases: {
    intro: {
      ms: JOUST.introMs, next: 'setup',
      enter(g) {
        const s = g.state, d = g.data;
        d.round++; s.round = d.round; s.note = '';
        g.roster(() => ({ gain: 0 }));
        s.lanes = pairings(g.players.map((p) => p.id), d.round - 1).map((l) => ({ a: l.a, b: l.b, la: false, lb: l.b === null }));
        d.locked = new Set(); for (const l of s.lanes) if (l.b === null) d.locked.add(l.a);               // a bye is locked in already
        for (const p of g.players) d.kits[p.id] ||= cleanKit();
      },
    },
    setup: {
      ms: JOUST.setupMs, next: 'charge',
      until(g) { return g.state.lanes.every((l) => g.data.locked.has(l.a) && (l.b === null || g.data.locked.has(l.b))); },
      leave(g) { for (const l of g.state.lanes) { g.data.locked.add(l.a); if (l.b) g.data.locked.add(l.b); } },
    },
    charge: {
      ms: 30000, next: 'result',
      enter(g) {
        const s = g.state, d = g.data, t0 = g.now() + JOUST.preMs;
        let last = 0;
        for (const l of s.lanes) {
          l.la = l.lb = true;
          if (l.b === null) continue;
          const ka = d.kits[l.a], kb = d.kits[l.b], r = resolveDuel(ka, kb, g.rand.int(2 ** 30));
          l.duel = { ka, kb, t0, ...r };
          last = Math.max(last, r.impactT);
        }
        d.endAt = t0 + last * 1000 + JOUST.flightMs;
      },
      until(g) { return g.now() >= g.data.endAt; },
    },
    result: {
      ms: JOUST.resultMs, next: (g) => (g.data.round >= JOUST.rounds ? 'done' : 'intro'),
      enter(g) {
        for (const l of g.state.lanes) {
          if (l.b === null) { award(g, l.a, BYE_POINTS); continue; }
          const [pa, pb] = duelPoints(l.duel.outcome);
          award(g, l.a, pa); award(g, l.b, pb);
        }
      },
    },
    done: {
      ms: JOUST.doneMs, next: 'RESTART',
      enter(g) {
        const s = g.state, top = Math.max(...s.players.map((p) => p.score));
        s.winners = s.players.filter((p) => p.score === top).map((p) => p.id);
        g.fx('win');
      },
    },
  },

  input(g, player, m) {
    const s = g.state, d = g.data;
    if (s.phase !== 'setup' || d.locked.has(player.id)) return;
    if (!s.lanes.some((l) => l.a === player.id || l.b === player.id)) return;
    const k = d.kits[player.id] ||= cleanKit();
    if (m.k === 'm' && Object.hasOwn(MOUNTS, m.ph)) k.mount = m.ph;
    else if (m.k === 's' && Object.hasOwn(STANCES, m.ph)) k.stance = m.ph;
    else if (m.k === 'a' && m.u !== undefined) k.angle = angleFromU(m.u);
    else if (m.k === 'p' && m.u !== undefined) k.speed = speedFromU(m.u);
    else if (m.k === 'l') {
      d.locked.add(player.id);
      for (const l of s.lanes) { if (l.a === player.id) l.la = true; if (l.b === player.id) l.lb = true; }
    }
  },

  /** Someone left: their opponent rides on alone (a bye) so nobody waits for a ghost. */
  onLeave(g, dev) {
    const s = g.state, d = g.data;
    d.locked?.delete(dev.id);
    for (const l of s.lanes || []) {
      if (l.duel) continue;                                                              // already charging: let the duel play out
      if (l.a === dev.id) { l.a = l.b; l.b = null; l.la = true; l.lb = true; if (l.a) d.locked.add(l.a); }
      else if (l.b === dev.id) { l.b = null; l.lb = true; d.locked.add(l.a); }
    }
    s.lanes = (s.lanes || []).filter((l) => l.a);
  },
});

function award(g, id, n) {
  if (!id || !n) return;
  g.score(id, n);
  const p = g.state.players.find((q) => q.id === id); if (p) p.gain = n;
}
