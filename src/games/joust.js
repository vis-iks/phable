// @ts-check
// Tiny Joust: tiny knights on mounts that get stranger every round. Round 1 everyone picks a real animal.
// Before each later round you pick a partner for your mount (another player's mount or a wild animal; the wild
// ones are purebred in round 2 and from round 3 on bred animals that show recessive traits, wings on a
// striped coat say, plus one lab escapee with machine parts; see wildPartners in the model) and ride the child. It inherits like a real animal: two copies of every gene, of which
// the dominant shows and the other rides along hidden (public/shared/joust-genes.js). The knight and the
// lance never change. Every pair charges at once in its own lane. Five rounds, points for staying on, a
// champion at the end.
//
// A round: intro, setup (the fitting room), vs (who rides against whom), charge, result. Before the very
// first round of a room there is a short how-to, after the last one a ceremony.
//
// The charge is where the players act: hold a finger on the phone to lower the lance, at the right moment.
// The approach (who meets where and when) is fixed when the charge starts and sent as a closed form, so the
// phones can animate it from the server clock. How it ends is decided here, at the moment the knights meet,
// from the touches the server has for each player (public/shared/joust-model.js: strikeOf, resolveDuel).
// Mounts are public: the phones lie on one table anyway.
//
// One player alone gets a bot knight to ride against. A bot has no phone: it is not part of the table's
// layout and rides in from the far end of the player's own lane.
import { defineGame } from '../engine/index.js';
import {
  SPECIES_KEYS,
  starter,
  wildPartners,
  options,
  chosen,
  approach,
  practiceApproach,
  resolveDuel,
  resolvePractice,
  strikeOf,
  duelPoints,
  duelMark,
  laneNeed,
  pairings,
  canBuy,
  cleanLook,
  parseLook,
  GEAR,
  GEAR_KEYS,
  COINS,
  COUCH,
  MAX_HOLD_EVENTS,
  MAX_MARKS,
  BYE_POINTS,
} from '../../public/shared/joust-model.js';

/** @typedef {import('../../public/shared/joust-types.js').JoustState} JoustState */
/** @typedef {import('../../public/shared/joust-types.js').JoustInput} JoustInput */
/** @typedef {import('../../public/shared/joust-types.js').Duel} Duel */
/** @typedef {import('../../public/shared/joust-types.js').Lane} Lane */
/** @typedef {import('../../public/shared/joust-types.js').Side} Side */
/** @typedef {{ id: string, name: string, color: string }} Rider  a player at the table, or a bot */
/**
 * What a bot means to do this round: when it picks, shops and locks in, and when it lowers its lance.
 * @typedef {{ pickAt: number, lockAt: number, pressAt: number }} BotPlan
 */
/**
 * What the engine hands every hook of this game (see defineGame in src/engine/define.js), as far as Tiny
 * Joust uses it.
 * @typedef {Object} JoustGame
 * @property {JoustState} state  public: sent to every phone
 * @property {{
 *   round: number,
 *   locked: Set<string>,
 *   endAt: number,
 *   bots: Rider[],
 *   plans: Record<string, BotPlan>,
 *   skipped: Set<string>,
 *   again: Set<string>,
 *   since: number,
 *   scores: Record<string, number>,
 * }} data  private to the server
 * @property {{ seen?: boolean }} keep  private to the server, and kept for as long as the room lives
 * @property {Rider[]} players  who is at the table right now (phones only)
 * @property {{ w: number, h: number }} world  the table, mm
 * @property {ReturnType<typeof import('../engine/rng.js').rng>} rand  the game's seeded random numbers
 * @property {() => number} now  server time, ms
 * @property {(extra?: (player: { id: string }) => object) => unknown} roster  rebuild state.players
 * @property {(id: string, points: number) => number} score  add points to a player
 * @property {(kind: string, options?: object) => unknown} fx  send an effect to the phones
 * @property {(phase: string) => void} goto  move to another phase now
 */

/** Rounds per game, how long each phase lasts (ms) and how many wild partners are on offer. */
export const JOUST = {
  rounds: 5,
  howtoMs: 12000, // the how-to before a room's first game, unless everybody skips it
  introMs: 2200,
  setupMs: 20000,
  vsMs: 2600, // who rides against whom
  countMs: 3000, // the countdown at the start of the charge: 3, 2, 1, go
  flightMs: 3000, // after the impact: time to fly, land and take it in
  resultMs: 5200,
  doneMs: 20000, // the ceremony, unless everybody asks for another game
  againMs: 3500, // the ceremony lasts at least this long
  wild: 3,
};
/** The charge phase ends when the duels are over; this is only the backstop. */
const CHARGE_BACKSTOP_MS = 40000;
/** The upper end of the seeds handed to the model. */
const SEED_RANGE = 2 ** 30;
/** From this many points on, a duel counts as won and a banner earns its extra point. */
const WIN_POINTS = 2;
/** A blow of this power shakes the table as hard as it can. */
const FULL_SHAKE_POWER = 110;

/**
 * The bot knight that keeps a lone player company. It picks and locks in a few seconds into the fitting
 * room, and lowers its lance like an average player would: aiming a little early (`lead` ms before
 * the meet) and off by about `spread` / 2 ms either way, so it is perfect now and then, good most of the
 * time and sometimes late.
 */
const BOT = {
  id: 'bot1',
  name: 'BOT',
  color: '#8d97ae',
  pickMs: [900, 1800],
  lockMs: [2600, 5200],
  lead: COUCH.swingMs + 180,
  spread: 520,
};

/**
 * Everybody who rides: the phones at the table and the bots.
 * @param {JoustGame} g
 * @returns {Rider[]}
 */
const riders = (g) => [...g.players, ...(g.data.bots || [])];

/** @param {JoustGame} g @param {string} id */
const isBot = (g, id) => (g.data.bots || []).some((bot) => bot.id === id);

/**
 * Whether every player at the table (bots do not count) is in `set`. An empty table is never "everybody".
 * @param {JoustGame} g
 * @param {Set<string>} set
 */
const everybody = (g, set) => g.players.length > 0 && g.players.every((p) => set.has(p.id));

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

/**
 * The lane a rider is in, and on which side.
 * @param {JoustState} s
 * @param {string} id
 * @returns {{ lane: Lane, side: Side } | null}
 */
function seatOf(s, id) {
  for (const lane of s.lanes) {
    if (lane.a === id) return { lane, side: 'a' };
    if (lane.b === id) return { lane, side: 'b' };
  }
  return null;
}

/**
 * A rider's choice in the fitting room: a knight part ('r'), a piece of gear ('g'), a partner ('b') or
 * locking in ('l'). From a phone or from a bot.
 * @param {JoustGame} g
 * @param {string} id
 * @param {{ k?: unknown, ph?: unknown }} m
 */
function choose(g, id, m) {
  const s = g.state;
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
    const seat = seatOf(s, id);
    if (seat) seat.lane[seat.side === 'a' ? 'la' : 'lb'] = true;
  }
}

/**
 * A rider puts a finger down or lifts it during the charge. It counts from `at`, the time the phone says it
 * happened, but never from more than COUCH.creditMs before now, never from before the touch before it, and
 * not at all once the duel is decided.
 * @param {JoustGame} g
 * @param {string} id
 * @param {boolean} down
 * @param {number} [at]  ms on the synced clock
 */
function hold(g, id, down, at) {
  const seat = seatOf(g.state, id);
  const duel = seat?.lane.duel;
  if (!seat || !duel || duel.outcome) return;
  const events = duel.holds[seat.side];
  const last = events[events.length - 1];
  if (events.length >= MAX_HOLD_EVENTS || (last ? !!last[1] : false) === down) return;
  const now = g.now();
  const t = Math.max(last ? last[0] : 0, Math.min(now, Math.max(now - COUCH.creditMs, at ?? now)));
  // the list is replaced, not added to: the engine sends a state when it has changed
  duel.holds = { ...duel.holds, [seat.side]: [...events, [Math.round(t), down ? 1 : 0]] };
}

/**
 * Decide a duel (or a practice run) whose knights have met, from the touches the server has, and leave its
 * mark on the field.
 * @param {JoustGame} g
 * @param {Lane} lane
 * @param {number} index  which lane this is
 */
function decide(g, lane, index) {
  const s = g.state;
  const duel = /** @type {Duel} */ (lane.duel);
  const meet = duel.t0 + duel.impactT * 1000;
  const a = strikeOf(duel.holds.a, meet);
  let power = 0;
  if (duel.gb && lane.a && lane.b) {
    const b = strikeOf(duel.holds.b, meet);
    const result = resolveDuel(duel.ga, duel.gb, duel.seed, s.gear[lane.a], s.gear[lane.b], { a, b });
    Object.assign(duel, { a: result.a, b: result.b, outcome: result.outcome });
    power = Math.max(result.a.power, result.b.power);
    const where = { round: s.round, lane: index, lanes: s.lanes.length, need: s.need };
    s.marks = [...s.marks, duelMark(where, duel.ga, duel.gb, result)].slice(-MAX_MARKS);
  } else {
    const result = resolvePractice(duel.ga, duel.seed, a);
    Object.assign(duel, { a: result.a, b: result.b, outcome: result.outcome, coins: result.coins });
    power = result.a.hit ? FULL_SHAKE_POWER / 3 : 0;
  }
  // the table shakes with the hardest blow; a miss does not shake it
  if (power > 0) {
    g.fx('clash', {
      x: g.world.w / 2,
      y: ((index + 0.5) * g.world.h) / Math.max(1, s.lanes.length),
      s: Math.max(0.2, Math.min(1, power / FULL_SHAKE_POWER)),
    });
  }
}

/**
 * A number near 0, mostly within -1..1: the sum of three even draws.
 * @param {JoustGame} g
 */
const spread = (g) => g.rand.range(-1, 1) + g.rand.range(-1, 1) + g.rand.range(-1, 1);

export default defineGame({
  id: 'joust',
  name: 'Tiny Joust',
  blurb:
    "Start on a real animal, breed it with your neighbours' mounts every round, and joust on whatever comes out. Hold to lower your lance.",
  needs: '1+ phones, any layout (alone: a bot knight joins)',
  minPlayers: 1,
  hz: 30,
  first: 'howto',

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
      need: 0,
      marks: [],
      skipped: [],
      again: [],
    });
    Object.assign(g.data, {
      round: 0,
      locked: new Set(),
      bots: [],
      plans: {},
      skipped: new Set(),
      again: new Set(),
      since: 0,
    });
  },

  phases: {
    // three pictures of how to play, once per room; a tap skips them
    howto: {
      ms: JOUST.howtoMs,
      next: 'intro',
      /** @param {JoustGame} g */
      enter(g) {
        if (g.keep.seen) g.goto('intro');
      },
      /** @param {JoustGame} g */
      until: (g) => everybody(g, g.data.skipped),
      /** @param {JoustGame} g */
      leave(g) {
        g.keep.seen = true;
      },
    },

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
        // a player alone gets a bot to ride against
        d.bots = g.players.length === 1 ? [{ id: BOT.id, name: BOT.name, color: BOT.color }] : [];
        const all = riders(g);
        g.roster(() => ({ gain: 0, coin: 0 }));
        for (const bot of d.bots) {
          s.players.push({ ...bot, score: d.scores[bot.id] || 0, gain: 0, coin: 0, bot: true });
        }
        s.wild = wildPartners(g.rand, d.round, JOUST.wild, Object.values(s.mounts));
        const ids = all.map((p) => p.id);
        // a bye has nobody to wait for, so its b side counts as locked
        s.lanes = pairings(ids, d.round - 1).map((pair) => ({
          a: pair.a,
          b: pair.b,
          la: false,
          lb: pair.b === null,
        }));
        d.locked = new Set();
        for (const p of all) {
          s.mounts[p.id] ||= starter(g.rand.pick(SPECIES_KEYS));
          s.coins[p.id] ??= COINS.start;
          s.gear[p.id] ||= [];
          s.looks[p.id] ||= cleanLook();
        }
        // forget the mounts of riders who left
        for (const id of Object.keys(s.mounts)) {
          if (!ids.includes(id)) delete s.mounts[id];
        }
        s.need = laneNeed(Object.values(s.mounts));
      },
    },

    // the fitting room: everybody picks a partner and shops, until all have locked in or the time is up
    setup: {
      // read when the phase starts, so that a test table can give itself more time
      ms: () => JOUST.setupMs,
      next: 'vs',
      /** @param {JoustGame} g */
      enter(g) {
        const now = g.now();
        g.data.plans = {};
        for (const bot of g.data.bots) {
          g.data.plans[bot.id] = {
            pickAt: now + g.rand.range(BOT.pickMs[0], BOT.pickMs[1]),
            lockAt: now + g.rand.range(BOT.lockMs[0], BOT.lockMs[1]),
            pressAt: 0,
          };
        }
      },
      /** @param {JoustGame} g */
      tick(g) {
        const s = g.state;
        const now = g.now();
        for (const [id, plan] of Object.entries(g.data.plans)) {
          if (plan.pickAt && now >= plan.pickAt) {
            // any partner will do, and whatever the purse allows
            plan.pickAt = 0;
            choose(g, id, { k: 'b', ph: g.rand.pick(options(s, id)).key });
            const affordable = GEAR_KEYS.filter((key) => canBuy(s.coins[id], s.gear[id], key));
            if (affordable.length) choose(g, id, { k: 'g', ph: g.rand.pick(affordable) });
          }
          if (now >= plan.lockAt) choose(g, id, { k: 'l' });
        }
      },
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
        for (const p of riders(g))
          next[p.id] = s.picks[p.id] ? chosen(s, p.id, s.picks[p.id]) : s.mounts[p.id];
        s.mounts = next;
        s.picks = {};
        for (const lane of s.lanes) {
          lane.la = lane.lb = true;
          if (lane.a) g.data.locked.add(lane.a);
          if (lane.b) g.data.locked.add(lane.b);
        }
        // the lanes are drawn to fit the mounts that will ride
        s.need = laneNeed(Object.values(s.mounts));
      },
    },

    // who rides against whom: every phone shows its own pair
    vs: { ms: JOUST.vsMs, next: 'charge' },

    // the approach of every duel is fixed here; how each ends is decided when its knights meet
    charge: {
      ms: CHARGE_BACKSTOP_MS,
      next: 'result',
      /** @param {JoustGame} g */
      enter(g) {
        const s = g.state;
        const t0 = g.now() + JOUST.countMs;
        let lastImpact = 0;
        for (const lane of s.lanes) {
          if (lane.a === null) continue;
          const ga = s.mounts[lane.a];
          const gb = lane.b === null ? null : s.mounts[lane.b];
          const seed = g.rand.int(SEED_RANGE);
          const run = gb ? approach(ga, gb, seed) : practiceApproach(ga, seed);
          lane.duel = { ga, gb, t0, ...run, holds: { a: [], b: [] } };
          lastImpact = Math.max(lastImpact, run.impactT);
          for (const id of [lane.a, lane.b]) {
            const plan = id && g.data.plans[id];
            if (plan)
              plan.pressAt =
                t0 + run.impactT * 1000 - BOT.lead + (Math.max(-2, Math.min(2, spread(g))) * BOT.spread) / 2;
          }
        }
        g.data.endAt = t0 + lastImpact * 1000 + COUCH.stopMs + JOUST.flightMs;
      },
      /** @param {JoustGame} g */
      tick(g) {
        const now = g.now();
        for (const [id, plan] of Object.entries(g.data.plans)) {
          if (plan.pressAt && now >= plan.pressAt) {
            hold(g, id, true, plan.pressAt);
            plan.pressAt = 0;
          }
        }
        g.state.lanes.forEach((lane, index) => {
          const duel = lane.duel;
          if (duel && !duel.outcome && now >= duel.t0 + duel.impactT * 1000 + COUCH.settleMs) {
            decide(g, lane, index);
          }
        });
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
        const s = g.state;
        /** @type {Record<string, number>} */
        const bonus = {};
        s.lanes.forEach((lane, index) => {
          const duel = lane.duel;
          if (!duel) return;
          // a duel that was never decided (the backstop ended the charge) is decided now
          if (!duel.outcome) decide(g, lane, index);
          const [pointsA, pointsB] = duelPoints(/** @type {Duel & { outcome: string }} */ (duel).outcome);
          if (lane.b === null) {
            award(g, lane.a, BYE_POINTS, false);
            if (lane.a) bonus[lane.a] = duel.coins || 0;
            return;
          }
          award(g, lane.a, pointsA);
          award(g, lane.b, pointsB);
        });
        // coins for everyone, more for those who scored, and what the quintain paid
        for (const p of s.players) {
          p.coin = COINS.round + (p.gain || 0) + (bonus[p.id] || 0);
          s.coins[p.id] = (s.coins[p.id] || 0) + p.coin;
        }
      },
    },

    // the ceremony: a podium, then another game when the time is up or everybody asks for one
    done: {
      ms: JOUST.doneMs,
      next: 'RESTART',
      /** @param {JoustGame} g */
      enter(g) {
        const s = g.state;
        const top = Math.max(...s.players.map((p) => p.score));
        s.winners = s.players.filter((p) => p.score === top).map((p) => p.id);
        s.podium = [...s.players]
          .sort((a, b) => b.score - a.score)
          .slice(0, 3)
          .map((p) => p.id);
        g.data.again = new Set();
        g.data.since = g.now();
      },
      /** @param {JoustGame} g */
      until: (g) => g.now() >= g.data.since + JOUST.againMs && everybody(g, g.data.again),
    },
  },

  /**
   * A message from a phone: k is the kind, ph its payload. 's' skips the how-to, 'h' is a finger coming
   * down or lifting during the charge (with t, the phone's synced clock), 'a' asks for another game after
   * the ceremony; everything else is a choice in the fitting room.
   * @param {JoustGame} g
   * @param {{ id: string }} player
   * @param {{ k?: unknown, ph?: unknown, down?: boolean, t?: number }} m  from the wire
   */
  input(g, player, m) {
    const s = g.state;
    const id = player.id;
    if (!g.players.some((p) => p.id === id)) return;
    if (m.k === 's' && s.phase === 'howto') {
      g.data.skipped.add(id);
      s.skipped = [...g.data.skipped];
    } else if (m.k === 'a' && s.phase === 'done') {
      g.data.again.add(id);
      s.again = [...g.data.again];
    } else if (m.k === 'h' && s.phase === 'charge') {
      hold(g, id, !!m.down, m.t);
    } else choose(g, id, m);
  },

  /**
   * Someone left: their opponent rides on alone (a bye) so nobody waits for a ghost. Nothing else waits for
   * them either: the how-to and the ceremony only count the players who are there.
   * @param {JoustGame} g
   * @param {{ id: string }} dev
   */
  onLeave(g, dev) {
    const s = g.state;
    g.data.locked?.delete(dev.id);
    for (const lane of s.lanes || []) {
      // already charging: let the duel play out (the knight lowers his lance by himself)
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
    // a lane with nobody left in it goes, and so does one where only a bot is left
    s.lanes = (s.lanes || []).filter((lane) => lane.a && !(lane.b === null && isBot(g, lane.a)));
  },
});
