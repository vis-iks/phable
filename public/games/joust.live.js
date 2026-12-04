// @ts-check
// The parts of a mount that are alive: trunks and long tails. They are not in the sprite sheet. Each is a
// Dangle (a hanging chain with physics) drawn every frame as hard pixels on a small canvas that lies exactly
// over the mount sprite. They swing and stream back when the animal runs, and they have moods of their own: a
// trunk sniffs the grass, salutes, scratches behind an ear, points ahead in the charge and trumpets straight up
// when the lances hit. Looks only: every phone runs its own, the duel does not read any of it.
//
// Not wired into the stage yet: nothing imports this file, and the painter does not yet say where an animal's
// parts are attached (the specs that setParts() takes).
import { Dangle } from '../lib/dangle.js';
import { MW, MH, MG } from './joust.art.js';

/**
 * Where a live part hangs and what it looks like, in mount canvas pixels, the animal facing right.
 * @typedef {Object} PartSpec
 * @property {'trunk' | 'tail'} kind
 * @property {number} x  where it is attached
 * @property {number} y
 * @property {number} len
 * @property {number} w0  width at the root
 * @property {number} w1  width at the tip
 * @property {string} colour
 * @property {string} rim  the animal's own dark shade, drawn round it
 * @property {string} [tuft]  colour of a tuft on the tip
 */
/**
 * A live part: its spec, its chain and its mood. `until` is when the mood ends and `next` when the next one
 * may start (ms).
 * @typedef {PartSpec & { d: Dangle, mood: string | null, until: number, next: number }} LivePart
 */
/**
 * The canvas texture the parts are drawn on (a Phaser CanvasTexture, as far as this file uses it).
 * @typedef {{ context: CanvasRenderingContext2D, refresh(): unknown }} LiveTexture
 */
/**
 * The live layer of one mount.
 * @typedef {Object} LiveLayer
 * @property {string} key
 * @property {LiveTexture} tex
 * @property {LivePart[]} parts
 * @property {number} speed  the mount's speed in the last step
 * @property {number} shockT  when the lances last hit, ms
 * @property {string} sig  which animal the parts were made for
 */
/**
 * What the mount is doing, for one step of its live parts.
 * @typedef {Object} LiveStep
 * @property {number} now  ms
 * @property {number} [dt]  seconds since the last step
 * @property {number} speed  art pixels per second, forward
 * @property {boolean} [running]
 * @property {number} [bob]  pixels up
 * @property {boolean} [shock]  true in the frame of the hit
 * @property {boolean} [cheer]
 */

/** A link of the chain for about every this many pixels of length, and never fewer links than this. */
const PIXELS_PER_LINK = 2.2;
const MIN_LINKS = 3;
/** A trunk is stiffer and heavier than a tail, and swings on for longer. */
const TRUNK_PHYSICS = { stiff: 0.4, drag: 0.94, gravity: 300 };
const TAIL_PHYSICS = { stiff: 0.2, drag: 0.9, gravity: 220 };
/** What a part may feel like doing when its animal stands still. Swinging is twice as likely as the rest. */
const TRUNK_MOODS = ['sniff', 'salute', 'scratch', 'swing', 'swing'];
const TAIL_MOODS = ['swish', 'swish', 'flag'];
/** A shock (the lances hitting) shows in the parts for this long, ms. */
const SHOCK_MS = 900;
/** The longest and the usual time one step may cover, seconds. */
const MAX_STEP = 0.05;
const USUAL_STEP = 0.016;
/** The mount's change of speed is felt up to this much, pixels per second squared. */
const MAX_FELT_ACCELERATION = 900;
/** The parts stay this far above the bottom edge of the ground line. */
const FLOOR = MG - 1;
/** Each link is drawn as this many squares. */
const SQUARES_PER_LINK = 4;
/** The rim starts this far along the part, so the root joins the body without one. */
const RIM_FROM = 0.15;

/** @template T @param {T[]} list */
const pick = (list) => list[Math.floor(Math.random() * list.length)];

/**
 * A live part from its spec.
 * @param {PartSpec} spec
 * @returns {LivePart}
 */
function part(spec) {
  const physics = spec.kind === 'trunk' ? TRUNK_PHYSICS : TAIL_PHYSICS;
  const chain = new Dangle({
    segments: Math.max(MIN_LINKS, Math.round(spec.len / PIXELS_PER_LINK)),
    length: spec.len,
    ...physics,
  });
  chain.reset(spec.x, spec.y);
  return { ...spec, d: chain, mood: null, until: 0, next: 600 + Math.random() * 2500 };
}

/**
 * The live layer of one mount: a canvas texture the size of a mount frame and the parts on it.
 * @param {{ textures: { exists(key: string): boolean, get(key: string): LiveTexture, createCanvas(key: string, width: number, height: number): LiveTexture } }} scene
 * @param {string} key
 * @returns {LiveLayer}
 */
export function makeLive(scene, key) {
  const tex = scene.textures.exists(key) ? scene.textures.get(key) : scene.textures.createCanvas(key, MW, MH);
  return { key, tex, parts: [], speed: 0, shockT: -1e9, sig: '' };
}

/**
 * Give the layer the parts of this animal. Does nothing if they are the same as before (same `sig`).
 * @param {LiveLayer} live
 * @param {PartSpec[]} specs
 * @param {string} sig
 */
export function setParts(live, specs, sig) {
  if (sig === live.sig) return;
  live.sig = sig;
  live.parts = specs.map(part);
}

/**
 * Where a part wants its tip right now, and how hard: [x, y, pull], or null to just hang.
 * @param {LivePart} p
 * @param {LiveStep} c
 * @param {LiveLayer} live
 * @returns {[number, number, number] | null}
 */
function wish(p, c, live) {
  const t = c.now;
  const shocked = t - live.shockT < SHOCK_MS;
  if (p.kind === 'trunk') {
    // trumpet
    if (shocked) return [p.x + 2 + Math.sin(t / 40) * 1.5, p.y - p.len, 1];
    // wave
    if (c.cheer) return [p.x + 4 + Math.sin(t / 110) * 3, p.y - p.len * 0.8, 1];
    // point it at the enemy like a second lance
    if (c.running) return [p.x + p.len * 0.85, p.y - p.len * 0.15 + Math.sin(t / 70) * 1.2, 0.45];
    if (p.mood === 'sniff') return [p.x + 4 + Math.sin(t / 85) * 2, FLOOR, 0.75];
    if (p.mood === 'salute') return [p.x + 5, p.y - p.len * 0.75 + Math.sin(t / 120) * 1.5, 1];
    if (p.mood === 'scratch') return [p.x - p.len * 0.8, p.y - p.len * 0.45 + Math.sin(t / 60) * 1.3, 1];
    return null;
  }
  // a tail stands straight out in a fright
  if (shocked) return [p.x - p.len, p.y - 2, 1];
  if (c.cheer) return [p.x - p.len * 0.5 + Math.sin(t / 60) * 3, p.y - p.len * 0.7, 0.9];
  if (p.mood === 'flag') return [p.x - p.len * 0.4, p.y - p.len * 0.8, 0.9];
  return null;
}

/**
 * Now and then a part that stands still gets a new mood; some moods start with a shove.
 * @param {LivePart} p
 * @param {number} now
 */
function newMood(p, now) {
  const trunk = p.kind === 'trunk';
  p.mood = pick(trunk ? TRUNK_MOODS : TAIL_MOODS);
  p.until = now + 1100 + Math.random() * 1300;
  p.next = p.until + 1200 + Math.random() * 3200;
  if (p.mood === 'swing' || p.mood === 'swish') {
    const direction = Math.random() < 0.5 ? -1 : 1;
    p.d.kick(direction * (trunk ? 0.9 : 1.4), -0.3);
  }
}

/**
 * Advance the parts by one step.
 * @param {LiveLayer} live
 * @param {LiveStep} c
 */
export function stepLive(live, c) {
  if (!live.parts.length) return;
  if (c.shock) live.shockT = c.now;
  const dt = Math.min(MAX_STEP, c.dt || USUAL_STEP);
  const acceleration = (c.speed - live.speed) / dt;
  live.speed = c.speed;
  const bob = c.bob || 0;
  for (const p of live.parts) {
    if (!c.running && c.now > p.next) newMood(p, c.now);
    if (c.now > p.until || c.running) p.mood = null;
    const want = wish(p, c, live);
    // the parts stream back at a run, lurch when the mount speeds up or stops, and flutter while it runs
    const felt = Math.max(-MAX_FELT_ACCELERATION, Math.min(MAX_FELT_ACCELERATION, acceleration));
    const wind = {
      x: -c.speed * 5 - felt * 0.6,
      y: c.running ? Math.sin(c.now / 55 + p.x) * 220 : 0,
    };
    p.d.step(
      dt,
      { x: p.x, y: p.y - bob },
      {
        wind,
        floor: FLOOR,
        target: want ? { x: want[0], y: want[1] - bob } : null,
        pull: want ? want[2] : 0,
      },
    );
  }
}

/**
 * Paint the parts as hard pixels: squares along each chain, a rim of the animal's own dark shade first, then
 * the colour, then a tuft.
 * @param {LiveLayer} live
 */
export function drawLive(live) {
  const g = live.tex.context;
  g.clearRect(0, 0, MW, MH);
  if (!live.parts.length) {
    live.tex.refresh();
    return;
  }
  /** A square of side w centred on (x, y), grown by `grow` pixels on every side. @param {number} x @param {number} y @param {number} w @param {number} grow */
  const square = (x, y, w, grow) => {
    g.fillRect(Math.round(x - w / 2) - grow, Math.round(y - w / 2) - grow, w + 2 * grow, w + 2 * grow);
  };
  // two passes over all parts: every rim first, so no rim is drawn over another part's colour
  for (const rimPass of [true, false]) {
    for (const p of live.parts) {
      const points = p.d.pts;
      const links = points.length - 1;
      g.fillStyle = rimPass ? p.rim : p.colour;
      for (let i = 0; i < links; i++) {
        for (let k = 0; k < SQUARES_PER_LINK; k++) {
          const along = (i + k / SQUARES_PER_LINK) / links;
          const x = points[i].x + (points[i + 1].x - points[i].x) * (k / SQUARES_PER_LINK);
          const y = points[i].y + (points[i + 1].y - points[i].y) * (k / SQUARES_PER_LINK);
          const w = Math.max(1, Math.round(p.w0 + (p.w1 - p.w0) * along));
          if (!rimPass) square(x, y, w, 0);
          else if (along > RIM_FROM) square(x, y, w, 1);
        }
      }
      const end = points[links];
      const tipWidth = Math.max(1, Math.round(p.w1)) + (p.tuft ? 2 : 0);
      if (rimPass) {
        square(end.x, end.y, tipWidth, 1);
      } else {
        g.fillStyle = p.tuft || p.colour;
        square(end.x, end.y, tipWidth, 0);
      }
    }
  }
  live.tex.refresh();
}
