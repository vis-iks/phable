// @ts-check
// Legs: the jointed walking leg, the folded jumping leg of a hopper with its small arms, and a crab's eight.
import { tone } from '../../lib/creature.js';
import { TAU, chain, disc, px } from './canvas.js';
import { bellyPoint, torsoPoint } from './posture.js';

/** @typedef {import('../../shared/joust-types.js').MountBody} MountBody */
/** @typedef {import('../../shared/joust-types.js').MountPaint} MountPaint */
/** @typedef {import('../../shared/joust-types.js').MountPlan} MountPlan */
/** @typedef {import('../../shared/joust-types.js').LegPlan} LegPlan */
/** @typedef {import('../../shared/joust-types.js').Joint} Joint */
/** @typedef {import('../../shared/joust-types.js').Layer} Layer */
/** @typedef {import('../../shared/joust-types.js').FeetKind} FeetKind */
/** @typedef {'bird' | 'column' | 'low' | 'deer' | 'cat'} LegStyle */

/** The part of a number after the point. @param {number} v */
const fraction = (v) => v - Math.floor(v);

// ---------------------------------------------------------------- the walk cycle
/** A foot is on the ground for this share of the cycle and in the air for the rest. */
const STANCE = 0.62;
const SWING = 0.38;
/** How high a foot is lifted in the swing, as a share of the leg's length. */
const FOOT_LIFT = 0.35;
/** A leg can stretch this many pixels past its length before the foot is pulled in. */
const OVERREACH = 0.6;
/** The far legs are half a cycle behind the near ones, and the forelegs a good quarter behind the hind legs. */
const FAR_SIDE_LAG = 0.5;
const FORELEG_LAG = 0.27;
/** The shortest step a foot takes along the ground, and the step as a share of the height of the hip. */
const MIN_STRIDE = 3.5;
const STRIDE_PER_HIP_HEIGHT = 0.9;

// ---------------------------------------------------------------- leg shapes
/**
 * Hind leg joints by leg style, from the widths at the hip (top) and at the foot (bottom): a column, a bird's
 * backward knee, a sprawl, or a haunch, stifle and hock.
 * @type {Record<LegStyle, (top: number, bottom: number) => Joint[]>}
 */
const HIND_JOINTS = {
  bird: (top) => [
    [0, 0, top * 1.7],
    [0.45, -0.1, top * 0.8],
  ],
  column: (top) => [
    [0, 0, top * 1.2],
    [0.5, 0, top],
  ],
  low: (top) => [
    [0, 0, top * 1.3],
    [0.5, -0.2, top],
  ],
  deer: (top, bottom) => [
    [0, 0, top * 2],
    [0.36, 0.07, top * 0.95],
    [0.68, -0.07, bottom],
  ],
  cat: (top, bottom) => [
    [0, 0, top * 1.9],
    [0.4, 0.13, top],
    [0.74, -0.13, bottom],
  ],
};

/**
 * Foreleg joints by leg style: shoulder, knee and, on a cat, a wrist. A bird has no forelegs; if it is ever
 * asked for them it gets a cat's.
 * @type {Record<LegStyle, (top: number, bottom: number) => Joint[]>}
 */
const FORE_JOINTS = {
  column: (top) => [
    [0, 0, top * 1.15],
    [0.5, 0, top],
  ],
  low: (top) => [
    [0, 0, top * 1.2],
    [0.5, -0.2, top],
  ],
  deer: (top, bottom) => [
    [0, 0, top * 1.4],
    [0.48, 0.02, bottom * 1.15],
  ],
  cat: (top, bottom) => [
    [0, 0, top * 1.3],
    [0.5, -0.03, bottom * 1.2],
    [0.8, 0.04, bottom],
  ],
  bird: (top, bottom) => FORE_JOINTS.cat(top, bottom),
};

/** A hopper's forelegs are short and thin, whatever its build. */
const HOPPER_FORE_JOINTS = /** @type {Joint[]} */ ([
  [0, 0, 2.6],
  [0.5, 0.04, 1.9],
]);
const HOPPER_FORE_FOOT_WIDTH = 1.7;
/** A hopper's forelegs leave the body this far forward of the shoulder, and are planted this far ahead of that. */
const HOPPER_FORE_SHIFT = 2;
const HOPPER_FORE_REACH = 2.5;
/** The far legs of a hopper stand this far in from the near ones: close, so there is daylight under the belly. */
const HOPPER_FAR_OFFSET = 1.6;
/** The far legs of a sprawling animal stand this far in from the near ones: in pairs, clear of each other. */
const LOW_FAR_OFFSET = 2;

/**
 * Which kind of leg this animal walks on.
 * @param {MountBody['is']} is
 * @returns {LegStyle}
 */
function legStyle(is) {
  if (is.bird) return 'bird';
  if (is.column) return 'column';
  if (is.low) return 'low';
  if (is.deer) return 'deer';
  return 'cat';
}

/**
 * Leg width at the hip and at the foot. Heavier animals stand on thicker legs; a true bird's stay thin.
 * @param {MountBody} body
 * @param {LegStyle} style
 */
function legWidths(body, style) {
  const { bulk, legs, build } = body.genome;
  if (style === 'bird') {
    const thin = build === 'bird';
    return { top: 2 + (thin ? 0 : bulk * 1.5), bottom: 1.4 + (thin ? 0 : bulk) };
  }
  if (style === 'column') {
    const top = 2 + bulk * 1.6 + legs * 3;
    return { top, bottom: top * 0.9 };
  }
  if (style === 'deer') return { top: 2.4 + bulk * 1.4, bottom: 1.5 + bulk * 0.9 };
  return { top: 2.6 + bulk * 2, bottom: 1.9 + bulk * 1.1 };
}

/**
 * Work out the legs of this animal once per frame: widths, where they leave the body, joints, stride.
 * @param {MountBody} body
 * @returns {LegPlan}
 */
export function planLegs(body) {
  const { is, posture, colours } = body;
  const style = legStyle(is);
  const { top, bottom } = legWidths(body, style);
  // a bird's legs stand under the middle of its body; a deer's and a cat's hips sit a little above the midline
  const hip = is.bird
    ? torsoPoint(body, -0.08, -0.4)
    : torsoPoint(body, -posture.hip, is.deer || is.cat ? 0.2 : 0);
  const shoulder = torsoPoint(body, posture.sho, 0);
  let toe = 1;
  if (is.cat) toe = 2;
  else if (is.low || is.bird) toe = 3;
  return {
    top,
    bottom,
    hipX: hip[0],
    hipY: hip[1],
    shoulderX: shoulder[0],
    shoulderY: shoulder[1],
    stride: Math.max(MIN_STRIDE, hip[1] * STRIDE_PER_HIP_HEIGHT),
    toe,
    columnFoot: is.column && !is.bird,
    nail: tone(colours.limb, 0.5),
    hind: HIND_JOINTS[style](top, bottom),
    fore: FORE_JOINTS[style](top, bottom),
  };
}

/**
 * What one leg needs to know about its foot.
 * @typedef {Object} Foot
 * @property {FeetKind} kind
 * @property {number} width
 * @property {number} toe
 * @property {boolean} column  a wide flat foot with toenails
 * @property {string} hoof  hoof colour
 * @property {string} nail  toenail colour
 */

/**
 * A tapering leg from a hip to a foot that walks: on the ground for STANCE of the cycle, lifted for the rest.
 * @param {Layer} g
 * @param {number} hipX
 * @param {number} hipY
 * @param {boolean} running
 * @param {number} cycle  where this leg is in its own cycle, 0..1
 * @param {number} stride
 * @param {string} colour
 * @param {Joint[]} joints
 * @param {Foot} foot
 * @param {number} [reach]  how far ahead of the hip the foot is planted
 */
function leg(g, hipX, hipY, running, cycle, stride, colour, joints, foot, reach = 0) {
  const length = Math.max(1, hipY);
  let footX = hipX + reach;
  let footY = 0;
  if (running) {
    if (cycle < STANCE) {
      footX += stride * (0.5 - cycle / STANCE);
    } else {
      const swing = (cycle - STANCE) / SWING;
      footX += stride * (-0.5 + swing);
      footY = Math.sin(Math.PI * swing) * length * FOOT_LIFT;
    }
  }
  let dx = footX - hipX;
  let dy = footY - hipY;
  let span = Math.hypot(dx, dy) || 0.01;
  const longest = Math.hypot(length, reach) + OVERREACH;
  if (span > longest) {
    footX = hipX + (dx / span) * longest;
    footY = hipY + (dy / span) * longest;
    dx = footX - hipX;
    dy = footY - hipY;
    span = longest;
  }
  // the joints sit along the line from hip to foot, pushed out sideways: a hock goes back, a knee forward, and
  // both fold further when the leg is drawn up
  const fold = (1 + Math.max(0, 1 - span / length) * 3) * Math.min(1, length / 8) * length;
  const sideX = -dy / span;
  const sideY = dx / span;
  const points = [
    [hipX, hipY, joints[0][2]],
    ...joints
      .slice(1)
      .map(([along, out, width]) => [
        hipX + dx * along + sideX * out * fold,
        hipY + dy * along + sideY * out * fold,
        width,
      ]),
    [footX, footY + 1, foot.width],
  ];
  chain(g, points, colour);
  paintFoot(g, footX, footY, colour, foot);
}

/**
 * The foot at the end of a leg.
 * @param {Layer} g
 * @param {number} footX
 * @param {number} footY
 * @param {string} colour
 * @param {Foot} foot
 */
function paintFoot(g, footX, footY, colour, foot) {
  const width = Math.max(2, Math.round(foot.width));
  const left = footX - width / 2;
  if (foot.kind === 'hoof' && foot.column) {
    px(g, left, footY + 2, width + 1, 2, colour);
    px(g, left + width - 1, footY + 1, 1, 1, foot.nail);
    px(g, left + width - 3, footY + 1, 1, 1, foot.nail);
  } else if (foot.kind === 'hoof') {
    px(g, left, footY + 2, width, 2, foot.hoof);
  } else if (foot.kind === 'web') {
    px(g, left, footY + 1.4, width + 3, 2, colour);
  } else {
    px(g, left, footY + 1.6, width + (foot.toe || 1), 2, colour);
  }
}

/** The round haunch on a hopper's jumping leg: its radius, and how much a full hop gene adds. */
const HAUNCH = { radius: 2.4, perHop: 1.8 };

/**
 * The folded jumping leg of a hopper: a big haunch, the shank back down to the heel, a long foot flat on the
 * ground. It stretches with paint.kick.
 * @param {MountPaint} paint
 * @param {Layer} g
 * @param {string} colour
 * @param {number} offset  how far the far leg is shifted
 */
function jumpingLeg(paint, g, colour, offset) {
  const { genome, legs, kick } = paint;
  const size = 0.75 + genome.hop * 0.5;
  const footLength = 4 + genome.hop * 4;
  const hipX = legs.hipX + offset + 1.5;
  const hipY = Math.max(legs.hipY, 4.5) + 1;
  const kneeX = hipX + 5 * size * (1 - kick) - kick * 2;
  const kneeY = hipY * ((genome.quad ? 1.2 : 0.95) - 0.4 * kick) + (1 - kick);
  const heelX = hipX - 0.5 - kick * 5.5 * size;
  const heelY = 1.6 + kick * 2.2;
  // the haunch: a round thigh that rounds off the rump (on the frame only, so it keeps its rim)
  if (g === paint.g) disc(g, colour, hipX + 0.5, hipY - 0.5, HAUNCH.radius + genome.hop * HAUNCH.perHop);
  chain(
    g,
    [
      [hipX, hipY, 5 + genome.hop * 3],
      [kneeX, kneeY, 3.6 + genome.hop * 1.6],
      [heelX, heelY, 2.3],
    ],
    colour,
  );
  chain(
    g,
    [
      [heelX, heelY, 2.3],
      [heelX + footLength * (1 - kick * 1.5), Math.max(1.1, heelY - 0.5 - kick * 2), 2],
    ],
    colour,
  );
}

/**
 * The small arms a two-legged hopper holds in front of its chest.
 * @param {MountPaint} paint
 * @param {boolean} far
 * @param {string} colour
 * @param {number} offset
 */
function hopperArms(paint, far, colour, offset) {
  const [armX, armY] = torsoPoint(paint, 0.55, -0.35);
  const swing = paint.running ? Math.sin(paint.phase * TAU + (far ? 2 : 0)) : 0;
  const points = [
    [armX + offset * 0.5, armY + 1, 2.4],
    [armX + 2.2 + offset * 0.5, armY - 3 - swing, 1.7],
    [armX + 4.4 + offset * 0.5, armY - 2.6 - swing, 1.5],
  ];
  chain(paint.g, points, colour);
  chain(paint.thin, points, colour);
}

const CRAB_LEGS_PER_SIDE = 4;
/**
 * A crab's leg: how wide it is at the body and at the foot; how far its knee stands out from where it leaves
 * the body and how far above it, each plus a share of the leg's height; how far the foot stands out from the
 * knee; and how far the legs stand apart along the body, in half body lengths.
 */
const CRAB_LEG = {
  thigh: 2.2,
  shin: 1.4,
  kneeOut: 2.2,
  kneeOutPerHeight: 0.22,
  kneeUp: 1.2,
  kneeUpPerHeight: 0.18,
  footOut: 1.6,
  spacing: 0.4,
  farShift: 1.2,
};

/**
 * A crab's legs on one side: four, bent outward, two toward the back and two toward the front, each with its
 * knee held up beside the shell and a pointed foot. They scuttle.
 * @param {MountPaint} paint
 * @param {boolean} far
 */
function crabLegs(paint, far) {
  const { colours, running, phase } = paint;
  const colour = far ? colours.dark : colours.shade;
  const shift = far ? CRAB_LEG.farShift : 0;
  for (let i = 0; i < CRAB_LEGS_PER_SIDE; i++) {
    // -1.5, -0.5, 0.5, 1.5: which way and how far out this leg points
    const spread = i - (CRAB_LEGS_PER_SIDE - 1) / 2;
    const side = Math.sign(spread);
    const out = Math.abs(spread);
    const [bellyX, bellyY] = bellyPoint(paint, spread * CRAB_LEG.spacing);
    const baseX = bellyX + shift;
    const baseY = bellyY + 1;
    const step = running ? Math.sin((phase + i / CRAB_LEGS_PER_SIDE + (far ? 0.5 : 0)) * TAU) : 0;
    const kneeX = baseX + side * (CRAB_LEG.kneeOut + out * 1.6 + baseY * CRAB_LEG.kneeOutPerHeight);
    const kneeY = baseY + CRAB_LEG.kneeUp + baseY * CRAB_LEG.kneeUpPerHeight;
    const footX = kneeX + side * (CRAB_LEG.footOut + out) + step * 1.5;
    const points = [
      [baseX, baseY, CRAB_LEG.thigh],
      [kneeX, kneeY, CRAB_LEG.thigh],
      [footX, 0.6 + Math.max(0, step) * 1.2, CRAB_LEG.shin],
    ];
    chain(paint.g, points, colour);
    chain(paint.thin, points, colour);
  }
}

/**
 * How far the far legs stand in from the near ones, so both pairs show.
 * @param {MountPlan} plan
 */
export function farLegOffset(plan) {
  const { is, legs } = plan;
  if (is.hopper) return HOPPER_FAR_OFFSET;
  if (is.bird) return 3.4 + legs.bottom * 0.5;
  if (is.column) return legs.top * 0.6;
  if (is.low) return LOW_FAR_OFFSET;
  return Math.max(3.6, legs.bottom + 2.2);
}

/**
 * The legs of one side: the far side goes behind the body, the near side in front of it.
 * @param {MountPaint} paint
 * @param {boolean} far
 */
export function paintLegs(paint, far) {
  const { genome, geo, is, colours, legs, running, phase } = paint;
  if (geo.slug) return;
  if (genome.feet === 'crab') {
    crabLegs(paint, far);
    return;
  }
  const colour = far ? colours.limbFar : colours.limb;
  const lag = far ? FAR_SIDE_LAG : 0;
  const offset = far ? farLegOffset(paint) : 0;
  /** @type {Foot} */
  const foot = {
    kind: genome.feet,
    width: legs.bottom,
    toe: legs.toe,
    column: legs.columnFoot,
    hoof: tone(colours.limb, far ? -0.75 : -0.62),
    nail: legs.nail,
  };
  const layers = [paint.g, paint.thin];

  if (is.hopper) {
    for (const g of layers) jumpingLeg(paint, g, colour, offset);
  } else {
    const cycle = fraction(phase + lag);
    for (const g of layers) {
      leg(g, legs.hipX + offset, legs.hipY, running, cycle, legs.stride, colour, legs.hind, foot);
    }
  }

  if (genome.quad) {
    const shoulderX = legs.shoulderX - offset + (is.hopper ? HOPPER_FORE_SHIFT : 0);
    const cycle = fraction(phase + lag + FORELEG_LAG);
    const joints = is.hopper ? HOPPER_FORE_JOINTS : legs.fore;
    const foreFoot = is.hopper ? { ...foot, width: HOPPER_FORE_FOOT_WIDTH } : foot;
    const reach = is.hopper ? HOPPER_FORE_REACH : 0;
    for (const g of layers) {
      leg(g, shoulderX, legs.shoulderY, running, cycle, legs.stride, colour, joints, foreFoot, reach);
    }
  } else if (is.hopper) {
    hopperArms(paint, far, colour, offset);
  }
}
