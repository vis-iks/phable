// @ts-check
// Tiny Joust: tiny knights on mounts that get stranger every round. Round 1 everyone picks a real animal.
// Before each later round you pick a partner for your mount (another player's mount or a wild animal; the wild
// ones are plain at first and more cross-bred every round) and ride the child: legs, neck, horns, hop and the
// rest are inherited, with one surprise per child. The knight and the lance never change. Every pair charges
// at once in its own lane and the mounts decide who falls off. Five rounds, points for staying on, a champion
// at the end.
//
// The whole duel is resolved at the charge (public/shared/joust-model.js) and sent as a closed-form
// description; phones play it back from the server clock. Nothing is sent per frame. Mounts are public: the
// phones lie on one table anyway.
import { defineGame } from '../engine/index.js';
import {
  SPECIES_KEYS,
  starter,
  breed,
  options,
  chosen,
  resolveDuel,
  duelPoints,
  pairings,
  canBuy,
  cleanLook,
  parseLook,
  GEAR,
  COINS,
  BYE_POINTS,
} from '../../public/shared/joust-model.js';

/** @typedef {import('../../public/shared/joust-types.js').JoustState} JoustState */
/** @typedef {import('../../public/shared/joust-types.js').JoustInput} JoustInput */
/** @typedef {import('../../public/shared/joust-types.js').Duel} Duel */
/**
 * What the engine hands every hook of this game (see defineGame in src/engine/define.js), as far as Tiny
 * Joust uses it.
 * @typedef {Object} JoustGame
 * @property {JoustState} state  public: sent to every phone
 * @property {{ round: number, locked: Set<string>, endAt: number }} data  private to the server
 * @property {{ id: string, name: string, color: string }[]} players  who is at the table right now
 * @property {ReturnType<typeof import('../engine/rng.js').rng>} rand  the game's seeded random numbers
 * @property {() => number} now  server time, ms
 * @property {(extra?: (player: { id: string }) => object) => unknown} roster  rebuild state.players
 * @property {(id: string, points: number) => number} score  add points to a player
 * @property {(kind: string, options?: object) => unknown} fx  send an effect to the phones
 */

/** Rounds per game, how long each phase lasts (ms) and how many wild partners are on offer. */
export const JOUST = {
  rounds: 5,
  introMs: 2200,
  setupMs: 20000,
  preMs: 900, // between locking in and the charge
  flightMs: 3400, // after the impact: time to fly, land and take it in
  resultMs: 3600,
  doneMs: 9000,
  wild: 3,
};
/** The charge phase ends when the duels are over; this is only the backstop. */
const CHARGE_BACKSTOP_MS = 30000;
/** The upper end of the seeds handed to the model. */
const SEED_RANGE = 2 ** 30;
/** From this many points on, a duel counts as won and a banner earns its extra point. */
const WIN_POINTS = 2;

/**
 * A wild partner for this round. They keep pace with the players: plain animals in round 2, then crosses of
 * crosses, one generation deeper every round.
 * @param {JoustGame} g
 * @param {number} round
 */
function wildPartner(g, round) {
  let wild = starter(g.rand.pick(SPECIES_KEYS));
  for (let crosses = round - 2; crosses > 0; crosses--) {
    wild = breed(wild, starter(g.rand.pick(SPECIES_KEYS)), g.rand.int(SEED_RANGE));
  }
  return wild;
}

/**
 * Give a player the points of a duel (or of a bye, which earns no banner bonus).
 * @param {JoustGame} g
 * @param {string | null} id
 * @param {number} points
 * @param {boolean} [duel]
 */
function award(g, id, points, duel = true) {
  if (!id || !points) return;
  // the crowd loves a banner
  if (duel && points >= WIN_POINTS && g.state.gear[id]?.includes('banner')) points += 1;
  g.score(id, points);
  const player = g.state.players.find((p) => p.id === id);
  if (player) player.gain = points;
}

export default defineGame({
  id: 'joust',
  name: 'Tiny Joust',
  blurb:
    "Start on a real animal, breed it with your neighbours' mounts every round, and joust on whatever comes out.",
  needs: '2+ phones, any layout',
  minPlayers: 2,
  hz: 20,
  first: 'intro',

  /** @param {JoustGame} g */
  setup(g) {
    Object.assign(g.state, {
      round: 0,
      rounds: JOUST.rounds,
      lanes: [],
      mounts: {},
      picks: {},
      wild: [],
      seed: 1,
      coins: {},
      gear: {},
      looks: {},
    });
    Object.assign(g.data, { round: 0, locked: new Set() });
  },

  phases: {
    // a new round: new pairings, new wild partners
    intro: {
      ms: JOUST.introMs,
      next: 'setup',
      /** @param {JoustGame} g */
      enter(g) {
        const s = g.state;
        const d = g.data;
        d.round++;
        s.round = d.round;
        s.picks = {};
        s.seed = g.rand.int(SEED_RANGE);
        s.wild = d.round > 1 ? Array.from({ length: JOUST.wild }, () => wildPartner(g, d.round)) : [];
        g.roster(() => ({ gain: 0 }));
        const ids = g.players.map((p) => p.id);
        // a bye has nobody to wait for, so its b side counts as locked
        s.lanes = pairings(ids, d.round - 1).map((pair) => ({
          a: pair.a,
          b: pair.b,
          la: false,
          lb: pair.b === null,
        }));
        d.locked = new Set();
        for (const p of g.players) s.mounts[p.id] ||= starter(g.rand.pick(SPECIES_KEYS));
        for (const p of g.players) {
          s.coins[p.id] ??= COINS.start;
          s.gear[p.id] ||= [];
          s.looks[p.id] ||= cleanLook();
        }
        // forget the mounts of players who left
        for (const id of Object.keys(s.mounts)) {
          if (!g.players.some((p) => p.id === id)) delete s.mounts[id];
        }
      },
    },

    // the fitting room: everybody picks a partner and shops, until all have locked in or the time is up
    setup: {
      ms: JOUST.setupMs,
      next: 'charge',
      /** @param {JoustGame} g */
      until(g) {
        const locked = g.data.locked;
        return g.state.lanes.every(
          (lane) => lane.a !== null && locked.has(lane.a) && (lane.b === null || locked.has(lane.b)),
        );
      },
      /** @param {JoustGame} g */
      leave(g) {
        const s = g.state;
        // every child comes from this round's parents, so work them all out before replacing any mount
        /** @type {JoustState['mounts']} */
        const next = {};
        for (const p of g.players)
          next[p.id] = s.picks[p.id] ? chosen(s, p.id, s.picks[p.id]) : s.mounts[p.id];
        s.mounts = next;
        s.picks = {};
        for (const lane of s.lanes) {
          if (lane.a) g.data.locked.add(lane.a);
          if (lane.b) g.data.locked.add(lane.b);
        }
      },
    },

    // every duel is resolved here, at once; the phones play it back
    charge: {
      ms: CHARGE_BACKSTOP_MS,
      next: 'result',
      /** @param {JoustGame} g */
      enter(g) {
        const s = g.state;
        const t0 = g.now() + JOUST.preMs;
        let lastImpact = 0;
        for (const lane of s.lanes) {
          lane.la = lane.lb = true;
          if (lane.a === null || lane.b === null) continue;
          const ga = s.mounts[lane.a];
          const gb = s.mounts[lane.b];
          const result = resolveDuel(ga, gb, g.rand.int(SEED_RANGE), s.gear[lane.a], s.gear[lane.b]);
          lane.duel = { ga, gb, t0, ...result };
          lastImpact = Math.max(lastImpact, result.impactT);
        }
        g.data.endAt = t0 + lastImpact * 1000 + JOUST.flightMs;
      },
      /** @param {JoustGame} g */
      until(g) {
        return g.now() >= g.data.endAt;
      },
    },

    result: {
      ms: JOUST.resultMs,
      /** @param {JoustGame} g */
      next: (g) => (g.data.round >= JOUST.rounds ? 'done' : 'intro'),
      /** @param {JoustGame} g */
      enter(g) {
        for (const lane of g.state.lanes) {
          if (lane.b === null) {
            award(g, lane.a, BYE_POINTS, false);
            continue;
          }
          // every lane with two knights got its duel at the charge
          const duel = /** @type {Duel} */ (lane.duel);
          const [pointsA, pointsB] = duelPoints(duel.outcome);
          award(g, lane.a, pointsA);
          award(g, lane.b, pointsB);
        }
        // coins for everyone, more for those who scored
        for (const p of g.state.players) {
          g.state.coins[p.id] = (g.state.coins[p.id] || 0) + COINS.round + (p.gain || 0);
        }
      },
    },

    done: {
      ms: JOUST.doneMs,
      next: 'RESTART',
      /** @param {JoustGame} g */
      enter(g) {
        const s = g.state;
        const top = Math.max(...s.players.map((p) => p.score));
        s.winners = s.players.filter((p) => p.score === top).map((p) => p.id);
        g.fx('win');
      },
    },
  },

  /**
   * A message from a phone. Only during setup, and only until that player has locked in.
   * @param {JoustGame} g
   * @param {{ id: string }} player
   * @param {{ k?: unknown, ph?: unknown }} m  from the wire: k is the kind of message, ph its payload
   */
  input(g, player, m) {
    const s = g.state;
    const id = player.id;
    if (s.phase !== 'setup' || g.data.locked.has(id) || !s.mounts[id]) return;
    if (m.k === 'r') {
      // the knight editor
      const look = parseLook(m.ph);
      if (look) s.looks[id] = { ...s.looks[id], [look[0]]: look[1] };
    } else if (m.k === 'g') {
      // the shop; no refunds
      if (canBuy(s.coins[id], s.gear[id], m.ph)) {
        s.coins[id] -= GEAR[m.ph].cost;
        s.gear[id] = [...s.gear[id], m.ph];
      }
    } else if (m.k === 'b') {
      // a partner; everyone breeds, also on a bye
      const key = m.ph;
      if (typeof key === 'string' && options(s, id).some((o) => o.key === key)) s.picks[id] = key;
    } else if (m.k === 'l') {
      g.data.locked.add(id);
      for (const lane of s.lanes) {
        if (lane.a === id) lane.la = true;
        if (lane.b === id) lane.lb = true;
      }
    }
  },

  /**
   * Someone left: their opponent rides on alone (a bye) so nobody waits for a ghost.
   * @param {JoustGame} g
   * @param {{ id: string }} dev
   */
  onLeave(g, dev) {
    const s = g.state;
    g.data.locked?.delete(dev.id);
    for (const lane of s.lanes || []) {
      // already charging: let the duel play out
      if (lane.duel) continue;
      if (lane.a === dev.id) {
        // the opponent moves over to the a side
        lane.a = lane.b;
        lane.b = null;
        lane.la = lane.lb;
        lane.lb = true;
      } else if (lane.b === dev.id) {
        lane.b = null;
        lane.lb = true;
      }
    }
    // a lane with nobody left in it goes
    s.lanes = (s.lanes || []).filter((lane) => lane.a);
  },
});
