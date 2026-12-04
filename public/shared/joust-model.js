// @ts-check
// Tiny Joust rules, shared by the server (authority) and the phones (animation and previews). Pure functions, no clocks.
//
// The knight and the lance never change. The mount does: everybody starts on a real animal, and before each
// later round you pick a partner for it (another player's mount or a wild animal) and ride the child. A mount
// is a genome: a handful of numbers 0..1 (legs, neck, horns, hop...), a few either/or parts (head, feet, tail)
// and two colours. Its looks and its stats both follow from those. They in turn follow from its `dna`: two
// copies of every gene, of which only the dominant shows (joust-genes.js has the rules).
//
// A duel runs on a 100-unit track: knight A starts at 0 riding right, knight B at 100 riding left. Everything
// is closed-form in t (seconds since the charge), so the server resolves the whole duel at once and the phones
// just play it back.
//
// The shapes of the data (Genome, Stats, DuelResult...) are described in joust-types.js.
import { rng } from '../../src/engine/rng.js';
import {
  BODY_GENES,
  BIONIC_GENES,
  GENES,
  PARTS,
  COAT_COLOURS,
  SECOND_COLOURS,
  carried,
  cross,
  decodeDna,
  encodeDna,
  express,
  purebred,
} from './joust-genes.js';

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
/** @typedef {import('./joust-types.js').Approach} Approach */
/** @typedef {import('./joust-types.js').HoldEvent} HoldEvent */
/** @typedef {import('./joust-types.js').Strike} Strike */
/** @typedef {import('./joust-types.js').Couch} Couch */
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
// The genes themselves, and how they are inherited, are in joust-genes.js.
export { BODY_GENES, BIONIC_GENES, GENES, PARTS };

/** The coat colours and the second colours of the starting animals, by name. */
const COAT = COAT_COLOURS;
const SECOND = SECOND_COLOURS;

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
    c1: COAT.white,
    c2: SECOND.orange,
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
    c1: COAT.pink,
    c2: SECOND.rose,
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
    c1: COAT.cream,
    c2: SECOND.ivory,
  }),
  snail: sp({
    name: 'Snail',
    neck: 0.25,
    bulk: 0.15,
    len: 0.7,
    shell: 0.9,
    head: 'stalk',
    feet: 'pad',
    tail: 'none',
    c1: COAT.gold,
    c2: SECOND.rust,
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
    c1: COAT.green,
    c2: SECOND.straw,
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
    c1: COAT.silver,
    c2: SECOND.ivory,
  }),
  giraffe: sp({
    name: 'Giraffe',
    legs: 1,
    neck: 1,
    bulk: 0.35,
    len: 0.4,
    horns: 0.25,
    ears: 0.3,
    build: 'deer',
    head: 'muzzle',
    feet: 'hoof',
    tail: 'long',
    quad: 1,
    coat: 'patch',
    c1: COAT.gold,
    c2: SECOND.rust,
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
    c1: COAT.grey,
    c2: SECOND.mist,
  }),
  tort: sp({
    name: 'Tortoise',
    legs: 0.12,
    neck: 0.3,
    bulk: 0.5,
    len: 0.5,
    shell: 0.75,
    build: 'low',
    head: 'plain',
    feet: 'pad',
    tail: 'stub',
    quad: 1,
    c1: COAT.brown,
    c2: SECOND.ochre,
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
    c1: COAT.tan,
    c2: SECOND.bone,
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
    c1: COAT.black,
    c2: SECOND.peach,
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
    c1: COAT.tan,
    c2: SECOND.peach,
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
    c1: COAT.grey,
    c2: SECOND.pink,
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
    c1: COAT.green,
    c2: SECOND.lime,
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
    c1: COAT.brown,
    c2: SECOND.bone,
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
    c1: COAT.tan,
    c2: SECOND.bone,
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
    c1: COAT.brown,
    c2: SECOND.bone,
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
    c1: COAT.red,
    c2: SECOND.rose,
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
    c1: COAT.purple,
    c2: SECOND.lilac,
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
    c1: COAT.ginger,
    c2: SECOND.red,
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
    c1: COAT.white,
    c2: SECOND.dark,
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
    c1: COAT.gold,
    c2: SECOND.bone,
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
    c1: COAT.black,
    c2: SECOND.mist,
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
    coat: 'band',
  }),
  jetpig: sp({
    ...SPECIES.pig,
    name: 'Jetpig',
    jet: 1,
    coat: 'spots',
  }),
  pogobun: sp({
    ...SPECIES.rabbit,
    name: 'Pogobun',
    legs: 0.5,
    spring: 1,
    coat: 'stripe',
    c1: COAT.white,
  }),
  armtort: sp({
    ...SPECIES.tort,
    name: 'Clawtoise',
    arm: 1,
    coat: 'patch',
  }),
};
/** The names of the lab escapees. */
export const LAB_KEYS = Object.keys(LAB);
/** The first round in which a lab escapee is among the wild partners. */
export const LAB_ROUND = 3;

/**
 * A first-generation mount of a species or a lab escapee (a goose for an unknown key). It is purebred: both
 * copies of every gene are the same, so it carries nothing hidden.
 * @param {string} key
 * @returns {Genome}
 */
export function starter(key) {
  const species = LAB[key] || SPECIES[Object.hasOwn(SPECIES, key) ? key : 'goose'];
  return { ...species, gen: 1, dna: encodeDna(purebred(species)) };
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

/**
 * The two copies of every gene of a mount: read from its dna, or, for a mount without (valid) dna, those of a
 * purebred animal that looks like it.
 * @param {Partial<Record<keyof Genome, unknown>>} genome
 */
const allelesOf = (genome) => decodeDna(genome.dna) || purebred(genome);

/**
 * The child of two mounts: for every gene it gets one of the two copies of each parent, and shows what is
 * dominant (see joust-genes.js). The parents' dna decides, not what they look like. Machine parts only come
 * from a parent that has them. Same parents and seed, same child.
 * @param {Genome} a
 * @param {Genome} b
 * @param {number} [seed]
 * @returns {Genome}
 */
export function breed(a, b, seed = 1) {
  const alleles = cross(allelesOf(a), allelesOf(b), rng(seed));
  return {
    name: blendName(a.name, b.name),
    gen: Math.max(a.gen || 1, b.gen || 1) + 1,
    ...express(alleles),
    dna: encodeDna(alleles),
  };
}

/**
 * A genome from anywhere made safe. Its dna is the truth: what shows is worked out from it again, whatever
 * the genome claims to look like. Without valid dna it becomes a purebred animal of the looks it claims, with
 * numbers clamped, parts from the lists and colours from the palettes.
 * @param {Partial<Record<keyof Genome, unknown>>} [g]
 * @returns {Genome}
 */
export function cleanGenome(g = {}) {
  const alleles = allelesOf(g);
  return {
    name: String(g.name || 'Beast').slice(0, NAME_LENGTH),
    // gen may be anything; Math.round turns what is not a number into NaN, and NaN into generation 1
    gen: clamp(Math.round(/** @type {number} */ (g.gen)) || 1, 1, 99),
    ...express(alleles),
    dna: encodeDna(alleles),
  };
}

/**
 * The traits a mount carries without showing them (see carried() in joust-genes.js): none for a purebred.
 * @param {Pick<Genome, 'dna'>} genome
 */
export const carriedBy = (genome) => carried(decodeDna(genome.dna));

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
    trip: r2(Math.min(MAX_TRIP, g.claw + g.spike * 0.7 + g.arm * ARM.trip)),
    armour: r2(Math.min(MAX_ARMOUR, g.shell * 0.5 + g.spike * 0.25)),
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

// ------------------------------------------------------------------ couching the lance: the player's part
// The knight carries his lance upright. While the player holds a finger on the phone he lowers ("couches")
// it; letting go raises it again. How the lance is set at the moment the knights meet decides the quality of
// his strike. Horns, claws and spikes are the mount's own and do not care.
/**
 * The timing rules, all in ms.
 * - swingMs: lowering the lance takes this long, and so does raising it.
 * - autoMs: a knight whose player is not holding this long before the meet lowers the lance by himself. That
 *   is too late for a clean strike (the lance is still swinging when they meet), so a player who never
 *   touches the phone, or presses too late, gets a glancing blow.
 * - perfect: the lance has been set for between these two times when they meet (a negative time: it is still
 *   that far from set). The latest moment to press that is not too late.
 * - goodMs: set for up to this long is a good strike.
 * - tiredMs: set for longer than goodMs the arm tires and the tip wobbles, more and more until this.
 * - creditMs: a touch counts from the time the phone says it happened (its synced clock), but at most this
 *   long before the server heard of it.
 * - settleMs: the server decides a duel this long after the meet, so that touches still under way count.
 * - stopMs: the knights hold still for this long when they meet (a hit stop); the phones have the outcome
 *   before it ends.
 */
export const COUCH = {
  swingMs: 500,
  autoMs: 440,
  perfect: [-40, 200],
  goodMs: 900,
  tiredMs: 2400,
  creditMs: 120,
  settleMs: 120,
  stopMs: 280,
};
/** A lance lowered less than this share of the way at the meet is not on target at all. */
const COUCH_MISS = 0.5;
/** A player's touches beyond this many in one charge are ignored. */
export const MAX_HOLD_EVENTS = 24;
/**
 * What the quality of a strike does to the lance: a factor on its power and one on how far its point wanders.
 * `early` runs from its own values to those of `tired` as the arm tires.
 */
export const STRIKES = {
  perfect: { power: 1.1, wobble: 0.5 },
  good: { power: 1.05, wobble: 0.75 },
  early: { power: 1, wobble: 1 },
  tired: { power: 0.9, wobble: 1.4 },
  late: { power: 0.88, wobble: 1.25 },
};
/** A strike with no timing in it: what a duel is resolved with when nobody says otherwise. @type {Strike} */
export const PLAIN_STRIKE = { q: 'plain', c: 1, power: 1, wobble: 1, hit: true };

/**
 * Where the lance is at time `at`, given the player's touches and when the knights meet.
 * @param {HoldEvent[]} events  [time, 1 finger down | 0 finger up], in order of time
 * @param {number} at  ms
 * @param {number} meet  when the knights meet, ms
 * @returns {Couch}
 */
export function couchAt(events, at, meet) {
  const autoAt = meet - COUCH.autoMs;
  /** @type {{ t: number, down: boolean, auto: boolean }[]} */
  const steps = events.filter((e) => e[0] <= at).map((e) => ({ t: e[0], down: !!e[1], auto: false }));
  if (autoAt <= at) {
    // the knight's own reflex takes its place among the touches
    const after = steps.findIndex((step) => step.t > autoAt);
    steps.splice(after < 0 ? steps.length : after, 0, { t: autoAt, down: true, auto: true });
  }
  let c = 0;
  let down = false;
  let auto = false;
  let touched = false;
  /** @type {number | null} */
  let setAt = null;
  let t = steps.length ? steps[0].t : at;
  /** Let the lance swing until `to`. @param {number} to */
  const swing = (to) => {
    const dt = Math.max(0, to - t);
    if (down) {
      const need = (1 - c) * COUCH.swingMs;
      if (dt >= need) {
        if (c < 1 || setAt === null) setAt = t + need;
        c = 1;
      } else c += dt / COUCH.swingMs;
    } else if (dt > 0) {
      c = Math.max(0, c - dt / COUCH.swingMs);
      setAt = null;
    }
    t = Math.max(t, to);
  };
  for (const step of steps) {
    swing(step.t);
    if (step.auto) {
      if (!down) auto = true;
      down = true;
    } else {
      touched = true;
      if (!step.down) auto = false;
      down = step.down;
    }
  }
  swing(at);
  return { c, down, auto, touched, setFor: setAt !== null ? at - setAt : -(1 - c) * COUCH.swingMs };
}

/**
 * The quality of a knight's strike, from his player's touches and the moment the knights meet.
 * 'perfect' and 'good': the lance was set in time. 'early': set so long ago that the arm has tired. 'late':
 * still swinging down (or up again) at the meet: a glancing blow, or no hit at all when it is less than half
 * way down. 'auto': the same glancing blow, for a player who never touched the phone.
 * @param {HoldEvent[]} events
 * @param {number} meet  ms
 * @returns {Strike}
 */
export function strikeOf(events, meet) {
  const { c, auto, touched, setFor } = couchAt(events, meet, meet);
  if (auto || setFor < COUCH.perfect[0]) {
    // not set, or only lowered by the knight himself (also after the player let go): a glancing blow,
    // weaker the further the lance still has to go
    const autoC = COUCH.autoMs / COUCH.swingMs;
    const share = clamp((c - COUCH_MISS) / (autoC - COUCH_MISS));
    return {
      q: auto && !touched ? 'auto' : 'late',
      c: r2(c),
      power: r2(STRIKES.late.power * share),
      wobble: STRIKES.late.wobble,
      hit: c >= COUCH_MISS,
    };
  }
  if (setFor <= COUCH.perfect[1]) return { q: 'perfect', c: 1, ...STRIKES.perfect, hit: true };
  if (setFor <= COUCH.goodMs) return { q: 'good', c: 1, ...STRIKES.good, hit: true };
  const tired = clamp((setFor - COUCH.goodMs) / (COUCH.tiredMs - COUCH.goodMs));
  return {
    q: 'early',
    c: 1,
    power: r2(STRIKES.early.power + (STRIKES.tired.power - STRIKES.early.power) * tired),
    wobble: r2(STRIKES.early.wobble + (STRIKES.tired.wobble - STRIKES.early.wobble) * tired),
    hit: true,
  };
}

/**
 * When to press for each quality, as ms before the meet: [earliest, latest]. For the cue on the phone.
 * A press between `good` and `perfect` is good, one inside `perfect` is perfect, anything later is late.
 */
export const PRESS_WINDOWS = {
  good: [COUCH.swingMs + COUCH.goodMs, COUCH.swingMs + COUCH.perfect[1]],
  perfect: [COUCH.swingMs + COUCH.perfect[1], COUCH.swingMs + COUCH.perfect[0]],
};

// ------------------------------------------------------------------ the duel: the approach
/**
 * The angle a knight tips his lance to, to point at where the other knight's saddle normally is.
 * @param {{ h: number }} att
 * @param {number} targetHeight  the middle of what he aims at, track units above the ground
 */
const aimAt = (att, targetHeight) =>
  clamp((Math.atan2(targetHeight - att.h - SHOULDER, LANCE) * 180) / Math.PI, -AIM_MAX, AIM_MAX);

/**
 * When a mount that starts at 0 (and, with `kb`, one coming the other way) has covered `gap` track units.
 * @param {Kit} ka
 * @param {Kit | null} kb
 * @param {number} gap
 */
function meetTime(ka, kb, gap) {
  let t = 0;
  while (t < MAX_CHARGE_SECONDS && !(runX(ka, t) + (kb ? runX(kb, t) : 0) >= gap)) t += CONTACT_STEP;
  return Math.round(t * 1000) / 1000;
}

/**
 * The approach of a duel: everything that is fixed the moment the charge starts, so that the phones can
 * animate it. When the knights meet (impactT, seconds after the start), the phase of each mount's hop, and
 * the angle each knight will lower his lance to.
 * @param {Genome} ga
 * @param {Genome} gb
 * @param {number} [seed]
 * @returns {Approach}
 */
export function approach(ga, gb, seed = 1) {
  const R = rng(seed);
  const ka = kitOf(ga, r2(R.range(0, 6.28)));
  const kb = kitOf(gb, r2(R.range(0, 6.28)));
  return {
    // they meet when the lance tips reach the other knight
    impactT: meetTime(ka, kb, TRACK - 2 * BODY - LANCE),
    seed,
    phases: { a: ka.phase, b: kb.phase },
    aims: { a: Math.round(aimAt(ka, kb.h + TORSO)), b: Math.round(aimAt(kb, ka.h + TORSO)) },
  };
}

// ------------------------------------------------------------------ the duel: the blows
/**
 * One knight's blow on the other at the moment they meet.
 * @param {ReturnType<typeof rng>} R
 * @param {Kit & { shield: number, plate: number }} att  the attacker
 * @param {Kit & { shield: number, plate: number }} def  the defender
 * @param {number} yAtt  saddle heights right now, hop included
 * @param {number} yDef
 * @param {number} vAtt  speeds right now
 * @param {number} vDef
 * @param {Strike} skill  how well the attacker's lance was set (see strikeOf)
 */
function strike(R, att, def, yAtt, yDef, vAtt, vDef, skill) {
  const closing = vAtt + CLOSING_SHARE * vDef;
  // the knight tips the lance toward where the opponent's saddle normally is; a hop at the wrong moment is
  // what makes it miss
  const aim = aimAt(att, def.h + TORSO);
  // how far above (or below) the middle of the target the lance point arrives
  const dh =
    att.h +
    (yAtt - att.h) * HOP_FOLLOW +
    SHOULDER +
    LANCE * Math.sin(radians(aim)) +
    R.range(-1, 1) * AIM_WOBBLE * skill.wobble -
    (yDef + TORSO);
  const edge = TARGET + GLANCE_MARGIN;
  const hit = skill.hit && Math.abs(dh) <= edge;
  const lance = hit
    ? KP *
      skill.power *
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
    q: skill.q,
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
 *
 * `skill` says how well each knight had his lance set when they met (see strikeOf): it scales the lance,
 * never the horns. Without it both strike plainly, which is also what the balance of the mounts is tuned for.
 * @param {Genome} ga
 * @param {Genome} gb
 * @param {number} [seed]
 * @param {string[]} [gearA]
 * @param {string[]} [gearB]
 * @param {{ a?: Strike, b?: Strike }} [skill]
 * @returns {DuelResult}
 */
export function resolveDuel(ga, gb, seed = 1, gearA = [], gearB = [], skill = {}) {
  const R = rng(seed);
  const phaseA = r2(R.range(0, 6.28));
  const phaseB = r2(R.range(0, 6.28));
  const ka = armoured(kitOf(ga, phaseA), gearA);
  const kb = armoured(kitOf(gb, phaseB), gearB);

  // charge until the lance tips reach the other knight
  const t = meetTime(ka, kb, TRACK - 2 * BODY - LANCE);

  const va = Math.max(MIN_IMPACT_SPEED, runV(ka, t));
  const vb = Math.max(MIN_IMPACT_SPEED, runV(kb, t));
  const ya = ka.h + hopY(ka, t);
  const yb = kb.h + hopY(kb, t);
  // how well each knight happens to sit at this moment
  const luckA = 0.65 + 0.7 * R();
  const luckB = 0.65 + 0.7 * R();
  const blowA = strike(R, ka, kb, ya, yb, va, vb, skill.a || PLAIN_STRIKE); // a's blow on b
  const blowB = strike(R, kb, ka, yb, ya, vb, va, skill.b || PLAIN_STRIKE);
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
    impactT: t,
    seed,
    phases: { a: ka.phase, b: kb.phase },
    aims: { a: blowA.aim, b: blowB.aim },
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

// ------------------------------------------------------------------ after the meet: falls and marks
/**
 * How an unseated knight flies: gravity (track units per second squared), how long he drifts sideways
 * (seconds), and how far above the saddle he sat when the blow came (track units; the art's SEAT_HEIGHT).
 */
export const FLIGHT = { gravity: 60, drift: 2.2, seat: 2 };

/**
 * Where and when a thrown knight comes down: seconds after the blow, and how far along the track from
 * where he was hit.
 * @param {Launch} fly
 * @param {number} saddle  saddle height, track units
 */
export function landing(fly, saddle) {
  const y0 = saddle + FLIGHT.seat;
  const t = (fly.vy + Math.sqrt(fly.vy * fly.vy + 2 * FLIGHT.gravity * y0)) / FLIGHT.gravity;
  return { t, dx: fly.vx * Math.min(t, FLIGHT.drift) };
}

/**
 * How much blood a blow draws from the knight who takes it: 0 none (a miss), 1 a few drops (a glancing
 * blow), 2 a spray (a clean hit), 3 a big fan (a perfect strike, or one that unseats).
 * @param {DuelSide} blow  the side that struck
 * @param {DuelSide} struck  the side that took it
 */
export function bloodLevel(blow, struck) {
  if (!blow.hit && !blow.gored) return 0;
  if (struck.falls || (blow.hit && blow.q === 'perfect')) return 3;
  if (!blow.hit || blow.q === 'late' || blow.q === 'auto') return 1;
  return 2;
}

/**
 * What a duel leaves on the field, small enough to keep in the public state for the whole game: the phones
 * work the stains out from it (games/joust.blood.js), so a phone that joins late sees the same field.
 * [round, lane, lanes that round, lane need that round, seed, a's track x at the meet, saddle height of a,
 * of b, blood level on a, on b, where a landed (track x, -1: stayed on), where b landed]
 * @param {{ round: number, lane: number, lanes: number, need: number }} where
 * @param {Genome} ga
 * @param {Genome} gb
 * @param {DuelResult} result
 * @returns {number[]}
 */
export function duelMark(where, ga, gb, result) {
  const ka = kitOf(ga, result.phases.a);
  const kb = kitOf(gb, result.phases.b);
  const xa = runX(ka, result.impactT);
  const xb = TRACK - runX(kb, result.impactT);
  /** @param {DuelSide} side @param {number} x @param {Kit} kit */
  const landed = (side, x, kit) =>
    side.fly ? Math.round(clamp(x + landing(side.fly, kit.h).dx, 1, TRACK - 1) * 10) / 10 : -1;
  return [
    where.round,
    where.lane,
    where.lanes,
    where.need,
    result.seed,
    Math.round(xa * 10) / 10,
    ka.h,
    kb.h,
    bloodLevel(result.b, result.a),
    bloodLevel(result.a, result.b),
    landed(result.a, xa, ka),
    landed(result.b, xb, kb),
  ];
}
/** A game keeps the marks of at most this many duels (the oldest go first): five rounds of a full table. */
export const MAX_MARKS = 24;

// ------------------------------------------------------------------ how much lane a table of mounts needs
/** A knight holds his lance at most this far above the saddle, track units. */
const HAND_RISE = 2.3;
/** The tallest mount of a table still carries its lance at least this upright, degrees above level. */
export const CARRY_FIT = 40;
/** Free space kept above the highest point, track units. */
const LANE_HEADROOM = 1;

/**
 * How high a lane has to be above its ground line for these mounts, in track units: the tallest of them with
 * its knight, its highest hop and a lance carried upright enough to read as carried. The server works this
 * out once per round and sends it along, so that every phone draws the round at the same scale.
 * @param {Genome[]} genomes
 */
export function laneNeed(genomes) {
  const tip = (LANCE + 0.5) * Math.sin(radians(CARRY_FIT));
  let need = 0;
  for (const g of genomes) {
    const s = stats(g);
    need = Math.max(need, s.h + HAND_RISE + s.hop + tip, geom(g).top / PX + s.hop);
  }
  return r2(need + LANE_HEADROOM);
}

// ------------------------------------------------------------------ the quintain: practice on a bye
/**
 * A player with nobody to joust against rides at a quintain instead: a post with a shield on it, this far
 * down the track, its middle this high. A clean strike earns coins.
 */
export const QUINTAIN = { x: 60, h: 6.4, half: 1.5, wobble: 1.6, coins: { perfect: 2, good: 1 } };

/**
 * The approach of a practice run: when the lance reaches the quintain, and the angle it is lowered to.
 * @param {Genome} ga
 * @param {number} [seed]
 * @returns {Approach}
 */
export function practiceApproach(ga, seed = 1) {
  const R = rng(seed);
  const ka = kitOf(ga, r2(R.range(0, 6.28)));
  return {
    impactT: meetTime(ka, null, QUINTAIN.x - BODY - LANCE),
    seed,
    phases: { a: ka.phase, b: 0 },
    aims: { a: Math.round(aimAt(ka, QUINTAIN.h)), b: 0 },
  };
}

/**
 * A practice run to its end: whether the lance hit the shield, and the coins that earns. Nobody falls. The
 * result has the shape of a duel's so that the phones play it back the same way; its b side is empty.
 * @param {Genome} ga
 * @param {number} seed
 * @param {Strike} [skill]
 * @returns {DuelResult & { coins: number }}
 */
export function resolvePractice(ga, seed = 1, skill = PLAIN_STRIKE) {
  const run = practiceApproach(ga, seed);
  const R = rng(seed + 1);
  const dh = R.range(-1, 1) * AIM_WOBBLE * QUINTAIN.wobble * skill.wobble;
  const hit = skill.hit && Math.abs(dh) <= QUINTAIN.half;
  const coins = hit && (skill.q === 'perfect' || skill.q === 'good') ? QUINTAIN.coins[skill.q] : 0;
  /** @param {boolean} landed @returns {DuelSide} */
  const side = (landed) => ({
    aim: landed ? run.aims.a : 0,
    hit: landed,
    dh: landed ? r2(dh) : 0,
    gored: false,
    power: 0,
    stab: 0,
    falls: false,
    fly: null,
  });
  return {
    ...run,
    a: { ...side(hit), aim: run.aims.a, q: skill.q },
    b: side(false),
    outcome: 'practice',
    coins,
  };
}

/** @type {Record<Outcome, [number, number]>} */
const POINTS = {
  a: [3, 0],
  b: [0, 3],
  tie: [1, 1],
  pass: [1, 1],
  clashA: [2, 0],
  clashB: [0, 2],
  practice: [2, 0],
};

/**
 * Points for one duel: [a, b]. Falling loses, a clean win is 3, a clash win 2, everything else (tie, double
 * miss) 1 each. A practice run at the quintain (a bye) is worth BYE_POINTS.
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
/** The most options a player is ever offered: keeping, seven other players and three wild partners. */
export const MAX_OPTIONS = 11;
/** The upper end of the seeds for the crosses among the wild partners. */
const WILD_SEED_RANGE = 2 ** 30;

/**
 * A rare trait: one that only shows when both copies of its gene agree, so that bloodlines mostly carry it
 * hidden. `kind` is what sort it is, `gene` where it sits and `value` what shows (for a feature: anything).
 * @typedef {{ key: string, kind: 'feature' | 'coat' | 'colour', gene: 'wing' | 'shell' | 'trunk' | 'spike' | 'coat' | 'c1', value?: string }} RareTrait
 */
/**
 * The rare traits the wild partners bring to the table: the recessive features, the coats at the recessive
 * end of the dominance table (anything but plain and a pale belly) and the light coat colours.
 * @type {RareTrait[]}
 */
export const RARE_TRAITS = [
  { key: 'wing', kind: 'feature', gene: 'wing' },
  { key: 'shell', kind: 'feature', gene: 'shell' },
  { key: 'trunk', kind: 'feature', gene: 'trunk' },
  { key: 'spike', kind: 'feature', gene: 'spike' },
  { key: 'stripe', kind: 'coat', gene: 'coat', value: 'stripe' },
  { key: 'bare', kind: 'coat', gene: 'coat', value: 'bare' },
  { key: 'band', kind: 'coat', gene: 'coat', value: 'band' },
  { key: 'patch', kind: 'coat', gene: 'coat', value: 'patch' },
  { key: 'spots', kind: 'coat', gene: 'coat', value: 'spots' },
  { key: 'white', kind: 'colour', gene: 'c1', value: 'white' },
  { key: 'cream', kind: 'colour', gene: 'c1', value: 'cream' },
  { key: 'silver', kind: 'colour', gene: 'c1', value: 'silver' },
  { key: 'pink', kind: 'colour', gene: 'c1', value: 'pink' },
  { key: 'gold', kind: 'colour', gene: 'c1', value: 'gold' },
];
/** The kinds of rare trait, in the order the wild partners of round 2 take them. */
const RARE_KINDS = /** @type {RareTrait['kind'][]} */ (['feature', 'coat', 'colour']);
/** A rare trait that a mount at the table has a copy of is this many times as likely to turn up, per mount. */
const CARRIED_PULL = 2;
/** A bred wild partner shows this many recessive features. */
const WILD_FEATURES = 2;
/** How many litters a breeder of wild animals goes through to get a trait to show, before giving up. */
const RARE_LITTERS = 1500;

/**
 * Whether a mount shows a rare trait. All it needs of the mount is what shows.
 * @param {Pick<Genome, RareTrait['gene']>} genome
 * @param {RareTrait} trait
 */
export function showsTrait(genome, trait) {
  if (trait.kind === 'feature') return /** @type {number} */ (genome[trait.gene]) > 0;
  if (trait.kind === 'coat') return genome.coat === trait.value;
  return genome.c1 === COAT_COLOURS[/** @type {string} */ (trait.value)];
}

/**
 * Whether a genotype has a copy of a rare trait to hand on, shown or hidden.
 * @param {import('./joust-types.js').Alleles} alleles
 * @param {RareTrait} trait
 */
function hasCopy(alleles, trait) {
  return alleles[trait.gene].some((copy) =>
    trait.kind === 'feature' ? /** @type {number} */ (copy) > 0 : copy === trait.value,
  );
}

/**
 * Whether a genotype has both copies of a rare trait, so that every child gets one.
 * @param {import('./joust-types.js').Alleles} alleles
 * @param {RareTrait} trait
 */
function hasBoth(alleles, trait) {
  return alleles[trait.gene].every((copy) =>
    trait.kind === 'feature' ? /** @type {number} */ (copy) > 0 : copy === trait.value,
  );
}

/** The starting animals that show a rare trait. @param {RareTrait} trait */
const showing = (trait) => SPECIES_KEYS.filter((key) => showsTrait(SPECIES[key], trait));

/**
 * `count` different rare traits of a kind, in a random order (all of them when there are no more). A trait
 * that mounts at the table have a copy of tends to come first: that is the partner their riders are waiting
 * for.
 * @param {ReturnType<typeof rng>} R
 * @param {RareTrait['kind']} kind
 * @param {number} count
 * @param {import('./joust-types.js').Alleles[]} herd  the genotypes of the mounts at the table
 * @returns {RareTrait[]}
 */
function rareTraits(R, kind, count, herd) {
  const pool = RARE_TRAITS.filter((trait) => trait.kind === kind);
  /** @type {RareTrait[]} */
  const picked = [];
  while (picked.length < count && pool.length) {
    const weights = pool.map(
      (trait) => 1 + CARRIED_PULL * herd.filter((alleles) => hasCopy(alleles, trait)).length,
    );
    let draw = R.range(
      0,
      weights.reduce((sum, weight) => sum + weight, 0),
    );
    const at = weights.findIndex((weight) => (draw -= weight) < 0);
    picked.push(...pool.splice(at < 0 ? pool.length - 1 : at, 1));
  }
  return picked;
}

/**
 * A wild animal bred to show rare traits, the way a breeder would get one. It starts as a starting animal
 * that has the first trait. For every further trait a starting animal that has it is crossed in, and two of
 * the children are bred with each other until a grandchild has both copies of everything wanted so far and
 * shows it (one in four for each trait only one grandparent had). So it is a real cross of real animals, with
 * whatever else its ancestors gave it, and it hands every one of its rare traits on. Should a line run out of
 * litters, the animal bred so far stands in.
 * @param {ReturnType<typeof rng>} R
 * @param {RareTrait[]} traits
 * @returns {Genome}
 */
export function rareWild(R, traits) {
  let line = starter(R.pick(showing(traits[0])));
  /** @type {RareTrait[]} */
  const fixed = [];
  for (const trait of traits) {
    fixed.push(trait);
    if (showsTrait(line, trait)) continue;
    // the animal crossed in: one that has the trait, and of those one that keeps most of what is there
    const donors = showing(trait).filter((key) => SPECIES[key].name !== line.name);
    /** @param {string} key */
    const keeps = (key) => fixed.filter((had) => showsTrait(SPECIES[key], had)).length;
    const most = Math.max(...donors.map(keeps));
    const donor = starter(R.pick(donors.filter((key) => keeps(key) === most)));
    // two of their children that got a copy of everything (a child now and then misses one)
    let firstCross = line;
    const pair = [];
    for (let litter = 0; litter < RARE_LITTERS && pair.length < 2; litter++) {
      firstCross = breed(line, donor, R.int(WILD_SEED_RANGE));
      const alleles = allelesOf(firstCross);
      if (fixed.every((had) => hasCopy(alleles, had))) pair.push(alleles);
    }
    let bred = false;
    for (let litter = 0; litter < RARE_LITTERS && pair.length === 2 && !bred; litter++) {
      const alleles = cross(pair[0], pair[1], R);
      const shown = express(alleles);
      if (fixed.every((had) => showsTrait(shown, had) && hasBoth(alleles, had))) {
        // brother and sister have the same name, and so has their child
        line = { name: firstCross.name, gen: firstCross.gen + 1, ...shown, dna: encodeDna(alleles) };
        bred = true;
      }
    }
    // out of litters: the line goes on without this trait
    if (!bred) fixed.pop();
  }
  return line;
}

/**
 * The wild partners on offer in a round: the route to the recessive traits, which a table of dominant mounts
 * would otherwise almost never show.
 *
 *   round 2       purebred starting animals, each picked for a rare trait it shows: one for a recessive
 *                 feature (wings, shell, trunk, quills), one for a rare coat, one for a light colour. A child
 *                 of one carries the trait hidden.
 *   round 3 on    bred animals that show their rare traits with both copies (see rareWild): each has two
 *                 recessive features and a rare coat, and no two of a round the same ones, so two of them
 *                 show all four features between them. Whoever carries one hidden finds a match: half of
 *                 their children show it. The last partner is a lab escapee instead (from LAB_ROUND on).
 *
 * Which traits, and on which animals, changes from round to round and from table to table; rare coats and
 * colours that mounts at the table have a copy of come up more often.
 *
 * @param {ReturnType<typeof rng>} R  the game's random numbers
 * @param {number} round
 * @param {number} count
 * @param {Genome[]} [mounts]  the mounts at the table
 * @returns {Genome[]}
 */
export function wildPartners(R, round, count, mounts = []) {
  if (round <= 1 || count <= 0) return [];
  const herd = mounts.map(allelesOf);
  if (round < LAB_ROUND) {
    /** @type {Genome[]} */
    const wild = [];
    for (let i = 0; i < count; i++) {
      /** @param {RareTrait} trait */
      const fresh = (trait) =>
        showing(trait).filter((key) => !wild.some((g) => g.name === SPECIES[key].name));
      // the first trait drawn that an animal not yet on offer shows
      const traits = rareTraits(R, RARE_KINDS[i % RARE_KINDS.length], RARE_TRAITS.length, herd);
      const trait = traits.find((drawn) => fresh(drawn).length > 0) ?? traits[0];
      wild.push(starter(R.pick(fresh(trait).length ? fresh(trait) : showing(trait))));
    }
    return wild;
  }
  const bred = count - 1;
  // the features are dealt round like cards, so that the partners of a round differ as much as they can
  const features = rareTraits(R, 'feature', bred * WILD_FEATURES, herd);
  const coats = rareTraits(R, 'coat', bred, herd);
  const wild = Array.from({ length: bred }, (_, i) => {
    const mine = Array.from({ length: WILD_FEATURES }, (_, j) => features[(i + j * bred) % features.length]);
    return rareWild(R, [...new Set(mine), coats[i % coats.length]]);
  });
  return [...wild, starter(R.pick(LAB_KEYS))];
}

/**
 * What a wild partner is called on its slide.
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
