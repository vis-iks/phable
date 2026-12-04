// Balance report for Tiny Joust.   node tools/joust-sim.mjs
// The players time their lances (see strikeOf in the model). The survey plays every duel with two players of
// average skill, and `skill` says how much timing moves a duel: a perfect player against one who never
// touches the phone, on random starting animals, on the same animal, and on a snail against a moose.
//
// Four questions: do the starting animals each win a fair share, after a few rounds of breeding does any
// single gene decide everything, do the lab escapees (who bring the machine parts in from round 3 on) make
// their descendants too strong or too weak, and how varied are the bred mounts (`variety`: how many have a
// plain coat, stripes, a light colour, each recessive feature, or no feature at all besides ears)?
//
// The bred mounts come from whole games played at random: a table of players starts on random animals, and
// before each later round everybody breeds with another player's mount or a wild partner, as in the game
// (hidden traits only come back when two carriers meet, so it matters who breeds with whom). A gene counts
// for a mount when it shows: the duel does not read hidden copies.
import {
  resolveDuel,
  strikeOf,
  duelPoints,
  COUCH,
  breed,
  starter,
  wildPartners,
  SPECIES_KEYS,
  LAB,
  LAB_KEYS,
  LAB_ROUND,
  GENES,
} from '../public/shared/joust-model.js';
import { COAT_COLOURS, DOMINANCE, SHAPE_GENES } from '../public/shared/joust-genes.js';
import { rng } from '../src/engine/rng.js';

/** The most points one duel can give one side. */
const MAX_POINTS = 3;
/** The upper end of the seeds handed to the model. */
const SEED_RANGE = 1e9;
/** A gene counts as "a lot of it" above this value. */
const HIGH_GENE = 0.5;
/** A simulated game: this many players, rounds and wild partners per round (see JOUST in src/games/joust.js). */
const TABLE = { players: 6, rounds: 5, wild: 3 };
/** From round LAB_ROUND on one of the wild partners is a lab escapee; this share of the players takes it. */
const LAB_SHARE = 1 / 3;

/**
 * How a kind of player times the lance: `lead` is how long before the meet they mean to press (ms), and
 * `spread` how far off they are, either way, most of the time. Null never touches the phone. An average
 * player aims for the perfect moment and is a third of a second off as often as not: a mix of perfect, good,
 * late and early strikes.
 * @type {Record<string, { lead: number, spread: number } | null>}
 */
export const SKILLS = {
  absent: null,
  average: { lead: COUCH.swingMs + 180, spread: 420 },
  perfect: { lead: COUCH.swingMs + 80, spread: 0 },
};
/** Any moment will do for the meet of a simulated duel, ms. */
const MEET = 100000;

/**
 * The strike of a player of this skill in one duel.
 * @param {ReturnType<typeof rng>} R
 * @param {string} skill  a key of SKILLS
 */
export function strikeFor(R, skill) {
  const timing = SKILLS[skill];
  if (!timing) return strikeOf([], MEET);
  // the sum of three even draws: near the middle most of the time
  const off = ((R.range(-1, 1) + R.range(-1, 1) + R.range(-1, 1)) / 2) * timing.spread;
  return strikeOf([[MEET - timing.lead + off, 1]], MEET);
}

/**
 * The share of the possible points that side a wins over n duels, as a percentage, when a has skill `a` and
 * b skill `b`. `mounts` picks the two starting animals of each duel.
 * @param {ReturnType<typeof rng>} R
 * @param {number} n
 * @param {string} a
 * @param {string} b
 * @param {() => [string, string]} mounts
 */
function shareOf(R, n, a, b, mounts) {
  let won = 0;
  for (let i = 0; i < n; i++) {
    const [first, second] = mounts();
    const skill = { a: strikeFor(R, a), b: strikeFor(R, b) };
    won += duelPoints(
      resolveDuel(starter(first), starter(second), R.int(SEED_RANGE), [], [], skill).outcome,
    )[0];
  }
  return +((won / (n * MAX_POINTS)) * 100).toFixed(1);
}

/**
 * How much timing moves a duel: the share of the points the first player wins, in percent.
 * @param {number} [n]
 * @param {number} [seed]
 */
export function skillEffect(n = 6000, seed = 11) {
  const R = rng(seed);
  /** @returns {[string, string]} */
  const any = () => [R.pick(SPECIES_KEYS), R.pick(SPECIES_KEYS)];
  /** @returns {[string, string]} */
  const same = () => {
    const species = R.pick(SPECIES_KEYS);
    return [species, species];
  };
  return {
    'average vs average, any animals': shareOf(R, n, 'average', 'average', any),
    'perfect vs absent, any animals': shareOf(R, n, 'perfect', 'absent', any),
    'perfect vs average, any animals': shareOf(R, n, 'perfect', 'average', any),
    'average vs absent, any animals': shareOf(R, n, 'average', 'absent', any),
    'perfect vs absent, same animal': shareOf(R, n, 'perfect', 'absent', same),
    'absent vs absent, snail on moose': shareOf(R, n, 'absent', 'absent', () => ['snail', 'moose']),
    'perfect vs absent, snail on moose': shareOf(R, n, 'perfect', 'absent', () => ['snail', 'moose']),
    'perfect vs absent, moose on snail': shareOf(R, n, 'perfect', 'absent', () => ['moose', 'snail']),
  };
}

/** The light coat colours: the recessive end of the palette. */
const LIGHT_COLOURS = ['gold', 'pink', 'silver', 'cream', 'white'];
/** Every feature, machine parts too, other than ears, which nearly every animal has. */
const FEATURES = GENES.filter((gene) => !SHAPE_GENES.includes(gene) && gene !== 'ears');

/**
 * What a bred mount adds to the variety count: one for every line it belongs to.
 * @param {Record<string, number>} count
 * @param {object} genome
 */
function countVariety(count, genome) {
  /** @param {string} line @param {boolean} yes */
  const add = (line, yes) => {
    count[line] = (count[line] || 0) + (yes ? 1 : 0);
  };
  add('mounts', true);
  add('plain coat', genome.coat === 'plain');
  add('stripes', genome.coat === 'stripe');
  for (const colour of LIGHT_COLOURS) add(colour, genome.c1 === COAT_COLOURS[colour]);
  for (const gene of DOMINANCE.recessive) add(gene, genome[gene] > 0);
  add('no feature', !FEATURES.some((gene) => genome[gene] > 0));
}

/** Add what one side won in one duel to a tally of { won, possible } by key. */
function record(tally, key, won) {
  const row = (tally[key] ||= { won: 0, possible: 0 });
  row.won += won;
  row.possible += MAX_POINTS;
}

/** A tally as percentages of the possible points, one decimal. */
function percentages(tally) {
  return Object.fromEntries(
    Object.entries(tally).map(([key, row]) => [key, +((row.won / row.possible) * 100).toFixed(1)]),
  );
}

/**
 * One game at a random table: the mounts that meet in each round after the first, as pairs. Every mount comes
 * with the names of the lab escapees among its ancestors. Every bred mount is counted in `variety`.
 * @param {ReturnType<typeof rng>} R
 * @param {Record<string, number>} variety
 * @returns {{ genome: object, labs: Set<string> }[][]}
 */
function tableDuels(R, variety) {
  let herd = Array.from({ length: TABLE.players }, () => ({
    genome: starter(R.pick(SPECIES_KEYS)),
    labs: new Set(),
  }));
  const duels = [];
  for (let round = 2; round <= TABLE.rounds; round++) {
    const mounts = herd.map((rider) => rider.genome);
    const wild = wildPartners(R, round, TABLE.wild, mounts).map((genome) => ({
      genome,
      labs: new Set(LAB_KEYS.filter((key) => LAB[key].name === genome.name)),
    }));
    const escapee = round >= LAB_ROUND ? wild.pop() : null;
    // everybody breeds with this round's parents: the lab escapee, another player's mount or a wild animal
    herd = herd.map((mine) => {
      const others = [...herd.filter((other) => other !== mine), ...wild];
      const partner = escapee && R.chance(LAB_SHARE) ? escapee : R.pick(others);
      return {
        genome: breed(mine.genome, partner.genome, R.int(SEED_RANGE)),
        labs: new Set([...mine.labs, ...partner.labs]),
      };
    });
    for (const rider of herd) countVariety(variety, rider.genome);
    // and then meets somebody at random
    const order = [...herd];
    for (let i = order.length - 1; i > 0; i--) {
      const j = R.int(i + 1);
      [order[i], order[j]] = [order[j], order[i]];
    }
    for (let i = 0; i + 1 < order.length; i += 2) duels.push([order[i], order[i + 1]]);
  }
  return duels;
}

/**
 * Play n duels between starting animals and n between bred mounts. Returns percentages: `outcome` how duels
 * end, `starter` the share of the possible points each starting animal wins, `gene` the same for mounts that
 * show a lot of each gene, `lab` the same for mounts with each lab escapee among their ancestors;
 * `samples`: how many mounts each line of `gene` and `lab` was counted over; and `variety`: the share of the
 * bred mounts with a plain coat, with stripes, of each light colour, showing each recessive feature, and
 * showing no feature besides ears.
 *
 * Every duel is played by two players of skill `skill` (a key of SKILLS, or 'plain' for no timing at all).
 */
export function survey(n = 20000, seed = 7, skill = 'average') {
  const R = rng(seed);
  // the timing has random numbers of its own, so that the duels are the same whatever the skill
  const T = rng(seed + 1);
  const timed = () => (skill === 'plain' ? {} : { a: strikeFor(T, skill), b: strikeFor(T, skill) });
  const outcome = {};

  // round 1: starters against each other
  const bySpecies = {};
  for (let i = 0; i < n; i++) {
    const a = R.pick(SPECIES_KEYS);
    const b = R.pick(SPECIES_KEYS);
    const result = resolveDuel(starter(a), starter(b), R.int(SEED_RANGE), [], [], timed());
    const points = duelPoints(result.outcome);
    outcome[result.outcome] = (outcome[result.outcome] || 0) + 100 / n;
    record(bySpecies, a, points[0]);
    record(bySpecies, b, points[1]);
  }

  // later rounds: for every gene, the score of the mounts that show a lot of it; for every lab escapee, of
  // its descendants
  const byGene = {};
  const byLab = {};
  /** @type {Record<string, number>} */
  const variety = {};
  let played = 0;
  while (played < n) {
    for (const sides of tableDuels(R, variety)) {
      const duel = resolveDuel(sides[0].genome, sides[1].genome, R.int(SEED_RANGE), [], [], timed());
      const points = duelPoints(duel.outcome);
      played++;
      sides.forEach(({ genome, labs }, side) => {
        for (const gene of GENES) {
          if (genome[gene] > HIGH_GENE) record(byGene, gene, points[side]);
        }
        for (const lab of labs) record(byLab, lab, points[side]);
      });
    }
  }

  for (const key of Object.keys(outcome)) outcome[key] = +outcome[key].toFixed(1);
  const samples = Object.fromEntries(
    Object.entries({ ...byGene, ...byLab }).map(([key, row]) => [key, row.possible / MAX_POINTS]),
  );
  return {
    outcome,
    starter: percentages(bySpecies),
    gene: percentages(byGene),
    lab: percentages(byLab),
    samples,
    variety: Object.fromEntries(
      Object.entries(variety)
        .filter(([line]) => line !== 'mounts')
        .map(([line, count]) => [line, +((count / variety.mounts) * 100).toFixed(1)]),
    ),
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const report = survey();
  const range = (shares) => [Math.min(...Object.values(shares)), Math.max(...Object.values(shares))];
  console.log(JSON.stringify({ ...report, skill: skillEffect() }, null, 1));
  console.log('at average skill: starters', range(report.starter).join('% to ') + '%');
  console.log('at average skill: genes', range(report.gene).join('% to ') + '%');
}
