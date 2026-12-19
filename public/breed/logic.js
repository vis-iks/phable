// @ts-check
// Pick and breed: the rules of the breeding page (breed.html). Pure functions, no DOM and no clocks, so node
// can test them. The animals, how they inherit and what the wild partners are come straight from Tiny Joust
// (shared/joust-model.js and shared/joust-genes.js); this file only adds what the page needs around them:
// a hand of starters, a deck of partners per generation, the step from parent to child, who gave the child
// what, a line of dating-profile flavour, the share link and the saved run.
import { rng } from '../../src/engine/rng.js';
import { DOMINANCE, COAT_COLOURS, SECOND_COLOURS, decodeDna } from '../shared/joust-genes.js';
import {
  LAB_KEYS,
  SPECIES,
  SPECIES_KEYS,
  breed,
  cleanGenome,
  hashStr,
  starter,
  wildPartners,
} from '../shared/joust-model.js';

/** @typedef {import('../shared/joust-types.js').Genome} Genome */
/** @typedef {import('../shared/joust-types.js').GeneKey} GeneKey */
/** @typedef {import('../shared/joust-types.js').LocusKey} LocusKey */
/** @typedef {import('../shared/joust-types.js').Allele} Allele */
/** @typedef {import('../shared/joust-types.js').Alleles} Alleles */
/** @typedef {import('../shared/joust-types.js').Random} Random */

/**
 * What kind of partner a card shows: an ordinary starting animal, a starting animal picked for a rare trait,
 * an animal bred to show rare traits, or something out of the lab.
 * @typedef {'plain' | 'wild' | 'bred' | 'lab'} PartnerKind
 */
/**
 * One card of a deck.
 * @typedef {Object} Partner
 * @property {Genome} genome
 * @property {PartnerKind} kind
 * @property {string} line  its dating profile, one short line
 */
/**
 * One generation of a run: the animal, and who its parent was bred with to get it (null for the first).
 * @typedef {{ animal: Genome, partner: Genome | null }} Step
 */
/**
 * A run: the animal that is yours now, how you got there and where the next deck comes from.
 * @typedef {Object} Run
 * @property {number} seed  what makes this run's decks and children its own
 * @property {number} generation  1 for the animal you started with
 * @property {number} deals  how many decks this generation has run dry
 * @property {Genome} mine
 * @property {Step[]} lineage  oldest first; the last one is `mine`
 */
/**
 * Something an animal shows (or, for a ghost chip, carries hidden), as the page lists it: an icon from the
 * Joust icon sheet or a colour swatch, and a word or two.
 * @typedef {Object} Trait
 * @property {string} key  the gene
 * @property {'feature' | 'coat' | 'part' | 'colour'} kind
 * @property {string} label
 * @property {string} [icon]  the name of an icon (games/joust-art/icons.js)
 * @property {string} [colour]  "#rrggbb", for a swatch
 */
/** Where a child got a trait: from you (a), from the partner (b), from both, or from a mutation. @typedef {'a' | 'b' | 'both' | 'new'} Source */
/**
 * What a child inherited.
 * @typedef {Object} Inheritance
 * @property {(Trait & { from: Source })[]} traits  what shows, each with where it came from
 * @property {{ label: string, shows: boolean } | null} mutation  the copy that changed on the way, if any
 */

/** How many starting animals you choose your first from, and how many partners are in a deck. */
export const HAND_SIZE = 6;
export const DECK_SIZE = 6;
/** From this generation on the rare partners are bred animals that show two recessive features and a rare coat. */
export const BRED_GENERATION = 3;
/** From this generation on one partner is a lab escapee, */
export const LAB_GENERATION = 4;
/** and from this one a second: a cross of a lab escapee and a bred wild animal. */
export const HYBRID_GENERATION = 6;
/** A run remembers this many generations; older ones drop off the far end of the family tree. */
export const MAX_LINEAGE = 60;
/** Generations are counted up to this (the model keeps `gen` below 100). */
const MAX_GENERATION = 99;
/** The upper end of the seeds handed on. */
const SEED_RANGE = 2 ** 30;

// ------------------------------------------------------------------ hands and decks

/**
 * A list in a random order.
 * @template T
 * @param {Random} R
 * @param {T[]} list
 * @returns {T[]}
 */
function shuffled(R, list) {
  const pool = [...list];
  /** @type {T[]} */
  const out = [];
  while (pool.length) out.push(pool.splice(R.int(pool.length), 1)[0]);
  return out;
}

/**
 * The starting animals you choose your first from: `size` different ones.
 * @param {number} seed
 * @param {number} [size]
 * @returns {Genome[]}
 */
export function startHand(seed, size = HAND_SIZE) {
  return shuffled(rng(seed), SPECIES_KEYS).slice(0, size).map(starter);
}

/**
 * How a deck of `size` is made up in a generation: so many ordinary starting animals, so many rare ones and
 * so many from the lab. Every generation swaps an ordinary animal for a rare one until one ordinary is left.
 * @param {number} generation
 * @param {number} [size]
 * @returns {{ plain: number, rare: number, lab: number, bred: boolean }}
 */
export function deckMix(generation, size = DECK_SIZE) {
  const exotic = Math.max(1, Math.min(size - 1, generation + 1));
  let lab = 0;
  if (generation >= HYBRID_GENERATION) lab = 2;
  else if (generation >= LAB_GENERATION) lab = 1;
  lab = Math.min(lab, exotic - 1);
  return { plain: size - exotic, rare: exotic - lab, lab, bred: generation >= BRED_GENERATION };
}

/**
 * A deck of partners for your animal, made the way Tiny Joust makes its wild partners (wildPartners in the
 * model), and more exotic with every generation:
 *
 *   generation 1, 2   ordinary starting animals, and starting animals picked for a rare trait they show
 *                     (a recessive feature, a rare coat, a light colour)
 *   generation 3 on   the rare ones are bred animals that show two recessive features and a rare coat
 *   generation 4 on   one partner is a lab escapee: that is where machine parts come from
 *   generation 6 on   a second one is a cross of a lab escapee and a bred wild animal
 *
 * Rare coats and colours your animal has a copy of come up more often. Same animal, generation and seed, same
 * deck.
 * @param {Genome} mine
 * @param {number} generation
 * @param {number} seed
 * @param {number} [size]
 * @returns {Partner[]}
 */
export function dealDeck(mine, generation, seed, size = DECK_SIZE) {
  const R = rng(seed);
  const mix = deckMix(generation, size);
  /** @type {{ genome: Genome, kind: PartnerKind }[]} */
  const cards = [];
  // wildPartners() ends a round of bred animals with a lab escapee: the deck brings its own, so that one goes
  const rare = mix.bred
    ? wildPartners(R, BRED_GENERATION, mix.rare + 1, [mine]).slice(0, mix.rare)
    : wildPartners(R, 2, mix.rare, [mine]);
  for (const genome of rare) cards.push({ genome, kind: mix.bred ? 'bred' : 'wild' });
  if (mix.lab > 0) cards.push({ genome: starter(R.pick(LAB_KEYS)), kind: 'lab' });
  if (mix.lab > 1) {
    const hybrid = breed(starter(R.pick(LAB_KEYS)), R.pick(rare), R.int(SEED_RANGE));
    cards.push({ genome: hybrid, kind: 'lab' });
  }
  // the ordinary ones: nobody who is in the deck already, and not another one of yours
  const taken = new Set([mine.name, ...cards.map((card) => card.genome.name)]);
  const ordinary = shuffled(
    R,
    SPECIES_KEYS.filter((key) => !taken.has(SPECIES[key].name)),
  );
  for (const key of ordinary.slice(0, mix.plain)) cards.push({ genome: starter(key), kind: 'plain' });
  return shuffled(R, cards).map((card) => ({ ...card, line: profile(card.genome, card.kind, R) }));
}

// ------------------------------------------------------------------ the run

/**
 * A new run that starts with this animal.
 * @param {number} seed
 * @param {Genome} animal
 * @param {number} [generation]  for an animal that comes from a share link: the generation it was shared at
 * @returns {Run}
 */
export function beginRun(seed, animal, generation = 1) {
  const count = Math.max(1, Math.min(MAX_GENERATION, Math.round(generation) || 1));
  const mine = { ...animal, gen: count };
  return { seed: seed >>> 0, generation: count, deals: 0, mine, lineage: [{ animal: mine, partner: null }] };
}

/**
 * The deck on the table in this run. It stays the same until the run moves on (breedStep or redeal).
 * @param {Run} run
 * @returns {Partner[]}
 */
export const deckOf = (run) =>
  dealDeck(run.mine, run.generation, hashStr(`deck|${run.seed}|${run.generation}|${run.deals}`));

/**
 * The deck ran dry without a match: the same animal gets a fresh one.
 * @param {Run} run
 * @returns {Run}
 */
export const redeal = (run) => ({ ...run, deals: run.deals + 1 });

/**
 * Breed your animal with a partner: the child is yours now, the generation goes up and the family tree grows
 * by one. Same run and partner, same child.
 * @param {Run} run
 * @param {Genome} partner
 * @returns {Run}
 */
export function breedStep(run, partner) {
  const generation = Math.min(MAX_GENERATION, run.generation + 1);
  const seed = hashStr(`child|${run.seed}|${run.generation}|${run.deals}|${partner.dna}`);
  // generations are counted along your own line, however long the partner's pedigree is
  const child = { ...breed(run.mine, partner, seed), gen: generation };
  const lineage = [...run.lineage, { animal: child, partner }].slice(-MAX_LINEAGE);
  return { seed: run.seed, generation, deals: 0, mine: child, lineage };
}

// ------------------------------------------------------------------ traits

/** A feature counts as something the animal has from this much of its gene on (a goat's bit of hop does not). */
const FEATURE_SHOWS = 0.2;
/**
 * The features an animal can show, the most striking first: what the chip says, and what its owner has
 * ("Has: tusks.") and likes in a dating profile.
 * @type {{ key: GeneKey, label: string, has: string, likes: string[] }[]}
 */
const FEATURES = [
  { key: 'wing', label: 'wings', has: 'wings', likes: ['long flights', 'a tailwind', 'bread'] },
  { key: 'shell', label: 'shell', has: 'own home', likes: ['staying in', 'slow walks', 'rain'] },
  { key: 'trunk', label: 'trunk', has: 'a trunk', likes: ['peanuts', 'showers', 'hugs'] },
  { key: 'spike', label: 'quills', has: 'quills', likes: ['personal space', 'careful hugs'] },
  { key: 'jet', label: 'booster', has: 'a booster', likes: ['speeding', 'short goodbyes'] },
  { key: 'wheel', label: 'wheels', has: 'wheels', likes: ['ramps', 'smooth roads'] },
  { key: 'spring', label: 'pogo legs', has: 'pogo legs', likes: ['high ceilings', 'boing'] },
  { key: 'arm', label: 'claw arm', has: 'a claw arm', likes: ['high fives', 'vending machines'] },
  { key: 'antler', label: 'antlers', has: 'antlers', likes: ['forests', 'hat shops'] },
  { key: 'horns', label: 'horns', has: 'horns', likes: ['headbutts', 'cliffs'] },
  { key: 'nose', label: 'nose horn', has: 'a nose horn', likes: ['charging', 'mud'] },
  { key: 'tusk', label: 'tusks', has: 'tusks', likes: ['mud', 'digging'] },
  { key: 'claw', label: 'pincer', has: 'a pincer', likes: ['the beach', 'a firm grip'] },
  { key: 'hop', label: 'hop', has: 'bounce', likes: ['trampolines', 'puddles'] },
  { key: 'ears', label: 'ears', has: 'big ears', likes: ['gossip', 'whispers', 'good music'] },
];
/** What a coat is called on a chip. @type {Record<string, string>} */
const COAT_LABELS = {
  plain: 'plain',
  belly: 'pale belly',
  spots: 'spots',
  patch: 'patches',
  stripe: 'stripes',
  band: 'band',
  bare: 'bare neck',
};
/** What an animal with this head likes. @type {Record<string, string[]>} */
const HEAD_LIKES = {
  beak: ['bread', 'worms', 'early mornings'],
  snout: ['truffles', 'mud', 'second breakfast'],
  muzzle: ['hay', 'meadows', 'salt licks'],
  wide: ['flies', 'ponds', 'karaoke'],
  stalk: ['lettuce', 'rain', 'looking around corners'],
  point: ['cheese', 'night walks', 'berries'],
  jaw: ['long swims', 'sunbathing', 'dentists'],
  plain: ['lettuce', 'naps', 'quiet evenings'],
  round: ['naps', 'boxes', 'staring'],
};
/** What nobody on this page likes. */
const DISLIKES = ['knights', 'lances', 'saddles', 'mondays', 'fences'];

/**
 * The name of the colour a "#rrggbb" of a palette is.
 * @param {Record<string, string>} palette
 * @param {string} hex
 */
const colourName = (palette, hex) => Object.keys(palette).find((name) => palette[name] === hex) ?? 'odd';

/**
 * A feature as a trait chip.
 * @param {{ key: GeneKey, label: string }} feature
 * @returns {Trait}
 */
const featureTrait = ({ key, label }) => ({ key, kind: 'feature', label, icon: key });

/**
 * What an animal shows, as chips: its features (the most striking first), its coat if it is not a plain one,
 * and its two colours.
 * @param {Genome} genome
 * @returns {Trait[]}
 */
export function traitsOf(genome) {
  /** @type {Trait[]} */
  const traits = FEATURES.filter(({ key }) => genome[key] > FEATURE_SHOWS).map(featureTrait);
  if (genome.coat !== 'plain') {
    traits.push({ key: 'coat', kind: 'coat', label: COAT_LABELS[genome.coat], icon: genome.coat });
  }
  traits.push({ key: 'c1', kind: 'colour', label: colourName(COAT_COLOURS, genome.c1), colour: genome.c1 });
  traits.push({ key: 'c2', kind: 'colour', label: colourName(SECOND_COLOURS, genome.c2), colour: genome.c2 });
  return traits;
}

/** The either/or parts the reveal of a child lists next to its features, each under the icon of its kind. */
const LISTED_PARTS = /** @type {const} */ (['head', 'tail', 'quad', 'feet']);

/**
 * Everything of an animal's looks that the reveal of a child accounts for: what traitsOf() lists, and its
 * head, tail, legs and feet.
 * @param {Genome} genome
 * @returns {Trait[]}
 */
export function looksOf(genome) {
  const [colours, rest] = [true, false].map((wanted) =>
    traitsOf(genome).filter((trait) => (trait.kind === 'colour') === wanted),
  );
  /** @type {Trait[]} */
  const parts = LISTED_PARTS.map((key) => ({
    key,
    kind: 'part',
    label: copyLabel(key, genome[key]),
    icon: key,
  }));
  return [...rest, ...parts, ...colours];
}

// ------------------------------------------------------------------ who gave the child what

/** The genes a mutation can be told on: everything but the body shape, which drifts anyway. */
const TOLD_GENES = /** @type {LocusKey[]} */ ([
  ...FEATURES.map(({ key }) => key),
  'coat',
  'head',
  'tail',
  'feet',
  'build',
  'quad',
  'c1',
  'c2',
]);

/**
 * What a copy of a gene is called when it turns up by mutation.
 * @param {LocusKey} key
 * @param {Allele} value
 */
function copyLabel(key, value) {
  const feature = FEATURES.find((known) => known.key === key);
  if (feature) return Number(value) > 0 ? feature.label : `no ${feature.label}`;
  if (key === 'coat') return COAT_LABELS[value] ?? String(value);
  if (key === 'quad') return value ? 'four legs' : 'two legs';
  if (key === 'c1' || key === 'c2') return `${value} colour`;
  if (key === 'tail' && value === 'none') return 'no tail';
  return `${value} ${key}`;
}

/**
 * Which of the two copies of a gene decides what shows: 'a' (the first, from parent a), 'b', or 'both' when
 * they agree or it takes the two of them (a recessive feature that shows).
 * @param {LocusKey} key
 * @param {[Allele, Allele]} copies
 * @returns {'a' | 'b' | 'both'}
 */
function deciding(key, [a, b]) {
  if (a === b) return 'both';
  if (typeof a === 'number' && typeof b === 'number' && key !== 'quad') {
    if (DOMINANCE.recessive.includes(key)) {
      if (a > 0 && b > 0) return 'both';
      return a > 0 ? 'b' : 'a';
    }
    if (a > 0 && b > 0) return 'both';
    return a > 0 ? 'a' : 'b';
  }
  /** @type {Allele[]} */
  const order = DOMINANCE[/** @type {'head'} */ (key)];
  return order.indexOf(a) <= order.indexOf(b) ? 'a' : 'b';
}

/**
 * What a child got from whom: every trait it shows with the parent whose copy decided it, and the mutation
 * if a copy changed on the way (one child in eight). `a` is your animal, `b` the partner. A child whose dna
 * does not fit its parents (it should not happen) has everything from both.
 * @param {Genome} a
 * @param {Genome} b
 * @param {Genome} child
 * @returns {Inheritance}
 */
export function inheritance(a, b, child) {
  const shown = looksOf(child);
  const [fromA, fromB, copies] = [a, b, child].map((genome) => decodeDna(genome.dna));
  if (!fromA || !fromB || !copies) {
    return { traits: shown.map((trait) => ({ ...trait, from: 'both' })), mutation: null };
  }
  // the first copy of every gene is from parent a, the second from b (cross() in the genes): a copy its
  // parent does not have is the mutation
  /** @type {{ key: LocusKey, side: 'a' | 'b' } | null} */
  let mutant = null;
  for (const key of TOLD_GENES) {
    if (!fromA[key].includes(copies[key][0])) mutant = { key, side: 'a' };
    else if (!fromB[key].includes(copies[key][1])) mutant = { key, side: 'b' };
  }
  const traits = shown.map((trait) => {
    const key = /** @type {LocusKey} */ (trait.key);
    /** @type {Source} */
    let from = deciding(key, copies[key]);
    if (mutant && mutant.key === key) {
      if (from === mutant.side) from = 'new';
      // the copy that took the two of them: the other parent gave the real one
      else if (from === 'both') from = DOMINANCE.recessive.includes(key) ? 'new' : other(mutant.side);
    }
    return { ...trait, from };
  });
  if (!mutant) return { traits, mutation: null };
  const pair = copies[mutant.key];
  const decides = deciding(mutant.key, pair);
  return {
    traits,
    mutation: {
      label: copyLabel(mutant.key, pair[mutant.side === 'a' ? 0 : 1]),
      shows: decides === mutant.side || decides === 'both',
    },
  };
}

/** The other parent. @param {'a' | 'b'} side @returns {'a' | 'b'} */
const other = (side) => (side === 'a' ? 'b' : 'a');

// ------------------------------------------------------------------ dating profiles

/**
 * A partner's dating profile: one short line built from what it has. Same animal and random numbers, same
 * line.
 * @param {Genome} genome
 * @param {PartnerKind} kind
 * @param {Random} R
 * @returns {string}
 */
export function profile(genome, kind, R) {
  const features = FEATURES.filter(({ key }) => genome[key] > FEATURE_SHOWS);
  const likes = [...features.flatMap((feature) => feature.likes), ...(HEAD_LIKES[genome.head] ?? [])];
  const like = R.pick(likes);
  const second = R.pick(likes.filter((word) => word !== like));
  const has = features.length ? R.pick(features).has : `a ${genome.tail === 'none' ? 'good heart' : 'nice tail'}`;
  const lacks = FEATURES.filter(({ key }) => !(genome[key] > 0));
  const wants = R.pick(lacks.length ? lacks : FEATURES).label;
  const lines = [
    `Likes: ${like}. Has: ${has}.`,
    `Has: ${has}. Wants: kids with ${wants}.`,
    `Likes: ${like}, ${second} and you.`,
    `Here for ${like}. No ${R.pick(DISLIKES)}.`,
    `Swipe right for ${has}.`,
    `Loves: ${like}. Hates: ${R.pick(DISLIKES)}.`,
  ];
  if (kind === 'lab') lines.push(`Escaped a lab. Has: ${has}.`, `Not a robot. Likes: ${like}.`);
  if (kind === 'bred') lines.push(`Rare breed. Has: ${has}.`, `Good genes. Likes: ${like}.`);
  return R.pick(lines);
}

/** What the page says when a deck has run dry, in turn. */
export const DRY_LINES = [
  'Nobody good enough?',
  'Picky, picky.',
  'Your mother was less choosy.',
  'The meadow is running out of animals.',
  'Standards: high. Options: fresh.',
  'They all swiped left on you too.',
];

// ------------------------------------------------------------------ share links and the saved run

/** A name in a link or in storage: letters only, as blendName() makes them. */
const NAME = /^[A-Za-z]{1,9}$/;

/**
 * An animal from its name, generation and dna as they come from a link or from storage, or null when they
 * are not an animal: what shows is worked out from the dna again (cleanGenome in the model).
 * @param {unknown} name
 * @param {unknown} generation
 * @param {unknown} dna
 * @returns {Genome | null}
 */
function animalFrom(name, generation, dna) {
  if (typeof name !== 'string' || !NAME.test(name) || !decodeDna(dna)) return null;
  // a count written out plainly: 7 or "7", not "1e1" or " 7"
  if (typeof generation !== 'number' && typeof generation !== 'string') return null;
  if (!/^[1-9]\d?$/.test(String(generation))) return null;
  const gen = Number(generation);
  return cleanGenome({ name, gen, dna });
}

/**
 * An animal as the part of a link behind the #: its name, its generation and its dna.
 * @param {Genome} animal
 * @param {number} generation
 */
export const encodeShare = (animal, generation) => `${animal.name}.${generation}.${animal.dna}`;

/**
 * The animal in a link, or null for anything that is not one.
 * @param {unknown} hash  what is behind the # (with or without it)
 * @returns {{ animal: Genome, generation: number } | null}
 */
export function decodeShare(hash) {
  if (typeof hash !== 'string') return null;
  const parts = hash.replace(/^#/, '').split('.');
  if (parts.length !== 3) return null;
  const animal = animalFrom(parts[0], parts[1], parts[2]);
  return animal ? { animal, generation: animal.gen } : null;
}

/** The version of the saved form. */
const SAVE_VERSION = 1;

/**
 * A run as plain data for localStorage: of every animal only its name, generation and dna.
 * @param {Run} run
 */
export function saveRun(run) {
  /** @param {Genome} animal */
  const short = (animal) => [animal.name, animal.gen, animal.dna];
  return {
    v: SAVE_VERSION,
    seed: run.seed,
    generation: run.generation,
    deals: run.deals,
    lineage: run.lineage.map((step) => [short(step.animal), step.partner ? short(step.partner) : null]),
  };
}

/**
 * The run in saved data, or null when it is not one (then the page starts afresh).
 * @param {unknown} data  from anywhere
 * @returns {Run | null}
 */
export function loadRun(data) {
  if (!data || typeof data !== 'object') return null;
  const saved = /** @type {Record<string, unknown>} */ (data);
  const { seed, generation, deals, lineage } = saved;
  if (saved.v !== SAVE_VERSION || !Array.isArray(lineage) || !lineage.length) return null;
  if (typeof seed !== 'number' || typeof generation !== 'number' || typeof deals !== 'number') return null;
  if (![seed, deals].every((count) => Number.isInteger(count) && count >= 0)) return null;
  /** @type {Step[]} */
  const steps = [];
  for (const entry of lineage.slice(-MAX_LINEAGE)) {
    if (!Array.isArray(entry) || !Array.isArray(entry[0])) return null;
    const animal = animalFrom(entry[0][0], entry[0][1], entry[0][2]);
    const partner = Array.isArray(entry[1]) ? animalFrom(entry[1][0], entry[1][1], entry[1][2]) : null;
    if (!animal || (entry[1] !== null && !partner)) return null;
    steps.push({ animal, partner });
  }
  const mine = steps[steps.length - 1].animal;
  if (mine.gen !== generation) return null;
  return { seed: seed >>> 0, generation, deals, mine, lineage: steps };
}
