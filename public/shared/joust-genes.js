// @ts-check
// Tiny Joust genetics: how a mount inherits. Pure functions, no clocks.
//
// A mount has two copies (alleles) of every gene, one from each parent, and hands one of the two, picked at
// random, to each child. That is its genotype. What shows (its phenotype) follows from the two copies by the
// rules in DOMINANCE below: the painter and the duel only ever read what shows.
//
//   body shape      legs, neck, bulk, len: the two copies blend, like height in people
//   features        horns, wings, shell, a booster...: a copy is "none" or a size. A dominant feature shows
//                   when either copy has it, a recessive one only when both have
//   either/or parts head, feet, tail, coat, build, two or four legs: the more dominant copy shows
//   colours         coat and second colour, each one of a few named colours: the more dominant copy shows
//
// The copy that does not show rides along hidden and can come back in a grandchild (see carried()).
//
// On the wire the genotype is one short string, `dna` (see encodeDna). Whoever receives a mount works out
// what shows from the dna again (cleanGenome in joust-model.js): the dna is the truth, the rest is derived.

/** @typedef {import('./joust-types.js').GeneKey} GeneKey */
/** @typedef {import('./joust-types.js').Parts} Parts */
/** @typedef {import('./joust-types.js').PartKey} PartKey */
/** @typedef {import('./joust-types.js').LocusKey} LocusKey */
/** @typedef {import('./joust-types.js').Allele} Allele */
/** @typedef {import('./joust-types.js').Alleles} Alleles */
/** @typedef {import('./joust-types.js').Carried} Carried */
/** @typedef {import('./joust-types.js').Random} Random */

// ------------------------------------------------------------------ the genes
/** The genes of the body shape, all 0..1. They blend. @type {GeneKey[]} */
export const SHAPE_GENES = ['legs', 'neck', 'bulk', 'len'];
/** The features of flesh and bone: there (a size, up to 1) or not (0). @type {GeneKey[]} */
export const FEATURE_GENES = [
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
/** Every gene of flesh and bone. @type {GeneKey[]} */
export const BODY_GENES = [...SHAPE_GENES, ...FEATURE_GENES];
/**
 * The features of the workshop: a booster on the rump, wheels for legs, pogo legs and a claw arm. No starting
 * animal has any; they come into the game with the lab escapees.
 * @type {GeneKey[]}
 */
export const BIONIC_GENES = ['jet', 'wheel', 'spring', 'arm'];
/** Every numeric gene. @type {GeneKey[]} */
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
export const PART_KEYS = /** @type {PartKey[]} */ (Object.keys(PARTS));

/**
 * The coat colours, the most dominant first: dark over light, as in real fur.
 * @type {Record<string, string>}
 */
export const COAT_COLOURS = {
  black: '#3e3454',
  brown: '#8a5a44',
  grey: '#9492c0',
  purple: '#7a6a9c',
  green: '#57ac58',
  red: '#e8505c',
  tan: '#c98c5c',
  ginger: '#e8a45a',
  gold: '#f0c98a',
  pink: '#f0909e',
  silver: '#d8d4d0',
  cream: '#f0dcae',
  white: '#f5efe4',
};
/**
 * The second colours (belly, patches, stripes, shell, beak), the most dominant first.
 * @type {Record<string, string>}
 */
export const SECOND_COLOURS = {
  dark: '#3e3454',
  rust: '#cc6c3c',
  red: '#e8505c',
  orange: '#ffa53c',
  ochre: '#d9aa62',
  pink: '#ee8aa2',
  lilac: '#d3a8f5',
  lime: '#cfe08a',
  rose: '#f9c4d0',
  mist: '#d6d6e4',
  straw: '#f3e2a0',
  peach: '#f3d4b4',
  bone: '#f6e3c0',
  ivory: '#fff3dc',
};
/** The two colour genes and their palettes. */
const COLOURS = { c1: COAT_COLOURS, c2: SECOND_COLOURS };
const COLOUR_KEYS = /** @type {('c1' | 'c2')[]} */ (Object.keys(COLOURS));
/** Every gene, in the order the dna string has them (see encodeDna). */
const LOCI = /** @type {LocusKey[]} */ ([...GENES, ...PART_KEYS, ...COLOUR_KEYS]);

// ------------------------------------------------------------------ what is dominant
/**
 * The whole table of what shows when the two copies of a gene differ.
 *
 * `blend`: body shape. 0.5 is halfway between the two copies; legs lean toward the longer copy.
 * `dominant`: features that show when either copy has them, at the size of the larger copy.
 * `recessive`: features that need both copies, and show at the size of the smaller one.
 * The lists under head, feet, tail, quad, build and coat, and the two palettes above: the most dominant
 *   value first. Of two different copies the one further up the list shows.
 *
 * The lists are mixed on purpose, so that no animal wins everywhere: a goose passes on its beak and its
 * webbed feet but hides its wings and its white coat, a goat shows its horns and hides its muzzle.
 */
export const DOMINANCE = {
  blend: /** @type {Record<string, number>} */ ({ legs: 0.65, neck: 0.5, bulk: 0.5, len: 0.5 }),
  dominant: ['horns', 'antler', 'nose', 'tusk', 'ears', 'claw', 'hop', 'jet', 'wheel', 'spring', 'arm'],
  recessive: ['wing', 'shell', 'trunk', 'spike'],
  head: ['jaw', 'beak', 'snout', 'wide', 'round', 'point', 'muzzle', 'plain', 'stalk'],
  feet: ['web', 'hoof', 'crab', 'pad'],
  tail: ['long', 'thick', 'stub', 'curl', 'puff', 'feather', 'none'],
  quad: [1, 0],
  build: ['box', 'cat', 'bird', 'deer', 'low', 'round'],
  coat: ['plain', 'belly', 'spots', 'patch', 'band', 'bare', 'stripe'],
  c1: Object.keys(COAT_COLOURS),
  c2: Object.keys(SECOND_COLOURS),
};

/** Whether one copy of a feature is enough for it to show. @param {string} key */
const isDominant = (key) => DOMINANCE.dominant.includes(key);

/**
 * Of two copies of an either/or gene, the one that shows: the one further up its dominance list.
 * @param {Allele[]} order  the most dominant first
 * @param {Allele} a
 * @param {Allele} b
 */
const dominantOf = (order, a, b) => (order.indexOf(a) <= order.indexOf(b) ? a : b);

/** The dominance list of an either/or part or a colour. @param {PartKey | 'c1' | 'c2'} key @returns {Allele[]} */
const orderOf = (key) => DOMINANCE[key];

// ------------------------------------------------------------------ inheritance
/** A body-shape copy drifts by up to this much each time it is passed on. */
const DRIFT = 0.04;
/** One child in this many gets a mutation: one copy of one gene changes. */
export const MUTATION_CHANCE = 1 / 8;
/** A feature that appears by mutation has a size in this range. */
const MUTANT_SIZE = [0.5, 1];
/** The genes a mutation can touch. Never a bionic one: machine parts only come from an animal that has them. */
const MUTABLE = /** @type {LocusKey[]} */ ([...FEATURE_GENES, ...PART_KEYS, ...COLOUR_KEYS]);

/** @param {number} v */
const clamp01 = (v) => Math.max(0, Math.min(1, v));
/** Round to two decimals. @param {number} v */
const r2 = (v) => Math.round(v * 100) / 100;

/** Every value a copy of an either/or gene or a colour gene can have. @param {LocusKey} key @returns {Allele[]} */
function valuesOf(key) {
  if (key === 'c1' || key === 'c2') return Object.keys(COLOURS[key]);
  return PARTS[/** @type {PartKey} */ (key)];
}

/**
 * A mutation: one copy of one gene changes. A feature appears (as a hidden copy, if it is recessive) or is
 * lost; a part or a colour becomes another one.
 * @param {Random} R
 * @param {Alleles} alleles  changed in place
 */
function mutate(R, alleles) {
  const key = /** @type {LocusKey} */ (R.pick(MUTABLE));
  const copy = /** @type {0 | 1} */ (R.int(2));
  const old = alleles[key][copy];
  if (typeof old === 'number' && FEATURE_GENES.includes(/** @type {GeneKey} */ (key))) {
    alleles[key][copy] = old > 0 ? 0 : r2(R.range(MUTANT_SIZE[0], MUTANT_SIZE[1]));
  } else {
    alleles[key][copy] = R.pick(valuesOf(key).filter((value) => value !== old));
  }
}

/**
 * The genotype of a child: for every gene one copy from each parent, picked at random. Body-shape copies
 * drift a little on the way, and now and then one copy mutates. Same parents and random numbers, same child.
 * @param {Alleles} a
 * @param {Alleles} b
 * @param {Random} R
 * @returns {Alleles}
 */
export function cross(a, b, R) {
  const child = /** @type {Alleles} */ ({});
  for (const key of LOCI) {
    /** @type {Allele} */
    let fromA = a[key][R.int(2)];
    /** @type {Allele} */
    let fromB = b[key][R.int(2)];
    if (SHAPE_GENES.includes(/** @type {GeneKey} */ (key))) {
      fromA = r2(clamp01(/** @type {number} */ (fromA) + R.range(-DRIFT, DRIFT)));
      fromB = r2(clamp01(/** @type {number} */ (fromB) + R.range(-DRIFT, DRIFT)));
    }
    child[key] = [fromA, fromB];
  }
  if (R.chance(MUTATION_CHANCE)) mutate(R, child);
  return child;
}

/**
 * What shows of a genotype: every gene, every part and both colours ("#rrggbb"), by the rules of DOMINANCE.
 * @param {Alleles} alleles
 * @returns {Record<GeneKey, number> & Parts & { c1: string, c2: string }}
 */
export function express(alleles) {
  /** @type {Record<string, Allele>} */
  const shown = {};
  for (const key of SHAPE_GENES) {
    const [a, b] = /** @type {[number, number]} */ (alleles[key]);
    const low = Math.min(a, b);
    shown[key] = r2(low + (Math.max(a, b) - low) * DOMINANCE.blend[key]);
  }
  for (const key of [...FEATURE_GENES, ...BIONIC_GENES]) {
    const [a, b] = /** @type {[number, number]} */ (alleles[key]);
    shown[key] = isDominant(key) ? Math.max(a, b) : Math.min(a, b);
  }
  for (const key of PART_KEYS) shown[key] = dominantOf(orderOf(key), ...alleles[key]);
  for (const key of COLOUR_KEYS) shown[key] = COLOURS[key][dominantOf(orderOf(key), ...alleles[key])];
  return /** @type {Record<GeneKey, number> & Parts & { c1: string, c2: string }} */ (shown);
}

/**
 * The named colour nearest to a "#rrggbb" (for animals written down by what they look like).
 * @param {Record<string, string>} palette
 * @param {string} hex
 */
function nearestColour(palette, hex) {
  /** @param {string} colour */
  const channels = (colour) => [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16));
  const wanted = channels(hex);
  let best = '';
  let bestDistance = Infinity;
  for (const [name, colour] of Object.entries(palette)) {
    const distance = channels(colour).reduce((sum, value, i) => sum + (value - wanted[i]) ** 2, 0);
    if (distance < bestDistance) [best, bestDistance] = [name, distance];
  }
  return best;
}

/**
 * The genotype of a purebred animal that looks like this: both copies of every gene the same. Numbers out of
 * range are clamped, unknown parts become the first of their list, and colours the nearest named one.
 * @param {Partial<Record<LocusKey, unknown>>} looks
 * @returns {Alleles}
 */
export function purebred(looks) {
  const alleles = /** @type {Alleles} */ ({});
  for (const key of GENES) {
    const value = looks[key];
    const size = r2(clamp01(typeof value === 'number' && Number.isFinite(value) ? value : 0));
    alleles[key] = [size, size];
  }
  for (const key of PART_KEYS) {
    const list = /** @type {Allele[]} */ (PARTS[key]);
    const value = /** @type {Allele} */ (looks[key]);
    const kind = list.includes(value) ? value : list[0];
    alleles[key] = [kind, kind];
  }
  for (const key of COLOUR_KEYS) {
    // the test turns whatever it is given into a string first
    const value = /** @type {string} */ (looks[key]);
    const name = nearestColour(COLOURS[key], /^#[0-9a-f]{6}$/i.test(value) ? value : '#cccccc');
    alleles[key] = [name, name];
  }
  return alleles;
}

// ------------------------------------------------------------------ the wire form
/** A numeric copy is two hex digits (hundredths, 00 to 64); a part or a colour is one digit in base 36. */
const NUMBER_DIGITS = 2;
/** The length of a dna string: two copies of every gene. */
export const DNA_LENGTH = 2 * (GENES.length * NUMBER_DIGITS + PART_KEYS.length + COLOUR_KEYS.length);

/**
 * A genotype as one string: for every gene in turn its two copies. About ninety characters, where the same
 * as JSON would be six hundred.
 * @param {Alleles} alleles
 */
export function encodeDna(alleles) {
  let dna = '';
  for (const key of LOCI) {
    for (const allele of alleles[key]) {
      if (typeof allele === 'number' && GENES.includes(/** @type {GeneKey} */ (key))) {
        dna += Math.round(allele * 100)
          .toString(16)
          .padStart(NUMBER_DIGITS, '0');
      } else {
        dna += valuesOf(key).indexOf(allele).toString(36);
      }
    }
  }
  return dna;
}

/**
 * The genotype in a dna string, or null when it is not one: wrong length, a size above 1, a part or a colour
 * that does not exist.
 * @param {unknown} dna  from anywhere
 * @returns {Alleles | null}
 */
export function decodeDna(dna) {
  if (typeof dna !== 'string' || dna.length !== DNA_LENGTH || !/^[0-9a-z]+$/.test(dna)) return null;
  const alleles = /** @type {Alleles} */ ({});
  let at = 0;
  for (const key of LOCI) {
    const numeric = GENES.includes(/** @type {GeneKey} */ (key));
    const digits = numeric ? NUMBER_DIGITS : 1;
    const values = numeric ? null : valuesOf(key);
    /** @type {Allele[]} */
    const pair = [];
    for (let copy = 0; copy < 2; copy++) {
      const code = parseInt(dna.slice(at, at + digits), numeric ? 16 : 36);
      at += digits;
      if (values ? !(code < values.length) : !(code <= 100)) return null;
      pair.push(values ? values[code] : code / 100);
    }
    alleles[key] = /** @type {[Allele, Allele]} */ (pair);
  }
  return alleles;
}

// ------------------------------------------------------------------ what an animal carries
/** What a hidden copy of each feature is called in the fitting room. @type {Record<string, string>} */
const FEATURE_NAMES = {
  horns: 'horns',
  hop: 'hop',
  shell: 'shell',
  wing: 'wings',
  ears: 'ears',
  nose: 'nose horn',
  tusk: 'tusks',
  trunk: 'trunk',
  antler: 'antlers',
  spike: 'quills',
  claw: 'pincer',
};
/** What a hidden coat is called. @type {Record<string, string>} */
const COAT_NAMES = {
  plain: 'plain coat',
  belly: 'pale belly',
  spots: 'spots',
  patch: 'patches',
  stripe: 'stripes',
  band: 'band',
  bare: 'bare neck',
};

/**
 * What a hidden copy of an either/or part is called.
 * @param {PartKey} key
 * @param {Allele} value
 */
function partName(key, value) {
  if (key === 'coat') return COAT_NAMES[value];
  if (key === 'quad') return value ? 'four legs' : 'two legs';
  if (key === 'tail' && value === 'none') return 'no tail';
  return `${value} ${key}`;
}

/** The order hidden traits are listed in: what changes the duel first, then what changes the looks most. */
const CARRIED_ORDER = /** @type {LocusKey[]} */ ([
  ...FEATURE_GENES,
  'coat',
  'c1',
  'c2',
  'head',
  'tail',
  'feet',
  'build',
  'quad',
]);

/**
 * The traits a genotype carries without showing them: the recessive features it has one copy of, and the
 * parts and colours hidden behind a more dominant copy. Features first. Each with a short label, parts with
 * the hidden value itself, and colours with their "#rrggbb" for a swatch.
 * @param {Alleles | null} alleles
 * @returns {Carried[]}
 */
export function carried(alleles) {
  if (!alleles) return [];
  /** @type {Carried[]} */
  const hidden = [];
  for (const key of CARRIED_ORDER) {
    const [a, b] = alleles[key];
    if (key === 'c1' || key === 'c2') {
      if (a === b) continue;
      const order = orderOf(key);
      const name = /** @type {string} */ (dominantOf(order, a, b) === a ? b : a);
      hidden.push({ key, kind: 'colour', label: name, colour: COLOURS[key][name] });
    } else if (typeof a === 'number' && typeof b === 'number' && key !== 'quad') {
      // a feature: hidden when it is recessive and only one copy has it
      if (!isDominant(key) && a > 0 !== b > 0) {
        hidden.push({ key, kind: 'feature', label: FEATURE_NAMES[key] });
      }
    } else if (a !== b) {
      const partKey = /** @type {PartKey} */ (key);
      const value = dominantOf(orderOf(partKey), a, b) === a ? b : a;
      hidden.push({ key, kind: 'part', label: partName(partKey, value), value });
    }
  }
  return hidden;
}
