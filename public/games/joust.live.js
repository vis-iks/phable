// @ts-check
// The parts of a mount that are alive: trunk, tail, long ears, horns, antlers, wings, a claw arm, an antenna,
// the flame of a booster. They are not in the sprite sheet of the mount on the track. Each mount has one small
// canvas texture the size of a mount frame that lies exactly over its sprite (same origin, scale and flip),
// and every frame the parts are stepped and redrawn on it as hard pixels.
//
// Three kinds of part (the painter says which an animal has, see joust-art/parts.js):
//   chain  hangs, lags and whips, and can reach like a tentacle (lib/dangle.js): trunk, tails, claw arm
//   flex   keeps its shape and turns or bends about its anchor on a spring (lib/spring.js): horns, antlers,
//          ears, wings, antenna
//   flame  flickers
// What a part feels like doing is in joust-live/moods.js; how it is put down in pixels in joust-live/raster.js.
//
// Looks only: every phone runs its own, the duel does not read any of it.
import { Dangle } from '../lib/dangle.js';
import { Spring } from '../lib/spring.js';
import { MW, MH, MG, BOLT, STEEL_DARK, FLAME, FLAME_CORE } from './joust-art/canvas.js';
import { Bitmap, pack, SOLID, RIMMED, BEHIND, EDGED } from './joust-live/raster.js';
import { MOODS, chainWish, clawOpen, driveOf, flexAim } from './joust-live/moods.js';

/** @typedef {import('../shared/joust-types.js').Pixel} Pixel */
/** @typedef {import('../shared/joust-types.js').PartSpec} PartSpec */
/** @typedef {import('../shared/joust-types.js').ChainSpec} ChainSpec */
/** @typedef {import('../shared/joust-types.js').FlexSpec} FlexSpec */
/** @typedef {import('../shared/joust-types.js').FlameSpec} FlameSpec */
/** @typedef {import('../shared/joust-types.js').ChainKind} ChainKind */
/** @typedef {import('../shared/joust-types.js').FlexKind} FlexKind */
/** @typedef {import('../shared/joust-types.js').LiveMount} LiveMount */
/** @typedef {import('./joust-live/moods.js').Drive} Drive */

/**
 * What a part feels like doing while its mount stands still: `mood` until `until`, and the next one not
 * before `next` (ms; 0 until the part has been stepped once).
 * @typedef {{ mood: string | null, until: number, next: number }} Whim
 */
/** @typedef {Whim & { model: 'chain', spec: ChainSpec, d: Dangle, tag: number, colour: number, tuft: number }} LiveChain */
/** @typedef {Whim & { model: 'flex', spec: FlexSpec, spring: Spring, tag: number, colours: number[] }} LiveFlex */
/** @typedef {Whim & { model: 'flame', spec: FlameSpec, tag: number }} LiveFlame */
/** @typedef {LiveChain | LiveFlex | LiveFlame} LivePart */
/**
 * The canvas texture the parts are drawn on (a Phaser CanvasTexture, as far as this file uses it).
 * @typedef {Object} LiveTexture
 * @property {Pick<CanvasRenderingContext2D, 'createImageData' | 'putImageData'>} context
 * @property {() => unknown} refresh
 */
/**
 * Where live textures are kept (a Phaser scene, as far as this file uses it).
 * @typedef {Object} LiveHost
 * @property {{ exists(key: string): boolean, get(key: string): unknown, createCanvas(key: string, width: number, height: number): unknown }} textures
 */
/**
 * The live layer of one mount.
 * @typedef {Object} LiveLayer
 * @property {string} key  texture key
 * @property {LiveTexture} tex
 * @property {ImageData} image  the pixels that go on the texture
 * @property {Bitmap} bitmap  the same pixels, to draw into
 * @property {LivePart[]} parts  back to front
 * @property {Uint8Array[]} masks  where the body is in each frame of the mount's sheet
 * @property {string} sig  which animal the parts were made for
 * @property {boolean} fresh  the parts have not been stepped yet
 * @property {number} frame  the frame of the sheet on show
 * @property {number} now  the time of the last step, ms
 * @property {Drive} drive  what the mount was up to in the last step
 * @property {number} speed  the mount's forward speed in the last step, pixels per second
 * @property {number} lift  how far it was off the ground, pixels
 * @property {number} climb  how fast it was rising, pixels per second
 * @property {number} shockT  when the lances last hit, ms
 */
/**
 * What the mount is doing, for one step of its live parts.
 * @typedef {Object} LiveStep
 * @property {number} now  ms
 * @property {number} [dt]  seconds since the last step
 * @property {number} frame  the frame of the mount's sheet on show
 * @property {number} speed  art pixels per second, forward
 * @property {boolean} [running]  in the charge
 * @property {number} [lift]  how far the hop has it off the ground, art pixels
 * @property {boolean} [shock]  true in the frame the lances hit
 * @property {'win' | 'loss' | null} [outcome]  once the duel is decided
 */
/**
 * One step as the parts see it.
 * @typedef {Object} Moment
 * @property {number} now
 * @property {number} dt
 * @property {number} frame
 * @property {Drive} drive
 * @property {boolean} shock
 * @property {boolean} footfall  a foot comes down in this step: the run cycle has moved on a frame
 * @property {number} speed
 * @property {number} lift
 * @property {number} push  the change of forward speed in this step, pixels per second
 * @property {number} toss  the change of upward speed in this step
 */

/** A link of the chain for about every this many pixels of length, and never fewer links than this. */
const PIXELS_PER_LINK = 2.2;
const MIN_LINKS = 3;
/**
 * How each kind of chain moves: stiff, drag and gravity are the Dangle's; wind is how hard the air pushes it
 * back at a run. A trunk is heavier than a tail and swings on for longer; an arm has two bones, and its
 * gravity points up: it holds its elbow high, whatever its hand is doing.
 * @type {Record<ChainKind, { stiff: number, drag: number, gravity: number, wind: number, links?: number }>}
 */
const CHAINS = {
  trunk: { stiff: 0.4, drag: 0.94, gravity: 300, wind: 5 },
  tail: { stiff: 0.2, drag: 0.9, gravity: 220, wind: 5 },
  catTail: { stiff: 0.5, drag: 0.93, gravity: 160, wind: 4 },
  thickTail: { stiff: 0.6, drag: 0.96, gravity: 260, wind: 1.5 },
  arm: { stiff: 0, drag: 0.97, gravity: -260, wind: 0.5, links: 2 },
};
/**
 * How each kind of springy part moves. stiffness and damping are the Spring's. bend: how much more the tip
 * turns than the root (0 for a part that turns as one piece). feelPush and feelToss: how hard a change of the
 * mount's forward and upward speed knocks it. step: the knock of every footfall at a run. shock: the knock
 * when the lances hit. spread: how much longer a wing is when it is raised. fan: the part does not turn, it
 * fans out (an elephant's ear).
 * Horns and antlers are tuned to be seen on a phone, where a mount is some forty art pixels at two or three
 * screen pixels each: a hit or a landing swings the tip of an antler by a good half of its length, and it
 * rings on for most of a second.
 * @type {Record<FlexKind, { stiffness: number, damping: number, bend: number, feelPush: number, feelToss: number, shock: number, step?: number, spread?: number, fan?: boolean }>}
 */
const FLEX = {
  horn: { stiffness: 700, damping: 5, bend: 1.6, feelPush: 0.02, feelToss: 0.1, shock: 16, step: 4 },
  antler: { stiffness: 420, damping: 3.6, bend: 1.3, feelPush: 0.02, feelToss: 0.09, shock: 13, step: 4 },
  antenna: { stiffness: 260, damping: 2.2, bend: 1.5, feelPush: 0.03, feelToss: 0.1, shock: 10, step: 2 },
  ear: { stiffness: 220, damping: 6, bend: 1.2, feelPush: 0.02, feelToss: 0.12, shock: 6 },
  puff: { stiffness: 400, damping: 7, bend: 0, feelPush: 0, feelToss: 0.05, shock: 8 },
  flapEar: { stiffness: 1200, damping: 60, bend: 0, feelPush: 0, feelToss: 0, shock: 0, fan: true },
  wing: { stiffness: 2500, damping: 90, bend: 0, feelPush: 0, feelToss: 0, shock: 0, spread: 0.35 },
  batWing: { stiffness: 2500, damping: 90, bend: 0.6, feelPush: 0, feelToss: 0, shock: 0 },
};
/** An elephant's ear fanned right out is this much wider and this much shorter. */
const FAN = { wider: 0.45, shorter: 0.2 };
/** No springy part turns further than this, radians. */
const MAX_TURN = 1.5;
/** The far ear is this many ms behind the near one, so the two never move as one. */
const FAR_EAR_LAG = 70;
/** How big the flame of a booster is, as a share of its full size, by what the mount is up to. */
const FLAME_POWER = { idle: 0.3, run: 1, shock: 1.3, win: 0.7, loss: 0.15 };
/** A mood lasts between these many ms, and the next one starts between these many ms after it ends. */
const MOOD_MS = [1100, 2400];
const PAUSE_MS = [1200, 4400];
/** The first mood of a part starts between these many ms after it appears. */
const FIRST_MOOD_MS = [600, 3100];
/** Moods that are a shove and not a wish: what they do to the part. */
const CHAIN_SHOVES = /** @type {Record<string, number>} */ ({ swing: 0.9, swish: 1.4 });
const TWITCH = 8;
/** The longest, the shortest and the usual time one step may cover, seconds. */
const MAX_STEP = 0.05;
const MIN_STEP = 0.001;
const USUAL_STEP = 0.016;
/** A change of the mount's speed is felt up to this much, pixels per second, */
const MAX_KNOCK = 150;
/** and as a push on the chains up to this much, pixels per second squared, of which they take this share. */
const MAX_FELT_ACCELERATION = 900;
const FELT_SHARE = 0.6;
/** At a run the chains flutter: this many pixels per second squared, up and down. */
const FLUTTER = 220;
/** The parts stay this far above the bottom edge of the ground line. */
const FLOOR = MG - 1;
/** A new chain is given this many steps to settle into its pose before it is first shown. */
const SETTLE_STEPS = 40;

const PACKED = {
  bolt: pack(BOLT),
  steelDark: pack(STEEL_DARK),
  flame: pack(FLAME),
  flameCore: pack(FLAME_CORE),
};

/** A random number between the two ends of a range. @param {number[]} range */
const between = ([low, high]) => low + Math.random() * (high - low);
/** @template T @param {T[]} list */
const pick = (list) => list[Math.floor(Math.random() * list.length)];
/** @param {number} value @param {number} limit */
const within = (value, limit) => Math.max(-limit, Math.min(limit, value));

// ---------------------------------------------------------------- making the parts

/**
 * A live part from its spec.
 * @param {PartSpec} spec
 * @returns {LivePart}
 */
function makePart(spec) {
  const whim = { mood: null, until: 0, next: 0 };
  const edged = spec.model === 'chain' && spec.edge;
  const tag = SOLID | (spec.rim ? RIMMED : 0) | (spec.behind ? BEHIND : 0) | (edged ? EDGED : 0);
  if (spec.model === 'flame') return { ...whim, model: 'flame', spec, tag };
  if (spec.model === 'flex') {
    const spring = new Spring(FLEX[spec.kind]);
    return { ...whim, model: 'flex', spec, spring, tag, colours: spec.shapes.map((s) => pack(s.colour)) };
  }
  const { links, ...physics } = CHAINS[spec.kind];
  const d = new Dangle({
    segments: links || Math.max(MIN_LINKS, Math.round(spec.len / PIXELS_PER_LINK)),
    length: spec.len,
    ...physics,
  });
  d.reset(spec.anchors[0][0], spec.anchors[0][1]);
  /** @type {LiveChain} */
  const chain = {
    ...whim,
    model: 'chain',
    spec,
    d,
    tag,
    colour: pack(spec.colour),
    tuft: pack(spec.tuft || spec.colour),
  };
  const standing = {
    now: 0,
    dt: USUAL_STEP,
    frame: 0,
    drive: 'idle',
    shock: false,
    footfall: false,
    speed: 0,
    lift: 0,
    push: 0,
    toss: 0,
  };
  for (let i = 0; i < SETTLE_STEPS; i++) stepChain(chain, /** @type {Moment} */ (standing));
  return chain;
}

/**
 * The live layer of one mount: a canvas texture the size of a mount frame, and (once setParts has been
 * called) the parts on it.
 * @param {LiveHost} scene
 * @param {string} key
 * @returns {LiveLayer}
 */
export function makeLive(scene, key) {
  const textures = scene.textures;
  const tex = /** @type {LiveTexture} */ (
    textures.exists(key) ? textures.get(key) : textures.createCanvas(key, MW, MH)
  );
  const image = tex.context.createImageData(MW, MH);
  return {
    key,
    tex,
    image,
    bitmap: new Bitmap(MW, MH, image.data),
    parts: [],
    masks: [],
    sig: '',
    fresh: true,
    frame: 0,
    now: 0,
    drive: 'idle',
    speed: 0,
    lift: 0,
    climb: 0,
    shockT: -1e9,
  };
}

/**
 * Give the layer the live parts of this mount. Does nothing if it has them already.
 * @param {LiveLayer} live
 * @param {LiveMount} mount  from liveMount() in the painter
 */
export function setParts(live, mount) {
  if (mount.key === live.sig) return;
  live.sig = mount.key;
  live.masks = mount.masks;
  live.parts = mount.parts.map(makePart);
  live.fresh = true;
  if (!live.parts.length) wipe(live);
}

/** Clear the texture. @param {LiveLayer} live */
function wipe(live) {
  live.bitmap.clear();
  live.tex.context.putImageData(live.image, 0, 0);
  live.tex.refresh();
}

// ---------------------------------------------------------------- stepping

/**
 * Now and then a part whose mount stands still gets a new mood; some moods start with a shove.
 * @param {LivePart} part
 * @param {Moment} m
 */
function whim(part, m) {
  if (part.model === 'flame') return;
  if (!part.next) part.next = m.now + between(FIRST_MOOD_MS);
  if (m.drive !== 'idle') {
    part.mood = null;
    part.next = Math.max(part.next, m.now + PAUSE_MS[0]);
    return;
  }
  if (m.now > part.until) part.mood = null;
  if (m.now <= part.next) return;
  part.until = m.now + between(MOOD_MS);
  part.next = part.until + between(PAUSE_MS);
  const moods = MOODS[part.spec.kind];
  if (!moods.length) return;
  const mood = pick(moods);
  part.mood = mood;
  const side = Math.random() < 0.5 ? -1 : 1;
  if (part.model === 'chain' && CHAIN_SHOVES[mood]) part.d.kick(side * CHAIN_SHOVES[mood], -0.3);
  if (part.model === 'flex' && mood === 'twitch') part.spring.kick(side * TWITCH);
}

/**
 * One step of a chain: it hangs from its anchor in the wind of the run, feels the mount speed up, stop and
 * hop, and reaches for whatever it wishes for.
 * @param {LiveChain} part
 * @param {Moment} m
 */
function stepChain(part, m) {
  const { spec, d } = part;
  const [x, y] = spec.anchors[m.frame];
  // the ground stays where it is when the mount hops
  const floor = Math.min(MH - 1, FLOOR + m.lift);
  const want = chainWish(spec.kind, m.drive, part.mood, { len: spec.len, ground: floor - y, t: m.now });
  const flutter = m.drive === 'run' ? Math.sin(m.now / 55 + x) * FLUTTER : 0;
  const wind = {
    x: -m.speed * CHAINS[spec.kind].wind - within(m.push / m.dt, MAX_FELT_ACCELERATION) * FELT_SHARE,
    y: flutter + within(m.toss / m.dt, MAX_FELT_ACCELERATION) * FELT_SHARE,
  };
  const target = want
    ? { x: within(x + want.x - MW / 2, MW / 2 - 2) + MW / 2, y: Math.max(2, y + want.y) }
    : null;
  d.step(m.dt, { x, y }, { wind, floor, target, pull: want ? want.pull : 0 });
}

/**
 * One step of a springy part: knocked by the hit and by the mount's hops, drawn to where it wants to be.
 * @param {LiveFlex} part
 * @param {Moment} m
 */
function stepFlex(part, m) {
  const { spec, spring } = part;
  const tuning = FLEX[spec.kind];
  if (m.shock) spring.kick(tuning.shock);
  if (m.footfall && tuning.step) spring.kick(-tuning.step);
  // speeding up lays it back; so does the ground coming up under a hop
  spring.kick(-(m.push * tuning.feelPush + m.toss * tuning.feelToss));
  const lag = spec.kind === 'ear' && spec.behind ? FAR_EAR_LAG : 0;
  spring.step(m.dt, flexAim(spec.kind, m.drive, part.mood, m.now - lag));
  spring.value = within(spring.value, MAX_TURN);
}

/**
 * Advance the parts by one step.
 * @param {LiveLayer} live
 * @param {LiveStep} step
 */
export function stepLive(live, step) {
  if (!live.parts.length) return;
  const dt = Math.min(MAX_STEP, Math.max(MIN_STEP, step.dt || USUAL_STEP));
  if (step.shock) live.shockT = step.now;
  const fresh = live.fresh;
  const lift = step.lift || 0;
  // the first step has nothing to compare with
  const climb = fresh ? 0 : (lift - live.lift) / dt;
  const frame = Math.max(0, Math.min(live.masks.length - 1, step.frame));
  const drive = driveOf({ now: step.now, shockT: live.shockT, outcome: step.outcome, running: step.running });
  /** @type {Moment} */
  const m = {
    now: step.now,
    dt,
    frame,
    drive,
    shock: !!step.shock,
    footfall: !fresh && drive === 'run' && frame !== live.frame,
    speed: step.speed,
    lift,
    push: fresh ? 0 : within(step.speed - live.speed, MAX_KNOCK),
    toss: fresh ? 0 : within(climb - live.climb, MAX_KNOCK),
  };
  Object.assign(live, {
    fresh: false,
    frame: m.frame,
    now: m.now,
    drive: m.drive,
    speed: m.speed,
    lift,
    climb,
  });
  for (const part of live.parts) {
    whim(part, m);
    if (part.model === 'chain') stepChain(part, m);
    else if (part.model === 'flex') stepFlex(part, m);
  }
}

// ---------------------------------------------------------------- drawing

/**
 * A claw arm: two steel bones with a bolt at the elbow, and a claw of two prongs on the hand.
 * @param {LiveLayer} live
 * @param {LiveChain} part
 * @param {Pixel[]} points  shoulder, elbow, hand
 */
function drawArm(live, part, points) {
  const { bitmap } = live;
  const [, elbow, hand] = points;
  bitmap.line(points, part.spec.w0, part.spec.w1, part.colour, part.tag);
  bitmap.dot(elbow[0], elbow[1], 1, PACKED.bolt, part.tag);
  const forearm = Math.atan2(hand[1] - elbow[1], hand[0] - elbow[0]);
  const gape = 0.2 + 0.7 * clawOpen(live.drive, part.mood, live.now);
  const reach = part.spec.claw || 0;
  for (const side of [-1, 1]) {
    const angle = forearm + side * gape;
    const tip = /** @type {Pixel} */ ([hand[0] + Math.cos(angle) * reach, hand[1] + Math.sin(angle) * reach]);
    bitmap.line([hand, tip], 1.2, 1, PACKED.steelDark, part.tag);
  }
}

/**
 * A chain: a tapering line along its points, a stiff stub where it leaves the body, a tuft on the tip.
 * @param {LiveLayer} live
 * @param {LiveChain} part
 */
function drawChain(live, part) {
  const { bitmap } = live;
  const { spec, d, tag } = part;
  const points = d.pts.map((point) => /** @type {Pixel} */ ([point.x, point.y]));
  if (spec.kind === 'arm') {
    drawArm(live, part, points);
    return;
  }
  if (spec.stub) {
    const [x, y] = points[0];
    bitmap.line([[x + spec.stub[0], y + spec.stub[1]], points[0]], spec.w0, spec.w0, part.colour, tag);
  }
  bitmap.line(points, spec.w0, spec.w1, part.colour, tag);
  if (spec.tuft) bitmap.dot(d.tip.x, d.tip.y, spec.tuftSize || spec.w1 + 2, part.tuft, tag);
}

/**
 * Where a point of a springy part is when the part is turned by `turn`: the offset from the anchor.
 * @param {Pixel} point  offset from the anchor, as painted
 * @param {number} turn
 * @param {FlexKind} kind
 * @param {number} len  how far the tip of the part is from the anchor
 * @returns {Pixel}
 */
export function turned([dx, dy], turn, kind, len) {
  const tuning = FLEX[kind];
  if (tuning.fan) return [dx * (1 + FAN.wider * turn), dy * (1 - FAN.shorter * turn)];
  const share = tuning.bend ? Math.min(1, Math.hypot(dx, dy) / len) ** tuning.bend : 1;
  const angle = turn * share;
  const scale = 1 + (tuning.spread || 0) * Math.max(0, Math.min(1, turn));
  const cos = Math.cos(angle) * scale;
  const sin = Math.sin(angle) * scale;
  return [dx * cos - dy * sin, dx * sin + dy * cos];
}

/**
 * A springy part: its shapes, turned as far as its spring has it.
 * @param {LiveLayer} live
 * @param {LiveFlex} part
 */
function drawFlex(live, part) {
  const { spec, tag } = part;
  const [x, y] = spec.anchors[live.frame];
  spec.shapes.forEach((shape, i) => {
    const points = shape.points.map((point) => {
      const [dx, dy] = turned(point, part.spring.value, spec.kind, spec.len);
      return /** @type {Pixel} */ ([x + dx, y + dy]);
    });
    if (shape.width) live.bitmap.line(points, shape.width, shape.width, part.colours[i], tag);
    else live.bitmap.fill(points, part.colours[i], tag);
  });
}

/**
 * The flame of a booster: a tongue of fire with a pale core, a different length every frame.
 * @param {LiveLayer} live
 * @param {LiveFlame} part
 */
function drawFlame(live, part) {
  const { spec, tag } = part;
  const [x, y] = spec.anchors[live.frame];
  const reach = spec.size * FLAME_POWER[live.drive] * (0.6 + 0.5 * Math.random());
  const flicker = Math.random() - 0.5;
  const base = 2 + spec.size * 0.25;
  live.bitmap.line(
    [
      [x, y],
      [x - reach, y + flicker * 2],
    ],
    base,
    1,
    PACKED.flame,
    tag,
  );
  live.bitmap.line(
    [
      [x, y],
      [x - reach * 0.5, y + flicker],
    ],
    base * 0.5,
    1,
    PACKED.flameCore,
    tag,
  );
}

/**
 * Paint the parts on the layer's texture as hard pixels, back to front, with the rim and the shaded
 * underside the baked animals have.
 * @param {LiveLayer} live
 */
export function drawLive(live) {
  if (!live.parts.length) return;
  live.bitmap.clear();
  for (const part of live.parts) {
    if (part.model === 'chain') drawChain(live, part);
    else if (part.model === 'flex') drawFlex(live, part);
    else drawFlame(live, part);
  }
  live.bitmap.finish(live.masks[live.frame] || null);
  live.tex.context.putImageData(live.image, 0, 0);
  live.tex.refresh();
}
