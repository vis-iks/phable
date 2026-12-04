// Balance report for Tiny Joust.   node tools/joust-sim.mjs
// Three questions: do the starting animals each win a fair share, after a few rounds of random breeding does
// any single gene decide everything, and do the lab escapees (who bring the machine parts in from round 3 on)
// make their descendants too strong or too weak?
import {
  resolveDuel,
  duelPoints,
  breed,
  starter,
  SPECIES_KEYS,
  LAB_KEYS,
  LAB_ROUND,
  GENES,
} from '../public/shared/joust-model.js';
import { rng } from '../src/engine/rng.js';

/** The most points one duel can give one side. */
const MAX_POINTS = 3;
/** The upper end of the seeds handed to the model. */
const SEED_RANGE = 1e9;
/** A gene counts as "a lot of it" above this value. */
const HIGH_GENE = 0.5;
/** A mongrel is a starting animal crossed with up to this many others: one cross per round after the first. */
const MAX_CROSSES = 4;
/** From round LAB_ROUND on one of the three wild partners is a lab escapee; this share of the players takes it. */
const LAB_SHARE = 1 / 3;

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
 * Play n duels between starting animals and n between mongrels. Returns percentages: `outcome` how duels end,
 * `starter` the share of the possible points each starting animal wins, `gene` the same for mounts with a lot
 * of each gene, `lab` the same for mounts with each lab escapee among their ancestors.
 */
export function survey(n = 20000, seed = 7) {
  const R = rng(seed);
  const outcome = {};

  // round 1: starters against each other
  const bySpecies = {};
  for (let i = 0; i < n; i++) {
    const a = R.pick(SPECIES_KEYS);
    const b = R.pick(SPECIES_KEYS);
    const result = resolveDuel(starter(a), starter(b), R.int(SEED_RANGE));
    const points = duelPoints(result.outcome);
    outcome[result.outcome] = (outcome[result.outcome] || 0) + 100 / n;
    record(bySpecies, a, points[0]);
    record(bySpecies, b, points[1]);
  }

  // later rounds: mongrels, as they would be after round 2, 3, 4 or 5. The cross made before round `round` can
  // be with a lab escapee once that round has one on offer. Returns the mount and the lab escapees in its line.
  const mongrel = () => {
    let genome = starter(R.pick(SPECIES_KEYS));
    const labs = new Set();
    const lastRound = 2 + R.int(MAX_CROSSES);
    for (let round = 2; round <= lastRound; round++) {
      const fromLab = round >= LAB_ROUND && R.chance(LAB_SHARE);
      const partner = R.pick(fromLab ? LAB_KEYS : SPECIES_KEYS);
      if (fromLab) labs.add(partner);
      genome = breed(genome, starter(partner), R.int(SEED_RANGE));
    }
    return { genome, labs };
  };
  // for every gene, the score of the mounts that have a lot of it; for every lab escapee, of its descendants
  const byGene = {};
  const byLab = {};
  for (let i = 0; i < n; i++) {
    const sides = [mongrel(), mongrel()];
    const points = duelPoints(resolveDuel(sides[0].genome, sides[1].genome, R.int(SEED_RANGE)).outcome);
    sides.forEach(({ genome, labs }, side) => {
      for (const gene of GENES) {
        if (genome[gene] > HIGH_GENE) record(byGene, gene, points[side]);
      }
      for (const lab of labs) record(byLab, lab, points[side]);
    });
  }

  for (const key of Object.keys(outcome)) outcome[key] = +outcome[key].toFixed(1);
  return { outcome, starter: percentages(bySpecies), gene: percentages(byGene), lab: percentages(byLab) };
}

if (import.meta.url === `file://${process.argv[1]}`) console.log(JSON.stringify(survey(), null, 1));
