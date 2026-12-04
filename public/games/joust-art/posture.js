// @ts-check
// How an animal carries itself: the outline of its body in profile, and where things sit on that body.
import { isSlug } from '../../shared/joust-model.js';
import { canvasX, canvasY } from './canvas.js';

/** @typedef {import('../../shared/joust-types.js').Genome} Genome */
/** @typedef {import('../../shared/joust-types.js').Posture} Posture */
/** @typedef {import('../../shared/joust-types.js').MountBody} MountBody */
/** @typedef {import('../../shared/joust-types.js').Layer} Layer */
/** @typedef {import('../../shared/joust-types.js').BuildKind} BuildKind */

/** With more hop than this an animal is a hopper: it sits up on its haunches and jumps instead of walking. */
export const HOPPER_HOP = 0.45;

/**
 * How an animal of each build carries itself. slope: how much the shoulders stand above the hips; wither and
 * dip: the bump over the shoulders and the hollow of the loin; chest and waist: how far the underside hangs
 * below the midline at the front and at the back (in body radii, so a small number is a lot of daylight under
 * the belly); fall and rump: how round the front and the back end are; hip and sho: where the near legs stand along the body; out:
 * how far the head pokes out in front of the chest (in head sizes).
 * @type {Record<BuildKind, Posture>}
 */
export const POSTURE = {
  round: {
    slope: 0,
    wither: 0,
    dip: 0,
    chest: 0.85,
    waist: 0.85,
    fall: 0.5,
    rump: 0.5,
    hip: 0.6,
    sho: 0.5,
    out: -0.3,
  },
  box: {
    slope: 0,
    wither: 0.06,
    dip: 0,
    chest: 0.46,
    waist: 0.4,
    fall: 0.22,
    rump: 0.42,
    hip: 0.72,
    sho: 0.6,
    out: -0.25,
  },
  cat: {
    slope: -0.02,
    wither: 0.07,
    dip: 0.07,
    chest: 0.6,
    waist: 0.38,
    fall: 0.3,
    rump: 0.3,
    hip: 0.74,
    sho: 0.64,
    out: 0.3,
  },
  deer: {
    slope: 0.06,
    wither: 0.1,
    dip: 0.06,
    chest: 0.85,
    waist: 0.4,
    fall: 0.3,
    rump: 0.3,
    hip: 0.76,
    sho: 0.6,
    out: 0,
  },
  bird: {
    slope: -0.12,
    wither: 0,
    dip: 0,
    chest: 1,
    waist: 0.3,
    fall: 0.4,
    rump: 0.4,
    hip: 0.1,
    sho: 0,
    out: 0,
  },
  low: {
    slope: 0,
    wither: 0,
    dip: 0,
    chest: 0.32,
    waist: 0.32,
    fall: 0.4,
    rump: 0.4,
    hip: 0.62,
    sho: 0.55,
    out: -0.1,
  },
};

/** A crab is a wide flat plate, round at both ends, carried on its legs. */
const CRAB_PLATE = { chest: 0.55, waist: 0.55, fall: 0.5, rump: 0.5 };
/** A hopper sits up, so its chest hangs no lower than this, */
const HOPPER_CHEST = 0.55;
/** and its body is an egg: a round rump on the ground, narrowing toward the head. */
const HOPPER_EGG = { fall: 0.75, rump: 0.6 };
/** How much a full-length neck lifts the shoulders above the hips. */
const NECK_SLOPE = 0.32;

/**
 * The posture of this animal: its build's, except that a long neck lifts the shoulders above the hips, a crab
 * is a flat plate carried on its legs, and a hopper sits up, egg-shaped, with daylight under its chest.
 * @param {Genome} genome
 * @returns {Posture}
 */
export function posture(genome) {
  const p = { ...(POSTURE[genome.build] || POSTURE.round) };
  if (genome.feet === 'crab') Object.assign(p, CRAB_PLATE);
  if (genome.hop > HOPPER_HOP && !isSlug(genome)) {
    p.chest = Math.min(p.chest, HOPPER_CHEST);
    p.fall = Math.max(p.fall, HOPPER_EGG.fall);
    p.rump = Math.max(p.rump, HOPPER_EGG.rump);
  }
  if (isSlug(genome)) p.slope = 0;
  else p.slope = p.slope + (genome.build === 'bird' ? 0 : genome.neck * NECK_SLOPE);
  return p;
}

/**
 * A bump of height 1 centred on `centre`, `width` wide, at position u.
 * @param {number} u
 * @param {number} centre
 * @param {number} width
 */
const bump = (u, centre, width) => Math.exp(-(((u - centre) / width) ** 2));

/**
 * The torso in profile: for u from -1 (rump) to 1 (chest), the height of the spine and of the underside above
 * the midline, in body radii: [spine, underside].
 * @param {Posture} p
 * @param {number} u
 */
export function profile(p, u) {
  // both ends are rounded off: `roundness` runs from 0 at the very end to 1 where the body is at full height
  const fromEnd = Math.min(1, (1 - Math.abs(u)) / (u < 0 ? p.rump : p.fall));
  const roundness = Math.sqrt(Math.max(0, 1 - (1 - fromEnd) ** 2));
  // the underside eases from the waist (back) to the chest (front)
  const t = Math.max(0, Math.min(1, (u + 0.55) / 0.95));
  const depth = p.waist + (p.chest - p.waist) * t * t * (3 - 2 * t);
  const spine = (1 + p.wither * bump(u, 0.55, 0.25) - p.dip * bump(u, -0.15, 0.35)) * roundness + p.slope * u;
  const underside = -depth * roundness + p.slope * u;
  return [spine, underside];
}

/** How many steps the outline of the torso takes from rump to chest. */
const OUTLINE_STEPS = 28;

/**
 * Trace the outline of the torso on g (for the caller to fill): one line over the spine from rump to shoulder
 * and one back under chest and belly.
 * @param {Layer} g
 * @param {Posture} p
 * @param {number} halfLength
 * @param {number} radius
 * @param {number} cy  height of the middle of the body
 */
export function bodyPath(g, p, halfLength, radius, cy) {
  /** @type {number[][]} */
  const top = [];
  /** @type {number[][]} */
  const bottom = [];
  for (let i = 0; i <= OUTLINE_STEPS; i++) {
    const u = -1 + i / (OUTLINE_STEPS / 2);
    const [spine, underside] = profile(p, u);
    top.push([u * halfLength, cy + radius * spine]);
    bottom.push([u * halfLength, cy + radius * underside]);
  }
  g.beginPath();
  top.forEach(([x, y], i) => (i ? g.lineTo(canvasX(x), canvasY(y)) : g.moveTo(canvasX(x), canvasY(y))));
  bottom.reverse().forEach(([x, y]) => g.lineTo(canvasX(x), canvasY(y)));
  g.closePath();
}

// ---------------------------------------------------------------- points on the body
// A hopper sits up, so its body is tilted about its middle. These turn "somewhere along the body" into mount
// coordinates, tilt included. All return [x, y].

/**
 * A point of the tilted body: x along the spine from the middle, y above the midline, both in art pixels.
 * @param {Pick<MountBody, 'tilt' | 'cy'>} body
 * @param {number} x
 * @param {number} y
 */
export function bodyPoint(body, x, y) {
  const { cos, sin } = body.tilt;
  return [x * cos - y * sin, body.cy + x * sin + y * cos];
}

/**
 * The same in body units: u from -1 (rump) to 1 (chest), v in body radii above the sloping midline.
 * @param {MountBody} body
 * @param {number} u
 * @param {number} v
 */
export function torsoPoint(body, u, v) {
  return bodyPoint(body, u * body.halfLength, body.geo.rb * (v + body.posture.slope * u));
}

/**
 * A point on the line of the back.
 * @param {MountBody} body
 * @param {number} u
 */
export function backPoint(body, u) {
  return torsoPoint(body, u, profile(body.posture, u)[0] - body.posture.slope * u);
}

/**
 * A point on the underside.
 * @param {MountBody} body
 * @param {number} u
 */
export function bellyPoint(body, u) {
  return torsoPoint(body, u, profile(body.posture, u)[1] - body.posture.slope * u);
}

/**
 * Run `draw` with the layer turned about the middle of the body by the animal's tilt.
 * @param {Pick<MountBody, 'tilt' | 'cy'>} body
 * @param {Layer} g
 * @param {() => void} draw
 */
export function tilted(body, g, draw) {
  g.save();
  g.translate(canvasX(0), canvasY(body.cy));
  g.rotate(-body.tilt.angle);
  g.translate(-canvasX(0), -canvasY(body.cy));
  draw();
  g.restore();
}
