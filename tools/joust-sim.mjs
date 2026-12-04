// Balance report for Tiny Joust.   node tools/joust-sim.mjs
// Two questions: do the starting animals each win a fair share, and after a few rounds of random breeding does
// any single gene decide everything?
import {
  resolveDuel,
  duelPoints,
  breed,
  starter,
  SPECIES_KEYS,
  GENES,
} from '../public/shared/joust-model.js';
import { rng } from '../src/engine/rng.js';

/** The most points one duel can give one side. */
const MAX_POINTS = 3;
/** The upper end of the seeds handed to the model. */
const SEED_RANGE = 1e9;
/** A gene counts as "a lot of it" above this value. */
const HIGH_GENE = 0.5;
/** A mongrel is a starting animal crossed with up to this many others. */
const MAX_CROSSES = 4;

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
 * of each gene.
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

  // later rounds: mongrels. For every gene, the score of the mounts that have a lot of it
  const mongrel = () => {
    let genome = starter(R.pick(SPECIES_KEYS));
    for (let crosses = 1 + R.int(MAX_CROSSES); crosses > 0; crosses--) {
      genome = breed(genome, starter(R.pick(SPECIES_KEYS)), R.int(SEED_RANGE));
    }
    return genome;
  };
  const byGene = {};
  for (let i = 0; i < n; i++) {
    const a = mongrel();
    const b = mongrel();
    const points = duelPoints(resolveDuel(a, b, R.int(SEED_RANGE)).outcome);
    for (const gene of GENES) {
      if (a[gene] > HIGH_GENE) record(byGene, gene, points[0]);
      if (b[gene] > HIGH_GENE) record(byGene, gene, points[1]);
    }
  }

  for (const key of Object.keys(outcome)) outcome[key] = +outcome[key].toFixed(1);
  return { outcome, starter: percentages(bySpecies), gene: percentages(byGene) };
}

if (import.meta.url === `file://${process.argv[1]}`) console.log(JSON.stringify(survey(), null, 1));
