// Balance report for Tiny Joust: random kits against each other, win rates per mount / stance / speed.   node tools/joust-sim.mjs
import { resolveDuel, MOUNT_KEYS, STANCE_KEYS, ANGLE, cleanKit } from '../public/shared/joust-model.js';
import { rng } from '../src/engine/rng.js';

export function survey(n = 20000, seed = 7) {
  const R = rng(seed), rows = { outcome: {}, mount: {}, stance: {}, speed: {}, angle: {} };
  const bump = (g, k, w, p) => { const r = ((rows[g][k] ||= { w: 0, p: 0 })); r.w += w; r.p += p; };
  const randKit = () => cleanKit({ mount: R.pick(MOUNT_KEYS), stance: R.pick(STANCE_KEYS), angle: R.range(ANGLE.min, ANGLE.max), speed: 1 + R.int(5) });
  for (let i = 0; i < n; i++) {
    const a = randKit(), b = randKit(), r = resolveDuel(a, b, R.int(1e9));
    rows.outcome[r.outcome] = (rows.outcome[r.outcome] || 0) + 1;
    const pts = { a: [3, 0], b: [0, 3], tie: [1, 1], pass: [1, 1], clashA: [2, 0], clashB: [0, 2] }[r.outcome];
    for (const [k, p] of [[a, pts[0]], [b, pts[1]]]) { bump('mount', k.mount, p, 3); bump('stance', k.stance, p, 3); bump('speed', k.speed, p, 3); bump('angle', Math.round(k.angle / 14) * 14, p, 3); }
  }
  const pct = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' ? +(v / n * 100).toFixed(1) : +(v.w / v.p * 100).toFixed(1)]));
  return { outcome: pct(rows.outcome), mount: pct(rows.mount), stance: pct(rows.stance), speed: pct(rows.speed), angle: pct(rows.angle) };
}
if (import.meta.url === `file://${process.argv[1]}`) console.log(JSON.stringify(survey(), null, 1));
