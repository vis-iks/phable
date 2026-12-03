// Tiny Joust rules, shared by the server (authority) and the phones (animation). Pure functions, no clocks.
// A duel runs on a 100-unit track: knight A starts at 0 riding right, knight B at 100 riding left. Everything is closed-form in t (seconds
// since the charge), so the server resolves the whole duel the moment both knights are locked in and the phones just play it back.
import { rng } from '../../src/engine/rng.js';

export const TRACK = 100;
export const LANCE = 12;                                             // lance length, units
export const BODY = 3;                                               // half a knight's width, units

/** Mounts. h = saddle height, vmax = top speed (units/s), acc = how quickly it gets there, mass, stab = how well it keeps a rider on. */
export const MOUNTS = {
  goose: { id: 'goose', name: 'Goose', h: 6, vmax: 40, acc: 55, mass: 1.0, stab: 0.9, blurb: 'fast, tall, flappy' },
  pig:   { id: 'pig',   name: 'Pig',   h: 3.5, vmax: 27, acc: 40, mass: 2.0, stab: 1.1, blurb: 'heavy, low, stubborn' },
  llama: { id: 'llama', name: 'Llama', h: 7.5, vmax: 34, acc: 45, mass: 1.4, stab: 1.0, blurb: 'very tall, very smug' },
  snail: { id: 'snail', name: 'Snail', h: 2, vmax: 11, acc: 14, mass: 3.0, stab: 1.35, blurb: 'slow. enormous. shell.' },
  frog:  { id: 'frog',  name: 'Frog',  h: 4, vmax: 33, acc: 60, mass: 1.2, stab: 0.95, hop: 2.6, blurb: 'arrives in lurches' },
};
export const MOUNT_KEYS = Object.keys(MOUNTS);
/** Stances. power = hit multiplier, stab = how hard you are to unseat, shoulder = lance height above the saddle, torso = where the target sits, w = target half height. */
export const STANCES = {
  lean: { id: 'lean', name: 'Lean', power: 1.25, stab: 0.7, shoulder: 1.8, torso: 1.3, w: 2.0 },
  up:   { id: 'up',   name: 'Upright', power: 1.0, stab: 1.0, shoulder: 3.0, torso: 2.4, w: 2.4 },
  duck: { id: 'duck', name: 'Duck', power: 0.75, stab: 1.35, shoulder: 1.0, torso: 0.9, w: 1.3 },
};
export const STANCE_KEYS = Object.keys(STANCES);
export const ANGLE = { min: -35, max: 35 };                          // degrees; 0 = level
export const SPEED_FACTOR = [0.6, 0.75, 0.9, 1.05, 1.2];            // speed setting 1..5
export const KP = 0.02, KS = 42;                                  // power and stability scales (tuned with tools/joust-sim.mjs)

export const DEFAULT_KIT = { mount: 'goose', stance: 'up', angle: 0, speed: 3 };
/** A kit from untrusted input: unknown names fall back, numbers are clamped. */
export function cleanKit(k = {}) {
  const num = (v, lo, hi, d) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);
  return {
    mount: Object.hasOwn(MOUNTS, k.mount) ? k.mount : DEFAULT_KIT.mount,
    stance: Object.hasOwn(STANCES, k.stance) ? k.stance : DEFAULT_KIT.stance,
    angle: Math.round(num(k.angle, ANGLE.min, ANGLE.max, 0)),
    speed: Math.round(num(k.speed, 1, 5, 3)),
  };
}
/** u in 0..1 from a slider <-> the setting. */
export const angleFromU = (u) => Math.round(ANGLE.min + Math.max(0, Math.min(1, u)) * (ANGLE.max - ANGLE.min));
export const speedFromU = (u) => 1 + Math.min(4, Math.floor(Math.max(0, Math.min(1, u)) * 5));

/** Distance a knight has covered t seconds after the charge starts. */
export function runX(k, t) {
  if (t <= 0) return 0;
  const m = MOUNTS[k.mount], vmax = m.vmax * SPEED_FACTOR[k.speed - 1], ta = vmax / m.acc;
  let x = t < ta ? 0.5 * m.acc * t * t : 0.5 * m.acc * ta * ta + vmax * (t - ta);
  if (m.hop) x += m.hop * (Math.sin(t * 9 + (k.phase || 0)) - Math.sin(k.phase || 0));         // the frog does not so much run as arrive
  return x;
}
export const runV = (k, t) => (runX(k, t + 0.01) - runX(k, Math.max(0, t - 0.01))) / (t < 0.01 ? 0.02 : 0.02);
/** Track position (0..100, left to right) of the knight on side 'a' (from the left) or 'b' (from the right). */
export const trackX = (k, side, t) => (side === 'a' ? runX(k, t) : TRACK - runX(k, t));

const rad = (d) => (d * Math.PI) / 180;
/** Lance tip height above the ground, for a knight with this kit. */
export const tipHeight = (k) => MOUNTS[k.mount].h + STANCES[k.stance].shoulder + LANCE * Math.sin(rad(k.angle));
export const torsoHeight = (k) => MOUNTS[k.mount].h + STANCES[k.stance].torso;
export const reach = (k) => LANCE * Math.cos(rad(k.angle));

/**
 * Play a duel to its end. a and b are cleaned kits. Returns when the lances meet (impactT, seconds after the charge), who hit whom and how
 * hard, who falls (with launch velocities in track units/s), and the outcome: 'a' | 'b' (someone unseated), 'tie' (both did),
 * 'clashA' | 'clashB' (nobody fell, the harder hit wins), 'pass' (both missed, or equal clash).
 */
export function resolveDuel(a, b, seed = 1) {
  const R = rng(seed), ka = { ...a, phase: R.range(0, 6.28) }, kb = { ...b, phase: R.range(0, 6.28) };
  const contact = (t) => runX(ka, t) + runX(kb, t) >= TRACK - 2 * BODY - Math.max(reach(ka), reach(kb));
  let t = 0; while (t < 14 && !contact(t)) t += 0.004;
  const vA = runV(ka, t), vB = runV(kb, t), wobA = R.range(-1, 1) * 0.35 * a.speed, wobB = R.range(-1, 1) * 0.35 * b.speed, jitA = 0.85 + 0.3 * R(), jitB = 0.85 + 0.3 * R();
  const strike = (att, def, vAtt, wob) => {
    const sd = STANCES[def.stance], dh = tipHeight(att) + wob - torsoHeight(def), edge = sd.w + 2.2, hit = Math.abs(dh) <= edge;
    if (!hit) return { hit: false, dh: Math.round(dh * 10) / 10, power: 0 };
    const acc = 1 - 0.5 * (Math.abs(dh) / edge), m = MOUNTS[att.mount];
    const power = KP * (vA + vB) ** 2 * Math.sqrt(m.mass) * acc * STANCES[att.stance].power * Math.max(0.4, Math.cos(rad(att.angle)));
    return { hit: true, dh: Math.round(dh * 10) / 10, power: Math.round(power * 100) / 100 };
  };
  const sa = strike(ka, kb, vA, wobA), sb = strike(kb, ka, vB, wobB);                 // sa: a's lance on b
  const stabA = KS * STANCES[a.stance].stab * MOUNTS[a.mount].stab * jitA, stabB = KS * STANCES[b.stance].stab * MOUNTS[b.mount].stab * jitB;
  const bFalls = sa.hit && sa.power > stabB, aFalls = sb.hit && sb.power > stabA;
  const launch = (power, stab, dir) => ({ vx: dir * Math.round(12 + 0.9 * (power - stab) + 0.35 * power), vy: Math.round(16 + 0.5 * power), spin: dir * (4 + (power % 3)) });
  let outcome;
  if (aFalls && bFalls) outcome = 'tie'; else if (bFalls) outcome = 'a'; else if (aFalls) outcome = 'b';
  else if (!sa.hit && !sb.hit) outcome = 'pass';
  else { const ra = sa.hit ? sa.power / stabB : 0, rb = sb.hit ? sb.power / stabA : 0; outcome = Math.abs(ra - rb) < 0.03 ? 'pass' : ra > rb ? 'clashA' : 'clashB'; }
  return {
    impactT: Math.round(t * 1000) / 1000, seed, phases: { a: Math.round(ka.phase * 100) / 100, b: Math.round(kb.phase * 100) / 100 },
    a: { ...sa, stab: Math.round(stabA * 10) / 10, falls: aFalls, fly: aFalls ? launch(sb.power, stabA, -1) : null },
    b: { ...sb, stab: Math.round(stabB * 10) / 10, falls: bFalls, fly: bFalls ? launch(sa.power, stabB, 1) : null },
    outcome,
  };
}

/** Points for one duel: [a, b]. Falling loses, a clean win is 3, a clash win 2, everything else (tie, double miss) 1 each. */
export function duelPoints(outcome) {
  return { a: [3, 0], b: [0, 3], tie: [1, 1], pass: [1, 1], clashA: [2, 0], clashB: [0, 2] }[outcome];
}
export const BYE_POINTS = 2;

/** Pair players for a round (circle method: everyone meets someone new each round while that is possible). An odd one out gets a bye (b = null). */
export function pairings(ids, round) {
  const list = [...ids]; if (list.length % 2) list.push(null);
  const n = list.length, rot = round % Math.max(1, n - 1), arr = [list[0], ...list.slice(1).map((_, i) => list[1 + ((i + rot) % (n - 1))])];
  const out = [];
  for (let i = 0; i < n / 2; i++) { const x = arr[i], y = arr[n - 1 - i]; out.push(x === null ? { a: y, b: null } : { a: x, b: y }); }
  return out;
}
