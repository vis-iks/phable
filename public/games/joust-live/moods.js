// @ts-check
// What the live parts of a mount feel like doing. Pure functions of what the mount is up to and the time:
// where a trunk, a tail or a claw arm wants its tip, how far an ear, a horn or a wing wants to be turned. The
// physics that takes them there (and overshoots, and wobbles) is in joust.live.js.
//
// Distances are in mount canvas pixels from the part's anchor (x forward, y DOWN), angles in radians
// (positive lifts a wing and pricks an ear, negative lays it back), times in ms.

/** @typedef {import('../../shared/joust-types.js').ChainKind} ChainKind */
/** @typedef {import('../../shared/joust-types.js').FlexKind} FlexKind */

/**
 * What the mount is up to, as far as its parts care: 'shock' right after the lances hit, then 'win' or 'loss',
 * 'run' in the charge, 'idle' the rest of the time.
 * @typedef {'shock' | 'win' | 'loss' | 'run' | 'idle'} Drive
 */
/**
 * Where a chain wants its tip, as an offset from its anchor, and how hard it reaches for it (0..1).
 * @typedef {{ x: number, y: number, pull: number }} Wish
 */
/**
 * What a chain needs to know to make a wish.
 * @typedef {Object} Reach
 * @property {number} len  the length of the chain
 * @property {number} ground  how far below the anchor the ground is
 * @property {number} t  now, ms
 */

/** A shock (the lances hitting) shows in the parts for this long, ms. */
export const SHOCK_MS = 900;

/**
 * What the mount is up to right now.
 * @param {{ now: number, shockT: number, outcome?: 'win' | 'loss' | null, running?: boolean }} mount
 * @returns {Drive}
 */
export function driveOf({ now, shockT, outcome, running }) {
  if (now - shockT < SHOCK_MS) return 'shock';
  if (outcome) return outcome;
  return running ? 'run' : 'idle';
}

/** @param {number} x @param {number} y @param {number} pull @returns {Wish} */
const wish = (x, y, pull) => ({ x, y, pull });
/** A sine of the time: one swing takes about six times `ms`. @param {number} t @param {number} ms */
const wave = (t, ms) => Math.sin(t / ms);

/**
 * What each kind of chain wishes for, by drive and by idle mood. Whatever is not listed just hangs.
 * @type {Record<ChainKind, Record<string, (reach: Reach) => Wish>>}
 */
const WISHES = {
  trunk: {
    // trumpet: straight up, shaking
    shock: ({ len, t }) => wish(2 + wave(t, 40) * 1.5, -len, 1),
    // wave to the crowd
    win: ({ len, t }) => wish(4 + wave(t, 110) * len * 0.3, -len * 0.8, 1),
    // point it at the enemy like a second lance
    run: ({ len, t }) => wish(len * 0.85, -len * 0.15 + wave(t, 70) * 1.2, 0.45),
    sniff: ({ ground, t }) => wish(4 + wave(t, 85) * 2, ground, 0.75),
    salute: ({ len, t }) => wish(5, -len * 0.75 + wave(t, 120) * 1.5, 1),
    scratch: ({ len, t }) => wish(-len * 0.8, -len * 0.45 + wave(t, 60) * 1.3, 1),
  },
  tail: {
    // straight out in a fright
    shock: ({ len }) => wish(-len, -2, 1),
    // wag
    win: ({ len, t }) => wish(-len * 0.5 + wave(t, 60) * len * 0.4, -len * 0.6, 0.9),
    // between the legs
    loss: ({ len }) => wish(len * 0.35, len * 0.8, 0.5),
    flag: ({ len }) => wish(-len * 0.4, -len * 0.8, 0.9),
  },
  catTail: {
    shock: ({ len }) => wish(-len, -2, 1),
    win: ({ len, t }) => wish(-len * 0.5 + wave(t, 60) * len * 0.4, -len * 0.6, 0.9),
    // carried low, in a lazy curve
    idle: ({ len, t }) => wish(-len * 0.72, len * 0.22 + wave(t, 900) * 1.5, 0.35),
    run: ({ len, t }) => wish(-len * 0.95, -len * 0.1 + wave(t, 60) * 1.5, 0.5),
    swish: ({ len, t }) => wish(-len * 0.65, -len * 0.25 + wave(t, 90) * len * 0.25, 0.7),
    flag: ({ len }) => wish(-len * 0.25, -len * 0.9, 0.9),
  },
  thickTail: {
    shock: ({ len }) => wish(-len, -1, 1),
    // thump the ground
    win: ({ len, ground, t }) => wish(-len * 0.85, ground - (0.5 + 0.5 * wave(t, 70)) * len * 0.5, 0.9),
    // lying behind on the ground
    idle: ({ len, ground }) => wish(-len * 0.95, ground, 0.5),
    loss: ({ len, ground }) => wish(-len * 0.95, ground, 0.5),
    run: ({ len, ground, t }) => wish(-len, ground - 2 - wave(t, 60), 0.6),
    swish: ({ len, ground, t }) => wish(-len * 0.8, ground - (0.5 + 0.5 * wave(t, 110)) * len * 0.4, 0.8),
  },
  arm: {
    shock: ({ len }) => wish(1, -len, 1),
    // pump the fist
    win: ({ len, t }) => wish(len * 0.3, -len * (0.7 + 0.2 * wave(t, 80)), 1),
    // held out over the head like a second lance
    run: ({ len }) => wish(len * 0.9, -len * 0.3, 0.7),
    // hanging in front of the chest
    loss: ({ len }) => wish(len * 0.25, len * 0.3, 0.6),
    // held out in front of the chest, the hand a little above the mount (the elbow hangs down by itself, see
    // CHAINS in joust.live.js), so there is daylight between the arm and the animal
    idle: ({ len }) => wish(len * 0.5, -len * 0.075, 0.8),
    reach: ({ len, t }) => wish(len * 0.92, -len * 0.2 + wave(t, 150) * 2, 0.9),
    salute: ({ len }) => wish(len * 0.3, -len * 0.85, 1),
    scratch: ({ len, t }) => wish(-len * 0.5, -len * 0.6 + wave(t, 60) * 1.3, 1),
  },
};

/**
 * Where a chain wants its tip, or null to just hang. When the mount is idle the part's own mood decides.
 * @param {ChainKind} kind
 * @param {Drive} drive
 * @param {string | null} mood  what the part feels like doing when the mount is idle
 * @param {Reach} reach
 * @returns {Wish | null}
 */
export function chainWish(kind, drive, mood, reach) {
  const wishes = WISHES[kind];
  const key = drive === 'idle' && mood && wishes[mood] ? mood : drive;
  return wishes[key]?.(reach) ?? null;
}

/**
 * What a part may feel like doing when its mount stands still, by kind (listed twice: twice as likely).
 * Moods without a wish are a shove: a trunk swings, a tail swishes, an ear twitches.
 * @type {Record<ChainKind | FlexKind, string[]>}
 */
export const MOODS = {
  trunk: ['sniff', 'salute', 'scratch', 'swing', 'swing'],
  tail: ['swish', 'swish', 'flag'],
  catTail: ['swish', 'swish', 'flag'],
  thickTail: ['swish'],
  arm: ['reach', 'reach', 'salute', 'scratch'],
  ear: ['twitch'],
  flapEar: ['flap'],
  wing: ['stretch'],
  batWing: ['stretch'],
  puff: ['twitch'],
  horn: [],
  antler: [],
  antenna: [],
};

/**
 * How far open the claw of an arm is, 0..1: it snaps while it reaches or celebrates.
 * @param {Drive} drive
 * @param {string | null} mood
 * @param {number} t
 */
export function clawOpen(drive, mood, t) {
  if (drive === 'shock') return 1;
  if (drive === 'win' || (drive === 'idle' && mood === 'reach')) return 0.5 + 0.5 * wave(t, 90);
  if (drive === 'loss') return 0;
  // shut while it is folded away, half open when it is held out in the charge
  return drive === 'idle' ? 0.1 : 0.4;
}

/**
 * How far each kind of springy part wants to be turned, by drive and by idle mood. Whatever is not listed
 * wants to be as it was painted (0).
 * @type {Record<FlexKind, Record<string, (t: number) => number>>}
 */
const AIMS = {
  // stiff things only give way when the knight has lost
  horn: { loss: () => -0.5 },
  antler: { loss: () => -0.4 },
  antenna: { loss: () => -0.9, win: (t) => 0.25 * wave(t, 50) },
  // laid back and bouncing at a run, pricked in a fright, flat after a loss
  ear: {
    run: (t) => -0.35 + 0.14 * wave(t, 60),
    shock: () => 0.3,
    win: (t) => 0.1 + 0.15 * wave(t, 70),
    loss: () => -1.2,
  },
  // an elephant's ear: 0 hangs flat, 1 is fanned right out
  flapEar: {
    run: (t) => 0.35 + 0.25 * wave(t, 80),
    shock: () => 1,
    win: (t) => 0.5 + 0.5 * wave(t, 60),
    flap: (t) => 0.5 + 0.5 * wave(t, 50),
  },
  // a feathered wing: 0 is folded, 1 raised; it beats in the charge and flaps in a panic when the lances hit
  wing: {
    run: (t) => 0.6 + 0.5 * wave(t, 32),
    shock: (t) => 0.75 + 0.6 * wave(t, 16),
    win: (t) => 0.55 + 0.45 * wave(t, 55),
    loss: () => -0.12,
    stretch: (t) => 1 + 0.08 * wave(t, 40),
  },
  // a bat's wing is always up: it beats about where it is held
  batWing: {
    idle: (t) => 0.04 * wave(t, 400),
    run: (t) => -0.1 + 0.4 * wave(t, 32),
    shock: (t) => 0.45 * wave(t, 16),
    win: (t) => 0.3 * wave(t, 55),
    loss: () => -0.45,
    stretch: () => 0.3,
  },
  puff: {
    run: (t) => 0.1 * wave(t, 50),
    shock: () => 0.5,
    win: (t) => 0.5 * wave(t, 45),
    loss: () => -0.4,
  },
};

/**
 * How far a springy part wants to be turned right now.
 * @param {FlexKind} kind
 * @param {Drive} drive
 * @param {string | null} mood  what the part feels like doing when the mount is idle
 * @param {number} t  now, ms
 */
export function flexAim(kind, drive, mood, t) {
  const aims = AIMS[kind];
  const key = drive === 'idle' && mood && aims[mood] ? mood : drive;
  return aims[key]?.(t) ?? 0;
}
