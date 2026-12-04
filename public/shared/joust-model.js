// Tiny Joust rules, shared by the server (authority) and the phones (animation and previews). Pure functions, no clocks.
//
// The knight and the lance never change. The mount does: everybody starts on a real animal, and before each later round you pick a
// partner for it (another player's mount or a wild animal) and ride the child. A mount is a genome: a handful of numbers 0..1 (legs,
// neck, horns, hop...) plus a few either/or parts (head, feet, tail). Its looks and its stats both follow from the genome.
//
// A duel runs on a 100-unit track: knight A starts at 0 riding right, knight B at 100 riding left. Everything is closed-form in t (seconds
// since the charge), so the server resolves the whole duel at once and the phones just play it back.
import { rng } from '../../src/engine/rng.js';

export const TRACK = 100;
export const LANCE = 12;                                             // lance length, units
export const BODY = 3;                                               // half a knight's width, units
export const PX = 3.2;                                               // art pixels per track unit (see games/joust.art.js)
export const SHOULDER = 2.6, TORSO = 2.2, TARGET = 2.4;              // the knight: lance height and target centre above the saddle, target half height
export const AIM_MAX = 14;                                           // degrees the knight can tip the lance to follow a taller or shorter opponent

/**
 * What a knight can buy between rounds with coins (you earn some every round, more for winning). Armour changes the duel; flair is for show,
 * except the banner: the crowd gives a point extra for every duel you win under it.
 */
export const GEAR = {
  helm:   { name: 'Helm', cost: 3, kind: 'armour', blurb: 'harder to unseat' },
  plate:  { name: 'Plate', cost: 5, kind: 'armour', blurb: 'every blow hurts less' },
  shield: { name: 'Shield', cost: 4, kind: 'armour', blurb: 'turns lances aside' },
  plume:  { name: 'Plume', cost: 1, kind: 'flair', blurb: 'looks splendid' },
  cape:   { name: 'Cape', cost: 2, kind: 'flair', blurb: 'looks splendid, flaps' },
  banner: { name: 'Banner', cost: 4, kind: 'flair', blurb: '+1 point per win' },
};
export const GEAR_KEYS = Object.keys(GEAR);
export const COINS = { start: 3, round: 2 };                        // coins at the start, and per round on top of the points you just scored
/** Whether a knight with these coins and this gear can buy `key`. */
export const canBuy = (coins, gear, key) => Object.hasOwn(GEAR, key) && !gear.includes(key) && coins >= GEAR[key].cost;

/** What a player can choose about their knight in the editor: each part is one of a short list. Looks only; the duel does not read it. */
export const LOOK = {
  helm: ['Flat top', 'Round', 'Pointed', 'Great helm'], visor: ['Slit', 'Bars', 'Open face'], crest: ['None', 'Ridge', 'Horns', 'Wings'],
  coat: ['Plain', 'Stripe', 'Cross', 'Halved'], build: ['Lean', 'Broad'], metal: ['Iron', 'Blackened', 'Bronze'],
};
export const LOOK_KEYS = Object.keys(LOOK);
/** A look from anywhere made safe: every part an index into its list. */
export const cleanLook = (l = {}) => Object.fromEntries(LOOK_KEYS.map((k) => [k, Number.isInteger(l?.[k]) && l[k] >= 0 && l[k] < LOOK[k].length ? l[k] : 0]));
/** Parse the wire form "part:index" (for example "visor:2"); null if it is not a real choice. */
export function parseLook(str) {
  const [k, v] = String(str).split(':'), i = Number(v);
  return Object.hasOwn(LOOK, k) && Number.isInteger(i) && i >= 0 && i < LOOK[k].length ? [k, i] : null;
}

/** Numeric genes, all 0..1. */
export const GENES = ['legs', 'neck', 'bulk', 'len', 'horns', 'hop', 'shell', 'wing', 'ears', 'nose', 'tusk', 'trunk', 'antler', 'spike', 'claw'];
/** Either/or genes and their values. */
export const PARTS = { head: ['beak', 'snout', 'muzzle', 'wide', 'stalk', 'point', 'jaw', 'plain', 'round'], feet: ['web', 'hoof', 'pad', 'crab'], tail: ['feather', 'curl', 'puff', 'stub', 'none', 'thick', 'long'], quad: [0, 1], build: ['round', 'box', 'cat', 'deer', 'bird', 'low'], coat: ['plain', 'belly', 'spots', 'patch', 'stripe', 'band', 'bare'] };

/** The animals everybody starts from (and the wild partners on offer). */
/** A species only lists what it has; every other gene is 0 and every other part the first of its list. */
const sp = (o) => ({ ...Object.fromEntries(GENES.map((k) => [k, 0])), quad: 0, coat: 'plain', build: 'round', ...o });
export const SPECIES = {
  goose: sp({ name: 'Goose', legs: 0.45, neck: 0.55, bulk: 0.3, len: 0.5, wing: 0.9, build: 'bird', head: 'beak', feet: 'web', tail: 'feather', c1: '#f7f1e3', c2: '#ffa53c' }),
  pig: sp({ name: 'Pig', legs: 0.14, bulk: 0.75, len: 0.6, ears: 0.6, build: 'box', head: 'snout', feet: 'hoof', tail: 'curl', quad: 1, c1: '#f0909e', c2: '#f7c4c4' }),
  llama: sp({ name: 'Llama', legs: 0.8, neck: 0.8, bulk: 0.45, len: 0.45, ears: 0.8, build: 'deer', head: 'muzzle', feet: 'hoof', tail: 'puff', quad: 1, c1: '#f0dcae', c2: '#fff3dc' }),
  snail: sp({ name: 'Snail', neck: 0.25, bulk: 0.15, len: 0.7, shell: 1, head: 'stalk', feet: 'pad', tail: 'none', c1: '#f0c98a', c2: '#e0703c' }),
  frog: sp({ name: 'Frog', legs: 0.2, bulk: 0.5, len: 0.25, hop: 1, head: 'wide', feet: 'pad', tail: 'none', quad: 1, coat: 'belly', c1: '#5fb85a', c2: '#f3e2a0' }),
  goat: sp({ name: 'Goat', legs: 0.5, neck: 0.3, bulk: 0.4, len: 0.4, horns: 0.85, hop: 0.15, ears: 0.5, build: 'deer', head: 'muzzle', feet: 'hoof', tail: 'stub', quad: 1, c1: '#d8d4d0', c2: '#fff3dc' }),
  giraffe: sp({ name: 'Giraffe', legs: 1, neck: 1, bulk: 0.35, len: 0.4, horns: 0.12, ears: 0.3, build: 'deer', head: 'muzzle', feet: 'hoof', tail: 'long', quad: 1, coat: 'patch', c1: '#f3d08a', c2: '#b8693c' }),
  rhino: sp({ name: 'Rhino', legs: 0.25, bulk: 1, len: 0.7, nose: 0.9, ears: 0.3, build: 'box', head: 'muzzle', feet: 'hoof', tail: 'stub', quad: 1, c1: '#9a98c4', c2: '#cfd0dc' }),
  tort: sp({ name: 'Tortoise', legs: 0.12, neck: 0.3, bulk: 0.5, len: 0.5, shell: 0.85, build: 'low', head: 'point', feet: 'pad', tail: 'stub', quad: 1, c1: '#8a5a48', c2: '#d9aa62' }),
  roo: sp({ name: 'Kangaroo', legs: 0.5, neck: 0.25, bulk: 0.4, len: 0.3, hop: 0.9, ears: 0.7, build: 'deer', head: 'point', feet: 'pad', tail: 'thick', coat: 'belly', c1: '#c98450', c2: '#f3dcae' }),
  ostrich: sp({ name: 'Ostrich', legs: 1, neck: 0.9, bulk: 0.4, len: 0.3, wing: 0.6, build: 'bird', head: 'beak', feet: 'pad', tail: 'feather', coat: 'bare', c1: '#3e3454', c2: '#f0cfa4' }),
  rabbit: sp({ name: 'Rabbit', legs: 0.2, bulk: 0.2, len: 0.2, hop: 0.7, ears: 1, head: 'point', feet: 'pad', tail: 'puff', quad: 1, coat: 'belly', c1: '#d9a070', c2: '#f7d8c4' }),
  eleph: sp({ name: 'Elephant', legs: 0.45, bulk: 1, len: 0.8, trunk: 1, tusk: 0.8, ears: 0.9, build: 'box', head: 'plain', feet: 'hoof', tail: 'long', quad: 1, c1: '#8f8cba', c2: '#ee8aa2' }),
  croc: sp({ name: 'Croc', legs: 0.1, bulk: 0.35, len: 1, spike: 0.35, build: 'low', head: 'jaw', feet: 'pad', tail: 'thick', quad: 1, coat: 'belly', c1: '#4fa056', c2: '#cfe08a' }),
  moose: sp({ name: 'Moose', legs: 0.9, neck: 0.35, bulk: 0.7, len: 0.6, antler: 1, ears: 0.4, build: 'deer', head: 'muzzle', feet: 'hoof', tail: 'stub', quad: 1, c1: '#8a5a40', c2: '#f6e3c0' }),
  hedge: sp({ name: 'Hedgehog', legs: 0.08, bulk: 0.3, len: 0.3, spike: 1, head: 'point', feet: 'pad', tail: 'none', quad: 1, coat: 'belly', c1: '#b8845a', c2: '#f3dcae' }),
  dachs: sp({ name: 'Dachshund', legs: 0.1, neck: 0.15, bulk: 0.2, len: 1, ears: 0.5, build: 'cat', head: 'point', feet: 'pad', tail: 'stub', quad: 1, c1: '#a8643c', c2: '#f6e3c0' }),
  crab: sp({ name: 'Crab', legs: 0.15, bulk: 0.5, len: 0.5, claw: 1, build: 'low', head: 'stalk', feet: 'crab', tail: 'none', quad: 1, c1: '#e8505c', c2: '#ffc4dc' }),
  bat: sp({ name: 'Bat', legs: 0.15, bulk: 0.15, len: 0.2, wing: 1, ears: 1, hop: 0.2, head: 'point', feet: 'pad', tail: 'none', c1: '#7a6a9c', c2: '#d3a8f5' }),
  chicken: sp({ name: 'Chicken', legs: 0.3, neck: 0.3, bulk: 0.3, len: 0.3, wing: 0.6, build: 'bird', head: 'beak', feet: 'web', tail: 'feather', c1: '#e8a45a', c2: '#e8505c' }),
  zebra: sp({ name: 'Zebra', legs: 0.75, neck: 0.4, bulk: 0.5, len: 0.5, ears: 0.4, build: 'deer', head: 'muzzle', feet: 'hoof', tail: 'long', quad: 1, coat: 'stripe', c1: '#f1ece4', c2: '#3e3454' }),
  leopard: sp({ name: 'Leopard', legs: 0.5, neck: 0.15, bulk: 0.4, len: 0.75, ears: 0.3, hop: 0.2, build: 'cat', head: 'round', feet: 'pad', tail: 'long', quad: 1, coat: 'spots', c1: '#e8b86a', c2: '#f6e3c0' }),
  tapir: sp({ name: 'Tapir', legs: 0.3, neck: 0.1, bulk: 0.7, len: 0.65, trunk: 0.25, ears: 0.3, build: 'box', head: 'plain', feet: 'hoof', tail: 'none', quad: 1, coat: 'band', c1: '#3a3048', c2: '#dcdcec' }),
};
export const SPECIES_KEYS = Object.keys(SPECIES);
export const START_CHOICES = 6;
export const starter = (key) => ({ ...SPECIES[Object.hasOwn(SPECIES, key) ? key : 'goose'], gen: 1 });

const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const r2 = (v) => Math.round(v * 100) / 100;
export function hashStr(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
const hexMix = (a, b, w) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * w + parseInt(b.slice(i, i + 2), 16) * (1 - w)).toString(16).padStart(2, '0')).join('');
/** "Goose" + "Llama" = "Goosma": the front of one name and the back of the other. */
export function blendName(a, b) {
  const cut = (s, front) => { const n = Math.max(2, Math.ceil(s.length / 2)); return front ? s.slice(0, n) : s.slice(-n); };
  const mix = (p, q) => { const s = (cut(p, true) + cut(q, false).toLowerCase()).replace(/(.)\1\1+/g, '$1$1').slice(0, 9); return s[0].toUpperCase() + s.slice(1); };
  const s = mix(a, b), taken = (n) => n === a || n === b || Object.values(SPECIES).some((sp) => sp.name === n);
  return !taken(s) ? s : !taken(mix(b, a)) ? mix(b, a) : (s.slice(0, 7) + 'ox');                // Goat + Goose must not come out as a plain Goose
}
/**
 * The child of two mounts. Every number lands somewhere between the parents and drifts a little; one gene per child jumps (that is where
 * horns on a goose come from). Either/or parts come from one parent or the other. Same parents and seed, same child.
 */
export function breed(a, b, seed = 1) {
  const R = rng(seed), c = { name: blendName(a.name, b.name), gen: Math.max(a.gen || 1, b.gen || 1) + 1 }, jump = R.pick(GENES);
  for (const k of GENES) {
    const w = R.range(0.15, 0.85); let v = a[k] * w + b[k] * (1 - w) + R.range(-0.07, 0.07);
    if (k === jump) v += R.chance(0.7) ? R.range(0.2, 0.4) : -R.range(0.2, 0.4);
    c[k] = r2(clamp(v));
  }
  for (const k of Object.keys(PARTS)) c[k] = R.chance(0.5) ? a[k] : b[k];
  c.c1 = hexMix(a.c1, b.c1, R.range(0.25, 0.75)); c.c2 = R.chance(0.5) ? a.c2 : b.c2;
  return c;
}
/** A genome from anywhere made safe: numbers clamped, parts from the lists. */
export function cleanGenome(g = {}) {
  const out = { name: String(g.name || 'Beast').slice(0, 9), gen: clamp(Math.round(g.gen) || 1, 1, 99) };
  for (const k of GENES) out[k] = r2(clamp(Number.isFinite(g[k]) ? g[k] : 0));
  for (const [k, list] of Object.entries(PARTS)) out[k] = list.includes(g[k]) ? g[k] : list[0];
  for (const k of ['c1', 'c2']) out[k] = /^#[0-9a-f]{6}$/i.test(g[k]) ? g[k] : '#cccccc';
  return out;
}

/** Shape of a mount in art pixels (x forward from the middle, y up from the ground). The art draws from this and the stats read the saddle height off it. */
export function geom(g) {
  const slug = g.legs < 0.06, leg = slug ? 0 : 1.5 + g.legs * 15, rb = 4.4 + g.bulk * 3.2, hl = 5 + g.len * 6, cy = slug ? rb * 0.72 : rb * 0.78 + leg;
  const seatX = -1 + g.shell * 5, seatY = cy + rb * (slug ? 0.62 : 0.86);
  // A long neck carries a small head high; with no neck the head is simply the front of the body (pig, frog). Hoppers sit up on their haunches.
  const t = clamp(g.neck / 0.3), sit = slug ? 0 : g.hop * 2.6, mix = (a, b) => a + (b - a) * t;
  const nl = 1.5 + g.neck * 21, nx = hl * 0.8 + 1, ny = cy + rb * 0.35 + sit * 0.6, hr = mix(rb * 0.84, 3.5 + g.bulk * 0.7);
  const hx = mix(hl * 0.8 + rb * 0.3, nx + 2 + nl * 0.33), hy = mix(cy + 0.9 + sit, ny + 1.5 + nl * 0.94);
  return { slug, leg, rb, hl, cy, seatX, seatY, nl, nx, ny, hx, hy, hr, sit, top: hy + hr + Math.max(g.horns * 7, g.antler * 10, g.nose * 5) + g.ears * 5 };
}
/** What a genome does on the track. h saddle height, vmax and acc speed, mass, stab how well a rider stays on, hop bounce, guard how much of a lance the neck takes, gore horn strength, armour shell. */
export function stats(g) {
  const m = geom(g), h = m.seatY / PX;
  const weapons = g.horns + g.nose + g.tusk + g.antler + g.claw;
  const vmax = clamp(22 + g.legs * 14 + g.wing * 5 + g.hop * 8 - g.bulk * 5 - g.shell * 9 - g.neck * 3 - weapons * 4 - g.spike * 1.5 - g.trunk, 9, 46);
  return {
    h: r2(h), head: r2(m.hy / PX), vmax: r2(vmax), acc: r2(vmax * 1.4), mass: r2(0.8 + g.bulk * 1.5 + g.shell * 1.1 + g.len * 0.4 + weapons * 0.25 + g.trunk * 0.2),
    stab: r2(0.85 + g.bulk * 0.25 + g.shell * 0.1 + g.len * 0.25 + g.hop * 0.05 + g.wing * 0.22 + (g.tail === 'thick' ? 0.08 : 0) + Math.max(0, 1 - h / 7) * 0.5), hop: r2(g.hop * 3),
    // a long neck, antlers and a trunk get in a lance's way; horns of every kind gore; shell and spikes are armour against horns
    guard: r2(Math.min(0.5, g.neck * 0.25 + g.antler * 0.12 + g.trunk * 0.1)), gore: r2(Math.min(1.3, g.horns + g.nose * 0.75 + g.tusk * 0.5 + g.antler * 0.5)), trip: r2(Math.min(1.2, g.claw + g.spike * 0.8)),
    armour: r2(Math.min(0.8, g.shell * 0.6 + g.spike * 0.25)),
  };
}
/** Six bars for the fitting room, each 0..1. */
export function bars(g) {
  const s = stats(g);
  return [['SPEED', (s.vmax - 9) / 37], ['HEIGHT', (s.h - 1.5) / 7], ['WEIGHT', (s.mass - 0.8) / 3.2], ['GRIP', (s.stab - 0.55) / 0.95], ['WEAPONS', Math.max(s.gore / 1.3, s.trip / 1.2)], ['HOP', g.hop]].map(([k, v]) => [k, clamp(v)]);
}

/** Distance covered t seconds after the charge starts. k = stats plus a phase for the hop. */
export function runX(k, t) {
  if (t <= 0) return 0;
  const ta = k.vmax / k.acc;
  let x = t < ta ? 0.5 * k.acc * t * t : 0.5 * k.acc * ta * ta + k.vmax * (t - ta);
  if (k.hop) x += k.hop * 0.8 * (Math.sin(t * 9 + (k.phase || 0)) - Math.sin(k.phase || 0));       // a hopper does not so much run as arrive
  return x;
}
export const runV = (k, t) => (runX(k, t + 0.01) - runX(k, Math.max(0, t - 0.01))) / 0.02;
export const trackX = (k, side, t) => (side === 'a' ? runX(k, t) : TRACK - runX(k, t));
/** How high the hop lifts the saddle at time t. */
export const hopY = (k, t) => (k.hop && t > 0 ? k.hop * Math.abs(Math.sin(t * 4.5 + (k.phase || 0) / 2)) : 0);
export const kitOf = (g, phase = 0) => ({ ...stats(g), phase });

export const KP = 0.42, KS = 42, KG = 0.1;                    // lance power, stability and horn scales (tuned with tools/joust-sim.mjs)
const rad = (d) => (d * Math.PI) / 180;

/**
 * Play a duel to its end. ga and gb are genomes. Returns when the knights meet (impactT), each side's aim (degrees), whether its lance
 * hit and how hard, whether its horns connected, who falls (with launch velocities), and the outcome: 'a' | 'b' (someone unseated),
 * 'tie' (both), 'clashA' | 'clashB' (nobody fell, the harder blow wins), 'pass' (nothing landed).
 */
export function resolveDuel(ga, gb, seed = 1, gearA = [], gearB = []) {
  const R = rng(seed), ka = kitOf(ga, r2(R.range(0, 6.28))), kb = kitOf(gb, r2(R.range(0, 6.28)));
  const armour = (k, gear) => { k.shield = gear.includes('shield') ? 0.85 : 1; k.plate = gear.includes('plate') ? 0.88 : 1; if (gear.includes('helm')) k.stab *= 1.1; };
  armour(ka, gearA); armour(kb, gearB);
  const contact = (t) => runX(ka, t) + runX(kb, t) >= TRACK - 2 * BODY - LANCE;
  let t = 0; while (t < 16 && !contact(t)) t += 0.004;
  const va = Math.max(4, runV(ka, t)), vb = Math.max(4, runV(kb, t)), ya = ka.h + hopY(ka, t), yb = kb.h + hopY(kb, t), jitA = 0.65 + 0.7 * R(), jitB = 0.65 + 0.7 * R();
  const strike = (att, def, yAtt, yDef, vAtt, vDef) => {
    const close = vAtt + 0.45 * vDef;                                    // your own speed is most of your blow
    // the knight tips the lance toward where the opponent's saddle normally is; a hop at the wrong moment is what makes it miss
    const aim = clamp((Math.atan2(def.h + TORSO - att.h - SHOULDER, LANCE) * 180) / Math.PI, -AIM_MAX, AIM_MAX);
    const dh = att.h + (yAtt - att.h) * 0.4 + SHOULDER + LANCE * Math.sin(rad(aim)) + R.range(-1, 1) * 0.9 - (yDef + TORSO), edge = TARGET + 1.6, hit = Math.abs(dh) <= edge;
    const lance = hit ? KP * close ** 1.4 * att.mass ** 0.3 * (1 - 0.5 * Math.abs(dh) / edge) * (1 - def.guard) * (1 - def.armour * 0.55) * def.shield : 0;
    // horns only land when the head is at the height of the other knight: antlers pass over a dachshund, a crab cannot reach a giraffe's rider
    const reach = Math.abs(att.head + (yAtt - att.h) - (yDef + TORSO)) <= 3.6, horn = att.gore > 0.12 && reach ? KG * close ** 1.4 * att.mass ** 0.3 * att.gore * (1 - def.armour) : 0;
    const low = att.trip > 0.12 ? KG * close ** 1.4 * att.trip * (1 - def.armour * 0.5) : 0;             // claws and spikes go for the legs: no reach needed
    const slip = 1 - 0.4 * Math.max(0, 1 - def.mass / 1.9);                                                 // a small mount is a small target
    return { aim: Math.round(aim), hit, dh: Math.round(dh * 10) / 10, gored: horn + low > 0, power: r2((lance * slip + horn + low) * def.plate) };
  };
  const sa = strike(ka, kb, ya, yb, va, vb), sb = strike(kb, ka, yb, ya, vb, va);                 // sa: a's blow on b
  const stabA = KS * ka.stab * ka.mass ** 0.25 * jitA, stabB = KS * kb.stab * kb.mass ** 0.25 * jitB;
  // both blows land at once; when both would unseat, the clearly harder one wins and the other knight hangs on
  const ra0 = sa.power / stabB, rb0 = sb.power / stabA, bFalls = ra0 > 1 && ra0 >= rb0 * 0.9, aFalls = rb0 > 1 && rb0 >= ra0 * 0.9;
  const launch = (power, stab, dir) => ({ vx: dir * Math.round(12 + 0.9 * (power - stab) + 0.35 * power), vy: Math.round(16 + 0.5 * power), spin: dir * (4 + (power % 3)) });
  let outcome;
  if (aFalls && bFalls) outcome = 'tie'; else if (bFalls) outcome = 'a'; else if (aFalls) outcome = 'b';
  else if (!sa.power && !sb.power) outcome = 'pass';
  else { const ra = sa.power / stabB, rb = sb.power / stabA; outcome = Math.abs(ra - rb) < 0.03 ? 'pass' : ra > rb ? 'clashA' : 'clashB'; }
  return {
    impactT: Math.round(t * 1000) / 1000, seed, phases: { a: ka.phase, b: kb.phase },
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

// ------------------------------------------------------------------ choosing (the same code runs on the phone for the preview and on the server for real)
/**
 * What player `me` can pick this round, from the public state s = { round, seed, players, mounts, wild }.
 * Round 1: the starting animals. Later: keep your mount, or breed it with another player's mount or a wild animal. key is what goes over the wire.
 */
export function options(s, me) {
  if (s.round <= 1) {                                                // six of the animals, a different hand for everyone
    const R = rng(hashStr(`${s.seed}|${me}`)), pool = [...SPECIES_KEYS], hand = [];
    while (hand.length < START_CHOICES && pool.length) hand.push(pool.splice(R.int(pool.length), 1)[0]);
    return hand.map((k) => ({ key: k, label: SPECIES[k].name, g: starter(k), child: starter(k) }));
  }
  const mine = s.mounts[me], out = [{ key: 'x', label: 'Keep', g: null, child: mine }];
  const add = (key, label, g, color) => out.push({ key, label, g, color, child: breed(mine, g, hashStr(`${s.seed}|${me}|${key}`)) });
  s.players.forEach((p, i) => { if (p.id !== me && s.mounts[p.id]) add('p' + i, p.name, s.mounts[p.id], p.color); });
  (s.wild || []).forEach((g, i) => add('w' + i, (g.gen || 1) > 1 ? g.name : 'Wild ' + g.name, g));
  return out.slice(0, 9);
}
/** The mount `me` rides after picking `key` (unknown key: no change). */
export function chosen(s, me, key) {
  const o = options(s, me).find((q) => q.key === key);
  return o ? o.child : s.mounts[me];
}
