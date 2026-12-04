// @ts-check
// Helpers for the contact sheets (joust-art.html and joust-full.html): which animals they show, and the whole
// picture of a mounted knight as the stage draws it, put together from the rig (rig.js) on one canvas.
import { GEAR_KEYS, LAB_KEYS, SPECIES_KEYS, breed, cleanGenome, starter } from '../../shared/joust-model.js';
import { makeLive, setParts, stepLive, drawLive } from '../joust.live.js';
import { liveMount } from './mount.js';
import { riderFrame, riderTexture } from './knight.js';
import { LANCE_CARRY } from '../joust.ui.js';
import { gripTexture, lanceFrame, lanceTexture, saddleTexture } from './props.js';
import { RIG_CANVAS, RIG_ORDER, rigOf, rigScale } from './rig.js';

/** @typedef {import('../../shared/joust-types.js').Genome} Genome */
/** @typedef {import('../../shared/joust-types.js').GearKey} GearKey */
/** @typedef {import('./rig.js').RigPiece} RigPiece */

/** Colour of the silhouettes in the "in black" rows. */
export const SILHOUETTE = '#2e1f3e';

/**
 * The herd of each generation of the contact sheets: generation 1 is the animals of `keys`, and in every later
 * one each animal pairs with the one `generation` places along. Returns the herds, generation 1 first.
 * @param {string[]} keys
 * @param {number} last  the last generation
 */
export function generations(keys, last) {
  const herds = [keys.map(starter)];
  for (let generation = 2; generation <= last; generation++) {
    const parents = herds[herds.length - 1];
    herds.push(
      parents.map((genome, i) =>
        breed(genome, parents[(i + generation) % parents.length], generation * 100 + i),
      ),
    );
  }
  return herds;
}

/** Each lab escapee is paired with a starting animal this many places further along, with this seed. */
const LAB_CHILD_STEP = 5;
const LAB_CHILD_SEED = 900;

/** What each lab escapee gives a plain animal: one child each. */
export const labChildren = () =>
  LAB_KEYS.map((key, i) =>
    breed(starter(SPECIES_KEYS[i * LAB_CHILD_STEP]), starter(key), LAB_CHILD_SEED + i),
  );

/**
 * Two purebred animals, their first cross and the generation after, to show how traits are inherited. The
 * first cross is uniform: every child has one copy of each parent's genes and shows the dominant ones. In
 * the second generation (two of those children paired, again and again) the hidden traits come back, each
 * in about a quarter of the children.
 * @param {string} a  the key of a starting animal
 * @param {string} b
 * @param {number} [seed]  the default is one without a mutation in any of the children, to show the rule alone
 */
export function inheritanceDemo(a, b, seed = DEMO_SEED) {
  const parents = [starter(a), starter(b)];
  const first = [0, 1, 2].map((i) => breed(parents[0], parents[1], seed + i));
  const second = Array.from({ length: DEMO_GRANDCHILDREN }, (_, i) =>
    breed(first[i % first.length], first[(i + 1) % first.length], seed * 100 + i),
  );
  return { parents, first, second };
}
/** The pairs the contact sheets show the demonstration for, and how many grandchildren of each. */
export const DEMO_PAIRS = [
  ['goose', 'goat'],
  ['zebra', 'tort'],
  ['eleph', 'frog'],
];
const DEMO_GRANDCHILDREN = 8;
const DEMO_SEED = 3;

/**
 * A moose with everything a mount can have at once, as the base of the overloaded genomes. They are written
 * down by their looks, so the dna of the moose is left out: cleanGenome() makes them purebreds of these looks.
 */
const EVERYTHING = {
  ...starter('moose'),
  dna: '',
  horns: 0.8,
  antler: 0.9,
  trunk: 0.9,
  tusk: 0.7,
  wing: 0.7,
  shell: 0.7,
  jet: 0.9,
  arm: 0.9,
  ears: 0.8,
  spike: 0.6,
  tail: 'long',
};

/**
 * Genomes with far more on them than breeding hands out in five rounds: the test of the rule that every place
 * on a mount shows one feature. The last two have every gene at one value: just above most thresholds, and
 * just below.
 * @returns {Genome[]}
 */
export const overloaded = () =>
  [
    { ...EVERYTHING, name: 'Allmoose' },
    {
      ...EVERYTHING,
      name: 'Allpig',
      legs: 0.2,
      neck: 0,
      bulk: 0.8,
      build: 'box',
      head: 'snout',
      tail: 'curl',
    },
    { ...EVERYTHING, name: 'Allgoose', quad: 0, build: 'bird', head: 'beak', neck: 0.6, tail: 'feather' },
    { ...EVERYTHING, name: 'Allroo', quad: 0, hop: 0.9, legs: 0.5, head: 'point', tail: 'thick', shell: 0.3 },
    { ...EVERYTHING, name: 'Allbat', wing: 1, head: 'point', bulk: 0.2, len: 0.3, legs: 0.3, nose: 0.8 },
    {
      ...EVERYTHING,
      name: 'Allcrab',
      claw: 1,
      nose: 0.9,
      wheel: 0.9,
      build: 'low',
      head: 'stalk',
      legs: 0.2,
    },
    { ...EVERYTHING, name: 'Allsnail', legs: 0, shell: 1, head: 'stalk', tail: 'none', neck: 0.25 },
    {
      ...EVERYTHING,
      name: 'Allpogo',
      spring: 1,
      claw: 0.8,
      nose: 0.7,
      legs: 0.6,
      build: 'cat',
      head: 'round',
    },
    ...[0.4, 0.2].map((value, i) => {
      const flat = Object.fromEntries(
        [
          'horns',
          'antler',
          'trunk',
          'tusk',
          'nose',
          'wing',
          'shell',
          'jet',
          'arm',
          'ears',
          'spike',
          'claw',
        ].map((gene) => [gene, value]),
      );
      return { ...starter('zebra'), dna: '', ...flat, name: i ? 'Bitofall' : 'Halfofall' };
    }),
  ].map((genome) => cleanGenome({ ...genome, gen: 5 }));

/** Every item in the shop: a knight with all of it on is the hardest test of a mount's silhouette. */
export const ALL_GEAR = GEAR_KEYS;

/**
 * Stands in for a Phaser scene: it keeps the canvases of the painter and of the live layer by key.
 * @returns {import('../../shared/joust-types.js').TextureHost & import('../joust.live.js').LiveHost & { canvases: Map<string, HTMLCanvasElement> }}
 */
export function canvasHost() {
  /** @type {Map<string, HTMLCanvasElement>} */
  const canvases = new Map();
  /** The textures of live layers: what makeLive() gets back when it asks for one again. @type {Map<string, unknown>} */
  const liveTextures = new Map();
  return {
    canvases,
    textures: {
      exists: (key) => canvases.has(key),
      get: (key) => liveTextures.get(key),
      addCanvas: (key, canvas) => {
        canvases.set(key, canvas);
        return { add() {} };
      },
      createCanvas: (key, width, height) => {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        canvases.set(key, canvas);
        const texture = { context: canvas.getContext('2d'), refresh() {} };
        liveTextures.set(key, texture);
        return texture;
      },
    },
  };
}

/**
 * A full picture: its size in art pixels, where the mount's middle stands on the ground, and how many canvas
 * pixels an art pixel is (the knight is drawn smaller than the mount, so one to one would not show him right).
 */
export const FULL = { width: 100, height: 92, originX: 46, groundY: 86, zoom: 4 };
/** The live parts are stepped this often, this many ms apart, to come to rest before the picture is taken. */
const REST_STEPS = 90;
const REST_STEP_MS = 4;

/**
 * The whole picture of a knight on a mount at rest, as the stage draws it: lance, mount, its live parts,
 * saddle and knight, placed by the rig. The lance is carried upright unless `lance` says otherwise (degrees
 * above level); with the gear called banner it flies a pennant. Returns a new canvas of FULL size.
 * @param {ReturnType<typeof canvasHost>} host
 * @param {Genome} genome
 * @param {{ gear?: GearKey[], color?: string, accent?: string, look?: Partial<import('../../shared/joust-types.js').Look> | null, black?: boolean, lance?: number }} [dress]
 */
export function fullPicture(host, genome, dress = {}) {
  const { gear = [], color = '#5a86f2', accent = '#ffd84d', look = null, black = false } = dress;
  const mount = liveMount(host, genome);
  const liveKey = mount.key + '_rest';
  const live = makeLive(host, liveKey);
  setParts(live, mount);
  // well short of the first mood: the parts only hang and settle
  for (let i = 1; i <= REST_STEPS; i++) {
    stepLive(live, { now: i * REST_STEP_MS, dt: REST_STEP_MS / 1000, frame: 0, speed: 0 });
  }
  drawLive(live);
  /** The texture key and the frame of each piece; a piece that is not there has none. @type {Record<RigPiece, [string, number] | null>} */
  const pieces = {
    lance: [lanceTexture(host, color, gear.includes('banner') ? accent : null), lanceFrame(false)],
    mount: [mount.key, 0],
    live: mount.parts.length ? [liveKey, 0] : null,
    saddle: [saddleTexture(host, color, accent), 0],
    rider: [riderTexture(host, color, accent, gear, look), riderFrame('up', 'normal')],
    grip: [gripTexture(host, color, look?.metal), 0],
  };
  // how far each piece is turned, radians anticlockwise: only the lance and its grip are
  const lanceTurn = ((dress.lance ?? LANCE_CARRY) * Math.PI) / 180;
  /** @type {Partial<Record<RigPiece, number>>} */
  const turned = { lance: lanceTurn, grip: lanceTurn };
  const canvas = document.createElement('canvas');
  canvas.width = FULL.width * FULL.zoom;
  canvas.height = FULL.height * FULL.zoom;
  const context = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  context.imageSmoothingEnabled = false;
  const rig = rigOf(genome);
  const scales = rigScale(genome);
  for (const piece of RIG_ORDER) {
    const shown = pieces[piece];
    if (!shown) continue;
    const [key, frame] = shown;
    const { width, height, anchorX, anchorY } = RIG_CANVAS[piece];
    const [x, y] = rig[piece];
    const source = /** @type {HTMLCanvasElement} */ (host.canvases.get(key));
    const scaleX = scales[piece][0] * FULL.zoom;
    const scaleY = scales[piece][1] * FULL.zoom;
    // the anchor of the piece goes on its place in the rig, and the piece turns about it
    context.save();
    context.translate(Math.round((FULL.originX + x) * FULL.zoom), Math.round((FULL.groundY - y) * FULL.zoom));
    context.rotate(-(turned[piece] ?? 0));
    context.drawImage(
      source,
      frame * width,
      0,
      width,
      height,
      -anchorX * scaleX,
      -anchorY * scaleY,
      width * scaleX,
      height * scaleY,
    );
    context.restore();
  }
  if (black) {
    context.globalCompositeOperation = 'source-in';
    context.fillStyle = SILHOUETTE;
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  canvas.title = genome.name;
  return canvas;
}
