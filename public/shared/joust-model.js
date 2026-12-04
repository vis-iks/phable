// @ts-check
// Tiny Joust rules, shared by the server (authority) and the phones (animation and previews). Pure functions, no clocks.
//
// The knight and the lance never change. The mount does: everybody starts on a real animal, and before each
// later round you pick a partner for it (another player's mount or a wild animal) and ride the child. A mount
// is a genome: a handful of numbers 0..1 (legs, neck, horns, hop...) plus a few either/or parts (head, feet,
// tail). Its looks and its stats both follow from the genome.
//
// A duel runs on a 100-unit track: knight A starts at 0 riding right, knight B at 100 riding left. Everything
// is closed-form in t (seconds since the charge), so the server resolves the whole duel at once and the phones
// just play it back.
//
// The shapes of the data (Genome, Stats, DuelResult...) are described in joust-types.js.
import { rng } from '../../src/engine/rng.js';

/** @typedef {import('./joust-types.js').GeneKey} GeneKey */
/** @typedef {import('./joust-types.js').Parts} Parts */
/** @typedef {import('./joust-types.js').PartKey} PartKey */
/** @typedef {import('./joust-types.js').Species} Species */
/** @typedef {import('./joust-types.js').Genome} Genome */
/** @typedef {import('./joust-types.js').Geometry} Geometry */
/** @typedef {import('./joust-types.js').Stats} Stats */
/** @typedef {import('./joust-types.js').Kit} Kit */
/** @typedef {import('./joust-types.js').GearKey} GearKey */
/** @typedef {import('./joust-types.js').GearItem} GearItem */
/** @typedef {import('./joust-types.js').LookKey} LookKey */
/** @typedef {import('./joust-types.js').Look} Look */
/** @typedef {import('./joust-types.js').Side} Side */
/** @typedef {import('./joust-types.js').Outcome} Outcome */
/** @typedef {import('./joust-types.js').Launch} Launch */
/** @typedef {import('./joust-types.js').DuelSide} DuelSide */
/** @typedef {import('./joust-types.js').DuelResult} DuelResult */
/** @typedef {import('./joust-types.js').Pairing} Pairing */
/** @typedef {import('./joust-types.js').ChoiceState} ChoiceState */
/** @typedef {import('./joust-types.js').Option} Option */

/** Length of the track, units. */
export const TRACK = 100;
/** Lance length, units. */
export const LANCE = 12;
/** Half a knight's width, units. */
export const BODY = 3;
/** Art pixels per track unit (see games/joust.art.js). */
export const PX = 3.2;
/** The knight: how high above the saddle the lance is held, */
export const SHOULDER = 2.6;
/** how high above the saddle the middle of the target is, */
export const TORSO = 2.2;
/** and half the height of the target. */
export const TARGET = 2.4;
/** Degrees the knight can tip the lance to follow a taller or shorter opponent. */
export const AIM_MAX = 14;

// ------------------------------------------------------------------ the knight: gear and looks
/**
 * What a knight can buy between rounds with coins (you earn some every round, more for winning). Armour
 * changes the duel; flair is for show, except the pennant on the lance (its key is still `banner`, as saved
 * games know it): the crowd gives a point extra for every duel you win under it.
 * @type {Record<GearKey, GearItem>}
 */
export const GEAR = {
  helm: { name: 'Helm', cost: 3, kind: 'armour', blurb: 'harder to unseat' },
  plate: { name: 'Plate', cost: 5, kind: 'armour', blurb: 'every blow hurts less' },
  shield: { name: 'Shield', cost: 4, kind: 'armour', blurb: 'turns lances aside' },
  plume: { name: 'Plume', cost: 1, kind: 'flair', blurb: 'looks splendid' },
  cape: { name: 'Cape', cost: 2, kind: 'flair', blurb: 'looks splendid, flaps' },
  banner: { name: 'Pennant', cost: 4, kind: 'flair', blurb: '+1 point per win' },
};
/** Every item in the shop, in shop order. */
export const GEAR_KEYS = /** @type {GearKey[]} */ (Object.keys(GEAR));
/** Coins at the start, and per round on top of the points you just scored. */
export const COINS = { start: 3, round: 2 };

/**
 * Whether a knight with these coins and this gear can buy `key`. Tells the caller that key is a real GearKey.
 * @param {number} coins
 * @param {string[]} gear  what the knight already owns
 * @param {unknown} key  from the wire: may be anything
 * @returns {key is GearKey}
 */
export function canBuy(coins, gear, key) {
  // Object.hasOwn and includes turn whatever they are given into a string, which is all `key` needs to be
  const name = /** @type {GearKey} */ (key);
  return Object.hasOwn(GEAR, name) && !gear.includes(name) && coins >= GEAR[name].cost;
}

/**
 * What a player can choose about their knight in the editor: each part is one of a short list. Looks only;
 * the duel does not read it.
 * @type {Record<LookKey, string[]>}
 */
export const LOOK = {
  helm: ['Flat top', 'Round', 'Pointed', 'Great helm'],
  visor: ['Slit', 'Bars', 'Open face'],
  crest: ['None', 'Ridge', 'Horns', 'Wings'],
  coat: ['Plain', 'Stripe', 'Cross', 'Halved'],
  build: ['Lean', 'Broad'],
  metal: ['Iron', 'Blackened', 'Bronze'],
};
/** The parts of a knight's look, in editor order. */
export const LOOK_KEYS = /** @type {LookKey[]} */ (Object.keys(LOOK));

/** Whether `index` is a real choice for a part of the look. @param {LookKey} key @param {unknown} index */
const isLookIndex = (key, index) =>
  typeof index === 'number' && Number.isInteger(index) && index >= 0 && index < LOOK[key].length;

/**
 * A look from anywhere made safe: every part an index into its list.
 * @param {Partial<Record<LookKey, unknown>> | null} [look]
 * @returns {Look}
 */
export function cleanLook(look = {}) {
  const clean = LOOK_KEYS.map((key) => {
    const index = look?.[key];
    return [key, isLookIndex(key, index) ? index : 0];
  });
  return /** @type {Look} */ (Object.fromEntries(clean));
}

/**
 * Parse the wire form "part:index" (for example "visor:2"); null if it is not a real choice.
 * @param {unknown} str
 * @returns {[LookKey, number] | null}
 */
export function parseLook(str) {
  const [name, value] = String(str).split(':');
  const index = Number(value);
  if (!Object.hasOwn(LOOK, name)) return null;
  const key = /** @type {LookKey} */ (name);
  return isLookIndex(key, index) ? [key, index] : null;
}

// ------------------------------------------------------------------ the mount: genes and species
/**
 * The genes of flesh and bone, all 0..1.
 * @type {GeneKey[]}
 */
export const BODY_GENES = [
  'legs',
  'neck',
  'bulk',
  'len',
  'horns',
  'hop',
  'shell',
  'wing',
  'ears',
  'nose',
  'tusk',
  'trunk',
  'antler',
  'spike',
  'claw',
];
/**
 * The genes of the workshop, all 0..1: a booster on the rump, wheels for legs, pogo legs and a claw arm. No
 * starting animal has any; they come into the game with the lab escapees (see LAB).
 * @type {GeneKey[]}
 */
export const BIONIC_GENES = ['jet', 'wheel', 'spring', 'arm'];
/**
 * Every numeric gene.
 * @type {GeneKey[]}
 */
export const GENES = [...BODY_GENES, ...BIONIC_GENES];
/**
 * Either/or genes and their values.
 * @type {{ [K in PartKey]: Parts[K][] }}
 */
export const PARTS = {
  head: ['beak', 'snout', 'muzzle', 'wide', 'stalk', 'point', 'jaw', 'plain', 'round'],
  feet: ['web', 'hoof', 'pad', 'crab'],
  tail: ['feather', 'curl', 'puff', 'stub', 'none', 'thick', 'long'],
  quad: [0, 1],
  build: ['round', 'box', 'cat', 'deer', 'bird', 'low'],
  coat: ['plain', 'belly', 'spots', 'patch', 'stripe', 'band', 'bare'],
};
const PART_KEYS = /** @type {PartKey[]} */ (Object.keys(PARTS));

/**
 * A species from the genes it has: every gene it does not list is 0, and it stands on two legs, with a plain
 * coat and a round build, unless it says otherwise.
 * @param {Partial<Species> & Pick<Species, 'name' | 'head' | 'feet' | 'tail' | 'c1' | 'c2'>} listed
 * @returns {Species}
 */
function sp(listed) {
  const noGenes = /** @type {Record<GeneKey, number>} */ (Object.fromEntries(GENES.map((key) => [key, 0])));
  return { ...noGenes, quad: 0, coat: 'plain', build: 'round', ...listed };
}

/**
 * The animals everybody starts from (and the wild partners on offer).
 * @type {Record<string, Species>}
 */
export const SPECIES = {
  goose: sp({
    name: 'Goose',
    legs: 0.45,
    neck: 0.55,
    bulk: 0.3,
    len: 0.5,
    wing: 0.9,
    build: 'bird',
    head: 'beak',
    feet: 'web',
    tail: 'feather',
    c1: '#f7f1e3',
    c2: '#ffa53c',
  }),
  pig: sp({
    name: 'Pig',
    legs: 0.14,
    bulk: 0.75,
    len: 0.6,
    ears: 0.6,
    build: 'box',
    head: 'snout',
    feet: 'hoof',
    tail: 'curl',
    quad: 1,
    c1: '#f0909e',
    c2: '#f7c4c4',
  }),
  llama: sp({
    name: 'Llama',
    legs: 0.8,
    neck: 0.8,
    bulk: 0.45,
    len: 0.45,
    ears: 0.8,
    build: 'deer',
    head: 'muzzle',
    feet: 'hoof',
    tail: 'puff',
    quad: 1,
    c1: '#f0dcae',
    c2: '#fff3dc',
  }),
  snail: sp({
    name: 'Snail',
    neck: 0.25,
    bulk: 0.15,
    len: 0.7,
    shell: 1,
    head: 'stalk',
    feet: 'pad',
    tail: 'none',
    c1: '#f0c98a',
    c2: '#e0703c',
  }),
  frog: sp({
    name: 'Frog',
    legs: 0.2,
    bulk: 0.5,
    len: 0.25,
    hop: 1,
    head: 'wide',
    feet: 'pad',
    tail: 'none',
    quad: 1,
    coat: 'belly',
    c1: '#5fb85a',
    c2: '#f3e2a0',
  }),
  goat: sp({
    name: 'Goat',
    legs: 0.5,
    neck: 0.3,
    bulk: 0.4,
    len: 0.4,
    horns: 0.85,
    hop: 0.15,
    ears: 0.5,
    build: 'deer',
    head: 'muzzle',
    feet: 'hoof',
    tail: 'stub',
    quad: 1,
    c1: '#d8d4d0',
    c2: '#fff3dc',
  }),
  giraffe: sp({
    name: 'Giraffe',
    legs: 1,
    neck: 1,
    bulk: 0.35,
    len: 0.4,
    horns: 0.12,
    ears: 0.3,
    build: 'deer',
    head: 'muzzle',
    feet: 'hoof',
    tail: 'long',
    quad: 1,
    coat: 'patch',
    c1: '#f3d08a',
    c2: '#b8693c',
  }),
  rhino: sp({
    name: 'Rhino',
    legs: 0.25,
    bulk: 1,
    len: 0.7,
    nose: 0.9,
    ears: 0.3,
    build: 'box',
    head: 'muzzle',
    feet: 'hoof',
    tail: 'stub',
    quad: 1,
    c1: '#9a98c4',
    c2: '#cfd0dc',
  }),
  tort: sp({
    name: 'Tortoise',
    legs: 0.12,
    neck: 0.3,
    bulk: 0.5,
    len: 0.5,
    shell: 0.85,
    build: 'low',
    head: 'plain',
    feet: 'pad',
    tail: 'stub',
    quad: 1,
    c1: '#8a5a48',
    c2: '#d9aa62',
  }),
  roo: sp({
    name: 'Kangaroo',
    legs: 0.5,
    neck: 0.25,
    bulk: 0.4,
    len: 0.3,
    hop: 0.9,
    ears: 0.7,
    build: 'deer',
    head: 'point',
    feet: 'pad',
    tail: 'thick',
    coat: 'belly',
    c1: '#c98450',
    c2: '#f3dcae',
  }),
  ostrich: sp({
    name: 'Ostrich',
    legs: 1,
    neck: 0.9,
    bulk: 0.4,
    len: 0.3,
    wing: 0.6,
    build: 'bird',
    head: 'beak',
    feet: 'pad',
    tail: 'feather',
    coat: 'bare',
    c1: '#3e3454',
    c2: '#f0cfa4',
  }),
  rabbit: sp({
    name: 'Rabbit',
    legs: 0.2,
    bulk: 0.2,
    len: 0.2,
    hop: 0.7,
    ears: 1,
    head: 'point',
    feet: 'pad',
    tail: 'puff',
    quad: 1,
    coat: 'belly',
    c1: '#d9a070',
    c2: '#f7d8c4',
  }),
  eleph: sp({
    name: 'Elephant',
    legs: 0.45,
    bulk: 1,
    len: 0.8,
    trunk: 1,
    tusk: 0.8,
    ears: 0.9,
    build: 'box',
    head: 'plain',
    feet: 'hoof',
    tail: 'long',
    quad: 1,
    c1: '#8f8cba',
    c2: '#ee8aa2',
  }),
  croc: sp({
    name: 'Croc',
    legs: 0.1,
    bulk: 0.35,
    len: 1,
    spike: 0.35,
    build: 'low',
    head: 'jaw',
    feet: 'pad',
    tail: 'thick',
    quad: 1,
    coat: 'belly',
    c1: '#4fa056',
    c2: '#cfe08a',
  }),
  moose: sp({
    name: 'Moose',
    legs: 0.9,
    neck: 0.35,
    bulk: 0.7,
    len: 0.6,
    antler: 1,
    ears: 0.4,
    build: 'deer',
    head: 'muzzle',
    feet: 'hoof',
    tail: 'stub',
    quad: 1,
    c1: '#8a5a40',
    c2: '#f6e3c0',
  }),
  hedge: sp({
    name: 'Hedgehog',
    legs: 0.08,
    bulk: 0.3,
    len: 0.3,
    spike: 1,
    head: 'point',
    feet: 'pad',
    tail: 'none',
    quad: 1,
    coat: 'belly',
    c1: '#b8845a',
    c2: '#f3dcae',
  }),
  dachs: sp({
    name: 'Dachshund',
    legs: 0.1,
    neck: 0.15,
    bulk: 0.2,
    len: 1,
    ears: 0.5,
    build: 'cat',
    head: 'point',
    feet: 'pad',
    tail: 'stub',
    quad: 1,
    c1: '#a8643c',
    c2: '#f6e3c0',
  }),
  crab: sp({
    name: 'Crab',
    legs: 0.15,
    bulk: 0.5,
    len: 0.5,
    claw: 1,
    build: 'low',
    head: 'stalk',
    feet: 'crab',
    tail: 'none',
    quad: 1,
    c1: '#e8505c',
    c2: '#ffc4dc',
  }),
  bat: sp({
    name: 'Bat',
    legs: 0.15,
    bulk: 0.15,
    len: 0.2,
    wing: 1,
    ears: 1,
    hop: 0.2,
    head: 'point',
    feet: 'pad',
    tail: 'none',
    c1: '#7a6a9c',
    c2: '#d3a8f5',
  }),
  chicken: sp({
    name: 'Chicken',
    legs: 0.3,
    neck: 0.3,
    bulk: 0.3,
    len: 0.3,
    wing: 0.6,
    build: 'bird',
    head: 'beak',
    feet: 'web',
    tail: 'feather',
    c1: '#e8a45a',
    c2: '#e8505c',
  }),
  zebra: sp({
    name: 'Zebra',
    legs: 0.75,
    neck: 0.4,
    bulk: 0.5,
    len: 0.5,
    ears: 0.4,
    build: 'deer',
    head: 'muzzle',
    feet: 'hoof',
    tail: 'long',
    quad: 1,
    coat: 'stripe',
    c1: '#f1ece4',
    c2: '#3e3454',
  }),
  leopard: sp({
    name: 'Leopard',
    legs: 0.5,
    neck: 0.15,
    bulk: 0.4,
    len: 0.75,
    ears: 0.3,
    hop: 0.2,
    build: 'cat',
    head: 'round',
    feet: 'pad',
    tail: 'long',
    quad: 1,
    coat: 'spots',
    c1: '#e8b86a',
    c2: '#f6e3c0',
  }),
  tapir: sp({
    name: 'Tapir',
    legs: 0.3,
    neck: 0.1,
    bulk: 0.7,
    len: 0.65,
    trunk: 0.25,
    ears: 0.3,
    build: 'box',
    head: 'plain',
    feet: 'hoof',
    tail: 'none',
    quad: 1,
    coat: 'band',
    c1: '#3a3048',
    c2: '#dcdcec',
  }),
};
/** The names of the starting animals. */
export const SPECIES_KEYS = Object.keys(SPECIES);
/** How many animals each player can choose from in round 1. */
export const START_CHOICES = 6;

/**
 * The lab escapees: animals somebody has been tinkering with. Nobody starts on one. From round LAB_ROUND on,
 * one of the wild partners is a lab escapee, and that is how machine parts get into the bloodlines.
 * @type {Record<string, Species>}
 */
export const LAB = {
  rgoat: sp({
    ...SPECIES.goat,
    name: 'Rollgoat',
    horns: 0.6,
    wheel: 1,
  }),
  jetpig: sp({
    ...SPECIES.pig,
    name: 'Jetpig',
    jet: 1,
  }),
  pogobun: sp({
    ...SPECIES.rabbit,
    name: 'Pogobun',
    legs: 0.5,
    spring: 1,
  }),
  armtort: sp({
    ...SPECIES.tort,
    name: 'Clawtoise',
    arm: 1,
  }),
};
/** The names of the lab escapees. */
export const LAB_KEYS = Object.keys(LAB);
/** The first round in which a lab escapee is among the wild partners. */
export const LAB_ROUND = 3;

/**
 * A first-generation mount of a species or a lab escapee (a goose for an unknown key).
 * @param {string} key
 * @returns {Genome}
 */
export function starter(key) {
  if (Object.hasOwn(LAB, key)) return { ...LAB[key], gen: 1 };
  return { ...SPECIES[Object.hasOwn(SPECIES, key) ? key : 'goose'], gen: 1 };
}

/** With less leg than this a mount is a slug: it glides on its belly. */
const SLUG_LEGS = 0.06;
/**
 * Whether a mount has (next to) no legs.
 * @param {Pick<Genome, 'legs'>} genome
 */
export const isSlug = (genome) => genome.legs < SLUG_LEGS;

/** With more wheel than this a mount rolls: wheels take the place of its legs. */
const WHEELED = 0.35;
/**
 * Whether a mount rolls on wheels.
 * @param {Pick<Genome, 'wheel'>} genome
 */
export const isWheeled = (genome) => genome.wheel > WHEELED;

/**
 * How much of a machine a mount is, 0..1: all its bionic genes together.
 * @param {Genome} genome
 */
export const bionic = (genome) => Math.min(1, genome.jet + genome.wheel + genome.spring + genome.arm);

/** @param {number} v @param {number} [lo] @param {number} [hi] */
const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
/** Round to two decimals. @param {number} v */
const r2 = (v) => Math.round(v * 100) / 100;

/**
 * A 32-bit hash of a string (FNV-1a): seeds and texture keys.
 * @param {string} str
 */
export function hashStr(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Mix two "#rrggbb" colours: `weight` of a, the rest of b.
 * @param {string} a
 * @param {string} b
 * @param {number} weight
 */
function hexMix(a, b, weight) {
  const channels = [1, 3, 5].map((i) => {
    const mixed = parseInt(a.slice(i, i + 2), 16) * weight + parseInt(b.slice(i, i + 2), 16) * (1 - weight);
    return Math.round(mixed).toString(16).padStart(2, '0');
  });
  return '#' + channels.join('');
}

// ------------------------------------------------------------------ breeding
/** The longest name a mount can have. */
const NAME_LENGTH = 9;

/** The front or the back half of a name (at least two letters). @param {string} name @param {boolean} front */
function halfName(name, front) {
  const n = Math.max(2, Math.ceil(name.length / 2));
  return front ? name.slice(0, n) : name.slice(-n);
}

/** The front of one name and the back of the other, no letter three times in a row. @param {string} first @param {string} second */
function joinNames(first, second) {
  const joined = (halfName(first, true) + halfName(second, false).toLowerCase())
    .replace(/(.)\1\1+/g, '$1$1')
    .slice(0, NAME_LENGTH);
  return joined[0].toUpperCase() + joined.slice(1);
}

/**
 * "Goose" + "Llama" = "Goosma": the front of one name and the back of the other. A child is never called
 * what a parent or a real animal is called: Goat + Goose must not come out as a plain Goose.
 * @param {string} a
 * @param {string} b
 */
export function blendName(a, b) {
  /** @param {string} name */
  const taken = (name) =>
    name === a ||
    name === b ||
    [...Object.values(SPECIES), ...Object.values(LAB)].some((s) => s.name === name);
  const name = joinNames(a, b);
  if (!taken(name)) return name;
  const reversed = joinNames(b, a);
  if (!taken(reversed)) return reversed;
  return name.slice(0, 7) + 'ox';
}

/** How a child's gene is made: somewhere between the parents (the share of parent a), plus a little drift. */
const INHERIT_SHARE = [0.15, 0.85];
const DRIFT = 0.07;
/** One gene per child jumps by this much, mostly upward. */
const JUMP = [0.2, 0.4];
const JUMP_UP_CHANCE = 0.7;
/** The child's coat colour is a mix of the parents', with this share of parent a. */
const COAT_SHARE = [0.25, 0.75];

/**
 * One gene of a child: somewhere between the parents, plus a little drift, plus `jump`.
 * @param {ReturnType<typeof rng>} R
 * @param {number} fromA
 * @param {number} fromB
 * @param {(R: ReturnType<typeof rng>) => number} [jump]  given for the gene that jumps
 */
function inherit(R, fromA, fromB, jump) {
  const share = R.range(INHERIT_SHARE[0], INHERIT_SHARE[1]);
  const value = fromA * share + fromB * (1 - share) + R.range(-DRIFT, DRIFT);
  return r2(clamp(jump ? value + jump(R) : value));
}

/** The jump of a body gene: mostly up, sometimes down. @param {ReturnType<typeof rng>} R */
const bodyJump = (R) => (R.chance(JUMP_UP_CHANCE) ? R.range(JUMP[0], JUMP[1]) : -R.range(JUMP[0], JUMP[1]));
/** The jump of a bionic gene: machine parts catch on, so always up. @param {ReturnType<typeof rng>} R */
const bionicJump = (R) => R.range(JUMP[0], JUMP[1]);

/**
 * The bionic genes of a child. They are inherited like any other gene, but only where a parent has the part:
 * drift and jumps never put a machine on an animal whose parents have none. Of the parts the parents do have,
 * one jumps up. Old genomes without these genes count as having none.
 * @param {ReturnType<typeof rng>} R
 * @param {Genome} a
 * @param {Genome} b
 * @returns {Record<string, number>}
 */
function inheritBionics(R, a, b) {
  const carried = BIONIC_GENES.filter((key) => a[key] > 0 || b[key] > 0);
  const jumping = carried.length ? R.pick(carried) : null;
  /** @type {Record<string, number>} */
  const genes = {};
  for (const key of BIONIC_GENES) {
    const jump = key === jumping ? bionicJump : undefined;
    genes[key] = carried.includes(key) ? inherit(R, a[key] || 0, b[key] || 0, jump) : 0;
  }
  return genes;
}

/**
 * The child of two mounts. Every number lands somewhere between the parents and drifts a little; one gene per
 * child jumps (that is where horns on a goose come from). Either/or parts come from one parent or the other.
 * Bionic genes come last and only from a bionic parent, so two animals of flesh and bone have the child they
 * always had. Same parents and seed, same child.
 * @param {Genome} a
 * @param {Genome} b
 * @param {number} [seed]
 * @returns {Genome}
 */
export function breed(a, b, seed = 1) {
  const R = rng(seed);
  /** @type {Record<string, string | number>} */
  const child = { name: blendName(a.name, b.name), gen: Math.max(a.gen || 1, b.gen || 1) + 1 };
  const jumping = R.pick(BODY_GENES);
  for (const key of BODY_GENES)
    child[key] = inherit(R, a[key], b[key], key === jumping ? bodyJump : undefined);
  for (const key of PART_KEYS) child[key] = R.chance(0.5) ? a[key] : b[key];
  child.c1 = hexMix(a.c1, b.c1, R.range(COAT_SHARE[0], COAT_SHARE[1]));
  child.c2 = R.chance(0.5) ? a.c2 : b.c2;
  Object.assign(child, inheritBionics(R, a, b));
  return /** @type {Genome} */ (child);
}

/**
 * A genome from anywhere made safe: numbers clamped, parts from the lists.
 * @param {Partial<Record<keyof Genome, unknown>>} [g]
 * @returns {Genome}
 */
export function cleanGenome(g = {}) {
  /** @type {Record<string, string | number>} */
  const out = {
    name: String(g.name || 'Beast').slice(0, NAME_LENGTH),
    // gen may be anything; Math.round turns what is not a number into NaN, and NaN into generation 1
    gen: clamp(Math.round(/** @type {number} */ (g.gen)) || 1, 1, 99),
  };
  for (const key of GENES) {
    const value = g[key];
    out[key] = r2(clamp(typeof value === 'number' && Number.isFinite(value) ? value : 0));
  }
  for (const key of PART_KEYS) {
    /** @type {(string | number)[]} */
    const list = PARTS[key];
    const value = /** @type {string | number} */ (g[key]);
    out[key] = list.includes(value) ? value : list[0];
  }
  for (const key of /** @type {const} */ (['c1', 'c2'])) {
    // the test turns whatever it is given into a string first
    const value = /** @type {string} */ (g[key]);
    out[key] = /^#[0-9a-f]{6}$/i.test(value) ? value : '#cccccc';
  }
  return /** @type {Genome} */ (out);
}

// ------------------------------------------------------------------ shape and stats
/**
 * The trunk of a mount, in art pixels: whether it is a slug, how long its legs are, the radius of its body,
 * half the length of the straight part of it, and how high its middle is.
 * @param {Genome} g
 */
function trunkOf(g) {
  const slug = isSlug(g);
  const leg = slug ? 0 : 1.5 + g.legs * 15;
  const rb = 4.4 + g.bulk * 3.2;
  const hl = 5 + g.len * 6;
  const cy = slug ? rb * 0.72 : rb * 0.78 + leg;
  return { slug, leg, rb, hl, cy };
}

/**
 * A spiral shell is there from this much shell on, and is then never smaller than one of SPIRAL.least (the
 * picture uses the same two numbers for every shell, see SHOW in games/joust-art/places.js).
 */
export const SPIRAL = { from: 0.25, least: 0.55 };
/** The saddle sinks this many art pixels into the top of a spiral shell. */
const SPIRAL_SADDLE_SINK = 1;

/**
 * The spiral shell of a snail: a slug or a stalk-eyed animal with enough shell carries one, and the knight
 * sits on top of it (see geom). Its middle and its radius in art pixels, or null for every other animal (a
 * tortoise's dome lies on the back and the saddle on the dome, which changes no height).
 * @param {Genome} g
 * @returns {{ x: number, y: number, radius: number } | null}
 */
export function spiralShell(g) {
  if (!(g.shell >= SPIRAL.from) || !(isSlug(g) || g.head === 'stalk')) return null;
  const { slug, rb, hl, cy } = trunkOf(g);
  const radius = 2.5 + Math.max(g.shell, SPIRAL.least) * 5.5;
  return {
    x: -hl * 0.35 - 2.5,
    // on a slug it stands on the ground behind the foot; on legs it rides on the back
    y: slug ? radius + 0.2 : cy + rb * 0.4 + radius * 0.55,
    radius,
  };
}

/**
 * Shape of a mount in art pixels (x forward from the middle, y up from the ground). The art draws from this
 * and the stats read the saddle height off it.
 * @param {Genome} g
 * @returns {Geometry}
 */
export function geom(g) {
  const { slug, leg, rb, hl, cy } = trunkOf(g);
  // the saddle is on the back, further back the more shell there is; on a spiral shell it is on top of it
  const spiral = spiralShell(g);
  const seatX = spiral ? spiral.x : -1 + g.shell * 5;
  const seatY = spiral ? spiral.y + spiral.radius - SPIRAL_SADDLE_SINK : cy + rb * (slug ? 0.62 : 0.86);
  // A long neck carries a small head high; with no neck the head is simply the front of the body (pig, frog).
  // `necked` runs from 0 (no neck) to 1 (a real neck) and blends between the two.
  const necked = clamp(g.neck / 0.3);
  /** @param {number} noNeck @param {number} withNeck */
  const blend = (noNeck, withNeck) => noNeck + (withNeck - noNeck) * necked;
  // Hoppers sit up on their haunches.
  const sit = slug ? 0 : g.hop * 2.6;
  const nl = 1.5 + g.neck * 21;
  const nx = hl * 0.8 + 1;
  const ny = cy + rb * 0.35 + sit * 0.6;
  const hr = blend(rb * 0.84, 3.5 + g.bulk * 0.7);
  const hx = blend(hl * 0.8 + rb * 0.3, nx + 2 + nl * 0.33);
  const hy = blend(cy + 0.9 + sit, ny + 1.5 + nl * 0.94);
  const top = hy + hr + Math.max(g.horns * 7, g.antler * 10, g.nose * 5) + g.ears * 5;
  return { slug, leg, rb, hl, cy, seatX, seatY, nl, nx, ny, hx, hy, hr, sit, top };
}

/** The slowest and the fastest a mount can be, track units per second. */
const MIN_SPEED = 9;
const MAX_SPEED = 46;
/** The most the neck can guard, horns can gore, claws can trip and a shell can protect. */
const MAX_GUARD = 0.5;
const MAX_GORE = 1.3;
const MAX_TRIP = 1.2;
const MAX_ARMOUR = 0.8;
/** How high a full hop gene lifts the saddle, track units, and the highest any mount hops. */
const HOP_HEIGHT = 3;
const MAX_HOP = 5;

/**
 * What the machine parts do on the track (tuned with tools/joust-sim.mjs).
 * A jet is top speed and a harder start, and a seat that is hard to keep. Wheels are fast, never hop, and slip
 * when the rider is hit. Pogo legs add a high hop. A claw arm goes for the legs like a pincer, and weighs.
 */
const JET = { speed: 10, start: 0.5, wobble: 0.08 };
const WHEEL = { speed: 9, slip: 0.05 };
const SPRING = { hop: 2.4, wobble: 0.05 };
const ARM = { trip: 0.6, drag: 3, mass: 0.25 };

/**
 * What a genome does on the track. h saddle height, vmax and acc speed, mass, stab how well a rider stays on,
 * hop bounce, guard how much of a lance the neck takes, gore horn strength, trip claws and spikes, armour shell.
 * The machine parts only add to and take from these, so a mount without any has the stats it always had.
 * @param {Genome} g
 * @returns {Stats}
 */
export function stats(g) {
  const shape = geom(g);
  const h = shape.seatY / PX;
  const weapons = g.horns + g.nose + g.tusk + g.antler + g.claw;
  const wheeled = isWheeled(g);
  // legs, wings and hop make it fast; everything it has to carry makes it slow
  const vmax = clamp(
    22 +
      g.legs * 14 +
      g.wing * 5 +
      g.hop * 8 -
      g.bulk * 5 -
      g.shell * 9 -
      g.neck * 3 -
      weapons * 4 -
      g.spike * 1.5 -
      g.trunk +
      g.jet * JET.speed +
      (wheeled ? g.wheel * WHEEL.speed : 0) -
      g.arm * ARM.drag,
    MIN_SPEED,
    MAX_SPEED,
  );
  const mass =
    0.8 + g.bulk * 1.5 + g.shell * 1.1 + g.len * 0.4 + weapons * 0.25 + g.trunk * 0.2 + g.arm * ARM.mass;
  // a heavy, long, low mount is a steady seat; so are wings and a thick tail for balance
  const stab =
    0.85 +
    g.bulk * 0.25 +
    g.shell * 0.1 +
    g.len * 0.25 +
    g.hop * 0.05 +
    g.wing * 0.22 +
    (g.tail === 'thick' ? 0.08 : 0) +
    Math.max(0, 1 - h / 7) * 0.5 -
    g.jet * JET.wobble -
    (wheeled ? g.wheel * WHEEL.slip : 0) -
    g.spring * SPRING.wobble;
  return {
    h: r2(h),
    head: r2(shape.hy / PX),
    vmax: r2(vmax),
    acc: r2(vmax * (1.4 + g.jet * JET.start)),
    mass: r2(mass),
    stab: r2(stab),
    hop: r2(wheeled ? 0 : Math.min(MAX_HOP, g.hop * HOP_HEIGHT + g.spring * SPRING.hop)),
    // a long neck, antlers and a trunk get in a lance's way; horns of every kind gore; claws and spikes go for
    // the legs; shell and spikes are armour against horns
    guard: r2(Math.min(MAX_GUARD, g.neck * 0.25 + g.antler * 0.12 + g.trunk * 0.1)),
    gore: r2(Math.min(MAX_GORE, g.horns + g.nose * 0.75 + g.tusk * 0.5 + g.antler * 0.5)),
    trip: r2(Math.min(MAX_TRIP, g.claw + g.spike * 0.8 + g.arm * ARM.trip)),
    armour: r2(Math.min(MAX_ARMOUR, g.shell * 0.6 + g.spike * 0.25)),
  };
}

/**
 * Six bars for the fitting room, each [label, 0..1]. Machine parts show in the bars they change: a jet and
 * wheels in SPEED (and as less GRIP), pogo legs in HOP (wheels have none), a claw arm in WEAPONS.
 * @param {Genome} g
 * @returns {[string, number][]}
 */
export function bars(g) {
  const s = stats(g);
  /** @type {[string, number][]} */
  const raw = [
    ['SPEED', (s.vmax - MIN_SPEED) / (MAX_SPEED - MIN_SPEED)],
    ['HEIGHT', (s.h - 1.5) / 7],
    ['WEIGHT', (s.mass - 0.8) / 3.2],
    ['GRIP', (s.stab - 0.55) / 0.95],
    ['WEAPONS', Math.max(s.gore / MAX_GORE, s.trip / MAX_TRIP)],
    ['HOP', isWheeled(g) ? 0 : g.hop + (g.spring * SPRING.hop) / HOP_HEIGHT],
  ];
  return raw.map(([label, value]) => [label, clamp(value)]);
}

// ------------------------------------------------------------------ the run
/**
 * Distance covered t seconds after the charge starts: speeding up to vmax, then steady. A hopper does not so
 * much run as arrive: its hop pushes it ahead and holds it back in turn.
 * @param {Kit} k  stats plus a phase for the hop
 * @param {number} t
 */
export function runX(k, t) {
  if (t <= 0) return 0;
  const speedUpTime = k.vmax / k.acc;
  let x =
    t < speedUpTime
      ? 0.5 * k.acc * t * t
      : 0.5 * k.acc * speedUpTime * speedUpTime + k.vmax * (t - speedUpTime);
  if (k.hop) x += k.hop * 0.8 * (Math.sin(t * 9 + (k.phase || 0)) - Math.sin(k.phase || 0));
  return x;
}

/**
 * Speed at time t.
 * @param {Kit} k
 * @param {number} t
 */
export const runV = (k, t) => (runX(k, t + 0.01) - runX(k, Math.max(0, t - 0.01))) / 0.02;

/**
 * Where on the track a side is at time t: a starts at 0, b at the far end.
 * @param {Kit} k
 * @param {Side} side
 * @param {number} t
 */
export const trackX = (k, side, t) => (side === 'a' ? runX(k, t) : TRACK - runX(k, t));

/**
 * How high the hop lifts the saddle at time t.
 * @param {Kit} k
 * @param {number} t
 */
export const hopY = (k, t) => (k.hop && t > 0 ? k.hop * Math.abs(Math.sin(t * 4.5 + (k.phase || 0) / 2)) : 0);

/**
 * A mount ready for the track: its stats plus the phase of its hop.
 * @param {Genome} g
 * @param {number} [phase]
 * @returns {Kit}
 */
export const kitOf = (g, phase = 0) => ({ ...stats(g), phase });

// ------------------------------------------------------------------ the duel
/** Lance power, stability and horn scales (tuned with tools/joust-sim.mjs). */
export const KP = 0.42;
export const KS = 42;
export const KG = 0.1;

/** What the armour from the shop does: a shield and plate scale the blow received, a helm steadies the seat. */
const SHIELD_FACTOR = 0.85;
const PLATE_FACTOR = 0.88;
const HELM_STABILITY = 1.1;
/** A duel is stepped in ticks of this many seconds until the knights meet, for at most this long. */
const CONTACT_STEP = 0.004;
const MAX_CHARGE_SECONDS = 16;
/** However slow the mounts, a blow lands with at least this speed. */
const MIN_IMPACT_SPEED = 4;
/** How much of the opponent's speed adds to your blow: your own speed is most of it. */
const CLOSING_SHARE = 0.45;
/** How much of a hop the lance follows, and how far the lance point wanders by chance (units, either way). */
const HOP_FOLLOW = 0.4;
const AIM_WOBBLE = 0.9;
/** A lance still lands this far past the edge of the target, with less force the further off centre. */
const GLANCE_MARGIN = 1.6;
/** Horns land when the head is within this many units of the other knight's body. */
const HORN_REACH = 3.6;
/** Below this much gore or trip a mount has no weapon to speak of. */
const MIN_WEAPON = 0.12;
/** A mount lighter than this is a small target: lances slip off it. */
const FULL_TARGET_MASS = 1.9;
/** When both blows would unseat, a knight only falls if his strain is at least this share of the other's. */
const DOUBLE_FALL_SHARE = 0.9;
/** Blows closer together than this (as shares of what the other can take) are a draw. */
const CLASH_MARGIN = 0.03;

/** @param {number} degrees */
const radians = (degrees) => (degrees * Math.PI) / 180;

/**
 * A kit with the knight's armour on.
 * @param {Kit} kit
 * @param {string[]} gear
 * @returns {Kit & { shield: number, plate: number }}
 */
function armoured(kit, gear) {
  return {
    ...kit,
    stab: gear.includes('helm') ? kit.stab * HELM_STABILITY : kit.stab,
    shield: gear.includes('shield') ? SHIELD_FACTOR : 1,
    plate: gear.includes('plate') ? PLATE_FACTOR : 1,
  };
}

/**
 * One knight's blow on the other at the moment they meet.
 * @param {ReturnType<typeof rng>} R
 * @param {Kit & { shield: number, plate: number }} att  the attacker
 * @param {Kit & { shield: number, plate: number }} def  the defender
 * @param {number} yAtt  saddle heights right now, hop included
 * @param {number} yDef
 * @param {number} vAtt  speeds right now
 * @param {number} vDef
 */
function strike(R, att, def, yAtt, yDef, vAtt, vDef) {
  const closing = vAtt + CLOSING_SHARE * vDef;
  // the knight tips the lance toward where the opponent's saddle normally is; a hop at the wrong moment is
  // what makes it miss
  const aim = clamp((Math.atan2(def.h + TORSO - att.h - SHOULDER, LANCE) * 180) / Math.PI, -AIM_MAX, AIM_MAX);
  // how far above (or below) the middle of the target the lance point arrives
  const dh =
    att.h +
    (yAtt - att.h) * HOP_FOLLOW +
    SHOULDER +
    LANCE * Math.sin(radians(aim)) +
    R.range(-1, 1) * AIM_WOBBLE -
    (yDef + TORSO);
  const edge = TARGET + GLANCE_MARGIN;
  const hit = Math.abs(dh) <= edge;
  const lance = hit
    ? KP *
      closing ** 1.4 *
      att.mass ** 0.3 *
      (1 - (0.5 * Math.abs(dh)) / edge) *
      (1 - def.guard) *
      (1 - def.armour * 0.55) *
      def.shield
    : 0;
  // horns only land when the head is at the height of the other knight: antlers pass over a dachshund, a crab
  // cannot reach a giraffe's rider
  const reach = Math.abs(att.head + (yAtt - att.h) - (yDef + TORSO)) <= HORN_REACH;
  const horn =
    att.gore > MIN_WEAPON && reach ? KG * closing ** 1.4 * att.mass ** 0.3 * att.gore * (1 - def.armour) : 0;
  // claws and spikes go for the legs: no reach needed
  const low = att.trip > MIN_WEAPON ? KG * closing ** 1.4 * att.trip * (1 - def.armour * 0.5) : 0;
  // a small mount is a small target
  const slip = 1 - 0.4 * Math.max(0, 1 - def.mass / FULL_TARGET_MASS);
  return {
    aim: Math.round(aim),
    hit,
    dh: Math.round(dh * 10) / 10,
    gored: horn + low > 0,
    power: r2((lance * slip + horn + low) * def.plate),
  };
}

/**
 * How a knight flies when a blow of `power` beats his stability. dir is 1 to fly right, -1 left.
 * @param {number} power
 * @param {number} stability
 * @param {number} dir
 * @returns {Launch}
 */
function launch(power, stability, dir) {
  return {
    vx: dir * Math.round(12 + 0.9 * (power - stability) + 0.35 * power),
    vy: Math.round(16 + 0.5 * power),
    spin: dir * (4 + (power % 3)),
  };
}

/**
 * Play a duel to its end. ga and gb are genomes. Returns when the knights meet (impactT), each side's aim
 * (degrees), whether its lance hit and how hard, whether its horns connected, who falls (with launch
 * velocities), and the outcome: 'a' | 'b' (someone unseated), 'tie' (both), 'clashA' | 'clashB' (nobody fell,
 * the harder blow wins), 'pass' (nothing landed).
 * @param {Genome} ga
 * @param {Genome} gb
 * @param {number} [seed]
 * @param {string[]} [gearA]
 * @param {string[]} [gearB]
 * @returns {DuelResult}
 */
export function resolveDuel(ga, gb, seed = 1, gearA = [], gearB = []) {
  const R = rng(seed);
  const phaseA = r2(R.range(0, 6.28));
  const phaseB = r2(R.range(0, 6.28));
  const ka = armoured(kitOf(ga, phaseA), gearA);
  const kb = armoured(kitOf(gb, phaseB), gearB);

  // charge until the lance tips reach the other knight
  const contactGap = TRACK - 2 * BODY - LANCE;
  let t = 0;
  while (t < MAX_CHARGE_SECONDS && !(runX(ka, t) + runX(kb, t) >= contactGap)) t += CONTACT_STEP;

  const va = Math.max(MIN_IMPACT_SPEED, runV(ka, t));
  const vb = Math.max(MIN_IMPACT_SPEED, runV(kb, t));
  const ya = ka.h + hopY(ka, t);
  const yb = kb.h + hopY(kb, t);
  // how well each knight happens to sit at this moment
  const luckA = 0.65 + 0.7 * R();
  const luckB = 0.65 + 0.7 * R();
  const blowA = strike(R, ka, kb, ya, yb, va, vb); // a's blow on b
  const blowB = strike(R, kb, ka, yb, ya, vb, va);
  const stabA = KS * ka.stab * ka.mass ** 0.25 * luckA;
  const stabB = KS * kb.stab * kb.mass ** 0.25 * luckB;

  // both blows land at once; when both would unseat, the clearly harder one wins and the other knight hangs on
  const strainB = blowA.power / stabB; // above 1 is more than b can take
  const strainA = blowB.power / stabA;
  const bFalls = strainB > 1 && strainB >= strainA * DOUBLE_FALL_SHARE;
  const aFalls = strainA > 1 && strainA >= strainB * DOUBLE_FALL_SHARE;

  /** @type {Outcome} */
  let outcome;
  if (aFalls && bFalls) outcome = 'tie';
  else if (bFalls) outcome = 'a';
  else if (aFalls) outcome = 'b';
  else if (!blowA.power && !blowB.power) outcome = 'pass';
  else if (Math.abs(strainB - strainA) < CLASH_MARGIN) outcome = 'pass';
  else outcome = strainB > strainA ? 'clashA' : 'clashB';

  return {
    impactT: Math.round(t * 1000) / 1000,
    seed,
    phases: { a: ka.phase, b: kb.phase },
    a: {
      ...blowA,
      stab: Math.round(stabA * 10) / 10,
      falls: aFalls,
      fly: aFalls ? launch(blowB.power, stabA, -1) : null,
    },
    b: {
      ...blowB,
      stab: Math.round(stabB * 10) / 10,
      falls: bFalls,
      fly: bFalls ? launch(blowA.power, stabB, 1) : null,
    },
    outcome,
  };
}

/** @type {Record<Outcome, [number, number]>} */
const POINTS = { a: [3, 0], b: [0, 3], tie: [1, 1], pass: [1, 1], clashA: [2, 0], clashB: [0, 2] };

/**
 * Points for one duel: [a, b]. Falling loses, a clean win is 3, a clash win 2, everything else (tie, double
 * miss) 1 each.
 * @param {Outcome} outcome
 */
export function duelPoints(outcome) {
  return POINTS[outcome];
}
/** Points for the player who has nobody to joust against this round. */
export const BYE_POINTS = 2;

/**
 * Pair players for a round (circle method: everyone meets someone new each round while that is possible). An
 * odd one out gets a bye (b = null).
 * @param {string[]} ids
 * @param {number} round
 * @returns {Pairing[]}
 */
export function pairings(ids, round) {
  /** @type {(string | null)[]} */
  const seats = [...ids];
  if (seats.length % 2) seats.push(null);
  const n = seats.length;
  // the first seat stays put and the others move round by one seat every round
  const turn = round % Math.max(1, n - 1);
  const circle = [seats[0], ...seats.slice(1).map((_, i) => seats[1 + ((i + turn) % (n - 1))])];
  const pairs = [];
  for (let i = 0; i < n / 2; i++) {
    const x = circle[i];
    const y = circle[n - 1 - i];
    // only one seat is empty, so the player opposite the empty seat is real
    if (x === null) pairs.push({ a: /** @type {string} */ (y), b: null });
    else pairs.push({ a: x, b: y });
  }
  return pairs;
}

// ------------------------------------------------------------------ choosing
// The same code runs on the phone for the preview and on the server for real.
/** The most options a player is ever offered (the grid on the phone is three by three). */
const MAX_OPTIONS = 9;
/** The upper end of the seeds for the crosses among the wild partners. */
const WILD_SEED_RANGE = 2 ** 30;

/**
 * A wild animal crossed with `crosses` others.
 * @param {ReturnType<typeof rng>} R
 * @param {number} crosses
 */
function wildCross(R, crosses) {
  let wild = starter(R.pick(SPECIES_KEYS));
  for (let i = 0; i < crosses; i++) wild = breed(wild, starter(R.pick(SPECIES_KEYS)), R.int(WILD_SEED_RANGE));
  return wild;
}

/**
 * The wild partners on offer in a round. They keep pace with the players: plain animals in round 2, then
 * crosses of crosses, one generation deeper every round. From round LAB_ROUND on, the last of them is a lab
 * escapee instead.
 * @param {ReturnType<typeof rng>} R  the game's random numbers
 * @param {number} round
 * @param {number} count
 * @returns {Genome[]}
 */
export function wildPartners(R, round, count) {
  if (round <= 1) return [];
  const wild = Array.from({ length: count }, () => wildCross(R, round - 2));
  if (round >= LAB_ROUND && count > 0) wild[count - 1] = starter(R.pick(LAB_KEYS));
  return wild;
}

/**
 * What a wild partner is called in the grid.
 * @param {Genome} g
 */
function wildLabel(g) {
  if ((g.gen || 1) > 1) return g.name;
  return (bionic(g) > 0 ? 'Lab ' : 'Wild ') + g.name;
}

/**
 * What player `me` can pick this round, from the public state s = { round, seed, players, mounts, wild }.
 * Round 1: the starting animals (never a lab escapee). Later: keep your mount, or breed it with another
 * player's mount or a wild animal. key is what goes over the wire.
 * @param {ChoiceState} s
 * @param {string} me
 * @returns {Option[]}
 */
export function options(s, me) {
  if (s.round <= 1) {
    // six of the animals, a different hand for everyone
    const R = rng(hashStr(`${s.seed}|${me}`));
    const pool = [...SPECIES_KEYS];
    const hand = [];
    while (hand.length < START_CHOICES && pool.length) hand.push(pool.splice(R.int(pool.length), 1)[0]);
    return hand.map((key) => ({ key, label: SPECIES[key].name, g: starter(key), child: starter(key) }));
  }
  const mine = s.mounts[me];
  /** @type {Option[]} */
  const out = [{ key: 'x', label: 'Keep', g: null, child: mine }];
  /** @param {string} key @param {string} label @param {Genome} g @param {string} [color] */
  const offer = (key, label, g, color) => {
    out.push({ key, label, g, color, child: breed(mine, g, hashStr(`${s.seed}|${me}|${key}`)) });
  };
  s.players.forEach((p, i) => {
    if (p.id !== me && s.mounts[p.id]) offer('p' + i, p.name, s.mounts[p.id], p.color);
  });
  (s.wild || []).forEach((g, i) => offer('w' + i, wildLabel(g), g));
  return out.slice(0, MAX_OPTIONS);
}

/**
 * The mount `me` rides after picking `key` (unknown key: no change).
 * @param {ChoiceState} s
 * @param {string} me
 * @param {string} key
 */
export function chosen(s, me, key) {
  const option = options(s, me).find((o) => o.key === key);
  return option ? option.child : s.mounts[me];
}
