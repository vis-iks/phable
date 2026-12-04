// Tiny Joust: tiny knights on mounts that get stranger every round. Round 1 everyone picks a real animal. Before each later round
// you pick a partner for your mount (another player's mount or a wild animal; the wild ones are plain at first and more cross-bred every round) and ride the child: legs, neck, horns, hop and the rest
// are inherited, with one surprise per child. The knight and the lance never change. Every pair charges at once in its own lane and
// the mounts decide who falls off. Five rounds, points for staying on, a champion at the end.
//
// The whole duel is resolved at the charge (public/shared/joust-model.js) and sent as a closed-form description; phones play it back
// from the server clock. Nothing is sent per frame. Mounts are public: the phones lie on one table anyway.
import { defineGame } from '../engine/index.js';
import { SPECIES_KEYS, starter, breed, options, chosen, resolveDuel, duelPoints, pairings, canBuy, cleanLook, parseLook, GEAR, COINS, BYE_POINTS } from '../../public/shared/joust-model.js';

export const JOUST = { rounds: 5, introMs: 2200, setupMs: 20000, preMs: 900, flightMs: 3400, resultMs: 3600, doneMs: 9000, wild: 3 };

export default defineGame({
  id: 'joust',
  name: 'Tiny Joust',
  blurb: 'Start on a real animal, breed it with your neighbours\' mounts every round, and joust on whatever comes out.',
  needs: '2+ phones, any layout',
  minPlayers: 2,
  hz: 20,
  first: 'intro',

  setup(g) { Object.assign(g.state, { round: 0, rounds: JOUST.rounds, lanes: [], mounts: {}, picks: {}, wild: [], seed: 1, coins: {}, gear: {}, looks: {} }); Object.assign(g.data, { round: 0, locked: new Set() }); },

  phases: {
    intro: {
      ms: JOUST.introMs, next: 'setup',
      enter(g) {
        const s = g.state, d = g.data;
        d.round++; s.round = d.round; s.picks = {}; s.seed = g.rand.int(2 ** 30);
        // the wild partners keep pace with the players: plain animals in round 2, then crosses of crosses, one generation deeper every round
        s.wild = d.round > 1 ? Array.from({ length: JOUST.wild }, () => { let w = starter(g.rand.pick(SPECIES_KEYS)); for (let k = d.round - 2; k > 0; k--) w = breed(w, starter(g.rand.pick(SPECIES_KEYS)), g.rand.int(2 ** 30)); return w; }) : [];
        g.roster(() => ({ gain: 0 }));
        s.lanes = pairings(g.players.map((p) => p.id), d.round - 1).map((l) => ({ a: l.a, b: l.b, la: false, lb: l.b === null }));        // lb: nobody to wait for
        d.locked = new Set();
        for (const p of g.players) s.mounts[p.id] ||= starter(g.rand.pick(SPECIES_KEYS));
        for (const p of g.players) { s.coins[p.id] ??= COINS.start; s.gear[p.id] ||= []; s.looks[p.id] ||= cleanLook(); }
        for (const id of Object.keys(s.mounts)) if (!g.players.some((p) => p.id === id)) delete s.mounts[id];
      },
    },
    setup: {
      ms: JOUST.setupMs, next: 'charge',
      until(g) { return g.state.lanes.every((l) => g.data.locked.has(l.a) && (l.b === null || g.data.locked.has(l.b))); },
      leave(g) {
        const s = g.state, next = {};
        for (const p of g.players) next[p.id] = s.picks[p.id] ? chosen(s, p.id, s.picks[p.id]) : s.mounts[p.id];     // every child comes from this round's parents
        s.mounts = next; s.picks = {};
        for (const l of s.lanes) { g.data.locked.add(l.a); if (l.b) g.data.locked.add(l.b); }
      },
    },
    charge: {
      ms: 30000, next: 'result',
      enter(g) {
        const s = g.state, d = g.data, t0 = g.now() + JOUST.preMs;
        let last = 0;
        for (const l of s.lanes) {
          l.la = l.lb = true;
          if (l.b === null) continue;
          const ga = s.mounts[l.a], gb = s.mounts[l.b], r = resolveDuel(ga, gb, g.rand.int(2 ** 30), s.gear[l.a], s.gear[l.b]);
          l.duel = { ga, gb, t0, ...r };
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
          if (l.b === null) { award(g, l.a, BYE_POINTS, false); continue; }
          const [pa, pb] = duelPoints(l.duel.outcome);
          award(g, l.a, pa); award(g, l.b, pb);
        }
        for (const p of g.state.players) g.state.coins[p.id] = (g.state.coins[p.id] || 0) + COINS.round + (p.gain || 0);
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
    if (s.phase !== 'setup' || d.locked.has(player.id) || !s.mounts[player.id]) return;
    const look = m.k === 'r' ? parseLook(m.ph) : null;
    if (look) s.looks[player.id] = { ...s.looks[player.id], [look[0]]: look[1] };                    // the knight editor
    else if (m.k === 'g' && canBuy(s.coins[player.id], s.gear[player.id], m.ph)) { s.coins[player.id] -= GEAR[m.ph].cost; s.gear[player.id] = [...s.gear[player.id], m.ph]; }      // no refunds
    else if (m.k === 'b' && typeof m.ph === 'string' && options(s, player.id).some((o) => o.key === m.ph)) s.picks[player.id] = m.ph;      // everyone breeds, also on a bye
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
      if (l.a === dev.id) { l.a = l.b; l.b = null; l.la = l.lb; l.lb = true; }
      else if (l.b === dev.id) { l.b = null; l.lb = true; }
    }
    s.lanes = (s.lanes || []).filter((l) => l.a);
  },
});

function award(g, id, n, duel = true) {
  if (!id || !n) return;
  if (duel && n >= 2 && g.state.gear[id]?.includes('banner')) n += 1;                                // the crowd loves a banner
  g.score(id, n);
  const p = g.state.players.find((q) => q.id === id); if (p) p.gain = n;
}
