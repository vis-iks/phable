// Balance report for Tiny Joust.   node tools/joust-sim.mjs
// Two questions: do the starting animals each win a fair share, and after a few rounds of random breeding does any single gene decide everything?
import { resolveDuel, duelPoints, breed, starter, SPECIES_KEYS, GENES } from '../public/shared/joust-model.js';
import { rng } from '../src/engine/rng.js';

export function survey(n = 20000, seed = 7) {
  const R = rng(seed), out = { outcome: {}, starter: {}, gene: {} }, tally = {}, hi = {};
  const bump = (o, k, w) => { const r = (o[k] ||= { w: 0, p: 0 }); r.w += w; r.p += 3; };
  const pct = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, +((v.w / v.p) * 100).toFixed(1)]));
  for (let i = 0; i < n; i++) {                                    // round 1: starters against each other
    const a = R.pick(SPECIES_KEYS), b = R.pick(SPECIES_KEYS), r = resolveDuel(starter(a), starter(b), R.int(1e9)), pts = duelPoints(r.outcome);
    out.outcome[r.outcome] = (out.outcome[r.outcome] || 0) + 100 / n; bump(tally, a, pts[0]); bump(tally, b, pts[1]);
  }
  out.starter = pct(tally);
  const wildChild = () => { let g = starter(R.pick(SPECIES_KEYS)); for (let k = 1 + R.int(4); k > 0; k--) g = breed(g, starter(R.pick(SPECIES_KEYS)), R.int(1e9)); return g; };
  for (let i = 0; i < n; i++) {                                    // later rounds: mongrels; score of the half with the gene above 0.5
    const a = wildChild(), b = wildChild(), pts = duelPoints(resolveDuel(a, b, R.int(1e9)).outcome);
    for (const k of GENES) { if (a[k] > 0.5) bump(hi, k, pts[0]); if (b[k] > 0.5) bump(hi, k, pts[1]); }
  }
  out.gene = pct(hi);
  for (const k of Object.keys(out.outcome)) out.outcome[k] = +out.outcome[k].toFixed(1);
  return out;
}
if (import.meta.url === `file://${process.argv[1]}`) console.log(JSON.stringify(survey(), null, 1));
