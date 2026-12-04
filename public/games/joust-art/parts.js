// @ts-check
// The live parts of a mount: what the live layer (joust.live.js) needs to know to draw trunk, tail, ears,
// horns, antlers, wings, claw arm, antenna and booster flame every frame. Every part comes from the same shape
// function the painter uses for the baked picture, so a live part sits exactly where the painted one would.
//
// A part is anchored somewhere on the animal. The anchor moves a little from frame to frame of the run (the
// head nods, the body bobs), so each spec lists its anchor for every frame of the sprite sheet; the shape of
// the part around its anchor is the same in all of them. Everything here is in mount canvas pixels, y down.
import { tone } from '../../lib/creature.js';
import { BONE, BONE_DARK, LAMP, STEEL, STEEL_DARK, canvasX, canvasY, outlinePoints } from './canvas.js';
import { antennaShape, armShape, jetShape } from './bionic.js';
import {
  CAT_TAIL,
  EAR_LINING_WIDTH,
  ELEPHANT_EAR,
  ELEPHANT_EAR_LINING,
  FAR_EAR_OFFSET,
  FAR_HORN_OFFSET,
  NEAR_HORN_OFFSET,
  PUFF,
  TUFT_RADIUS,
  WING_FEATHERS,
  antlerShape,
  batWingShape,
  earLining,
  earOutline,
  earShape,
  elephantEarShape,
  foldedWingShape,
  hasLiveEars,
  hornShape,
  longTailShape,
  tailRoot,
  thickTailShape,
  trunkShape,
} from './extras.js';

/** @typedef {import('../../shared/joust-types.js').MountPlan} MountPlan */
/** @typedef {import('../../shared/joust-types.js').Pixel} Pixel */
/** @typedef {import('../../shared/joust-types.js').PartSpec} PartSpec */
/** @typedef {import('../../shared/joust-types.js').FlexShape} FlexShape */

/** A curve is handed to the live layer as this many straight pieces. */
const CURVE_PIECES = 6;
/** Where the far bat wing stands from the near one, and how much darker than the coat it is. */
const FAR_BAT_WING = { dx: 4, dy: 1, darker: -0.6 };
/** How much darker than the coat the bones of a bat's wing are. */
const BAT_RIB_DARKER = -0.62;
/** The sides of the polygon that stands in for a round puff. */
const PUFF_SIDES = 8;

/**
 * A point in mount coordinates (x forward, y up from the ground) as a canvas pixel.
 * @param {number[]} point
 * @returns {Pixel}
 */
const pixel = ([x, y]) => [canvasX(x), canvasY(y)];

/**
 * Points in mount coordinates as offsets from an anchor, in canvas pixels (y down).
 * @param {number[]} anchor
 * @param {number[][]} points
 * @returns {Pixel[]}
 */
const around = (anchor, points) => points.map(([x, y]) => [x - anchor[0], anchor[1] - y]);

/**
 * The anchor of a part in every frame: `where` finds it in one frame's plan.
 * @param {MountPlan[]} plans
 * @param {(plan: MountPlan) => number[]} where
 */
const anchorsOf = (plans, where) => plans.map((plan) => pixel(where(plan)));

/**
 * A curve through three points (the middle one steers it) as a row of points.
 * @param {number[][]} curve
 */
function alongCurve([from, control, to]) {
  const points = [];
  for (let i = 0; i <= CURVE_PIECES; i++) {
    const t = i / CURVE_PIECES;
    const a = (1 - t) * (1 - t);
    const b = 2 * (1 - t) * t;
    const c = t * t;
    points.push([a * from[0] + b * control[0] + c * to[0], a * from[1] + b * control[1] + c * to[1]]);
  }
  return points;
}

/** @param {number[]} a @param {number[]} b */
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// ---------------------------------------------------------------- parts that hang

/** @param {MountPlan[]} plans @returns {PartSpec[]} */
function trunkPart(plans) {
  const trunk = trunkShape(plans[0]);
  if (!trunk) return [];
  return [
    {
      model: 'chain',
      kind: 'trunk',
      behind: false,
      rim: true,
      anchors: anchorsOf(plans, (plan) => {
        const { baseX, baseY } = /** @type {NonNullable<ReturnType<typeof trunkShape>>} */ (trunkShape(plan));
        return [baseX, baseY];
      }),
      len: trunk.length,
      w0: trunk.width + 1.5,
      w1: trunk.width * 0.6,
      colour: plans[0].colours.head,
    },
  ];
}

/** The root of the tail in a frame of an animal that has one. @param {MountPlan} plan */
const rootOf = (plan) => /** @type {{ x: number, y: number }} */ (tailRoot(plan));

/** A long tail with a tuft: it leaves the rump on a stiff stub and hangs from there. @param {MountPlan[]} plans @returns {PartSpec} */
function longTailPart(plans) {
  const { colours } = plans[0];
  const { start, hang, endY } = longTailShape(plans[0], rootOf(plans[0]));
  return {
    model: 'chain',
    kind: 'tail',
    behind: true,
    rim: false,
    anchors: anchorsOf(plans, (plan) => longTailShape(plan, rootOf(plan)).hang),
    stub: around(hang, [start])[0],
    len: hang[1] - endY,
    w0: 2,
    w1: 2,
    colour: colours.shade,
    tuft: colours.dark,
    tuftSize: TUFT_RADIUS * 2,
  };
}

/** A cat's tail: long, held in a curve, dark at the tip. @param {MountPlan[]} plans @returns {PartSpec} */
function catTailPart(plans) {
  const { colours } = plans[0];
  return {
    model: 'chain',
    kind: 'catTail',
    behind: true,
    rim: false,
    anchors: anchorsOf(plans, (plan) => {
      const { x, y } = rootOf(plan);
      return [x - 1, y];
    }),
    stub: [3, -1],
    len: CAT_TAIL.length - 3,
    w0: CAT_TAIL.radius * 2,
    w1: CAT_TAIL.radius * 2,
    colour: colours.shade,
    tuft: colours.dark,
    tuftSize: 2,
  };
}

/** A thick tail: the body tapering away, lying on the ground. @param {MountPlan[]} plans @returns {PartSpec} */
function thickTailPart(plans) {
  const tail = thickTailShape(plans[0]);
  return {
    model: 'chain',
    kind: 'thickTail',
    behind: true,
    rim: false,
    anchors: anchorsOf(plans, (plan) => {
      const { baseX, baseY } = thickTailShape(plan);
      return [baseX, baseY];
    }),
    len: distance([tail.baseX, tail.baseY], [tail.endX, 0]),
    w0: tail.radius * 2,
    w1: tail.endRadius * 2,
    colour: plans[0].colours.coat,
  };
}

/** A rabbit's puff: a pale ball that wags about a point inside the rump. @param {MountPlan[]} plans @returns {PartSpec} */
function puffTailPart(plans) {
  const { x, y } = rootOf(plans[0]);
  const anchor = [x + 1.5, y + 1];
  const centre = [x - 0.8, y + 1.5];
  const ball = Array.from({ length: PUFF_SIDES }, (_, i) => {
    const angle = (i / PUFF_SIDES) * 2 * Math.PI;
    return [centre[0] + Math.cos(angle) * PUFF.radius, centre[1] + Math.sin(angle) * PUFF.radius];
  });
  return {
    model: 'flex',
    kind: 'puff',
    behind: true,
    rim: true,
    anchors: anchorsOf(plans, (plan) => {
      const root = rootOf(plan);
      return [root.x + 1.5, root.y + 1];
    }),
    len: distance(anchor, centre) + PUFF.radius,
    shapes: [{ points: around(anchor, ball), colour: tone(plans[0].colours.coat, PUFF.lighter) }],
  };
}

/** The tail, if it is one of the live kinds. @param {MountPlan[]} plans @returns {PartSpec[]} */
function tailPart(plans) {
  const { genome, is } = plans[0];
  if (!tailRoot(plans[0])) return [];
  if (genome.tail === 'long') return [is.cat ? catTailPart(plans) : longTailPart(plans)];
  if (genome.tail === 'thick') return [thickTailPart(plans)];
  if (genome.tail === 'puff') return [puffTailPart(plans)];
  return [];
}

/** The claw arm: two steel bones from the shoulder plate. @param {MountPlan[]} plans @returns {PartSpec[]} */
function armPart(plans) {
  const arm = armShape(plans[0]);
  if (!arm) return [];
  return [
    {
      model: 'chain',
      kind: 'arm',
      behind: false,
      rim: false,
      anchors: anchorsOf(plans, (plan) => {
        const { x, y } = /** @type {NonNullable<ReturnType<typeof armShape>>} */ (armShape(plan));
        return [x, y];
      }),
      len: arm.bone * 2,
      w0: 2,
      w1: 2,
      claw: arm.claw,
      colour: STEEL,
    },
  ];
}

// ---------------------------------------------------------------- parts that spring

/**
 * Both ears of an animal with long pointed ears: the far one dark and behind the head.
 * @param {MountPlan[]} plans
 * @returns {PartSpec[]}
 */
function earParts(plans) {
  const { genome, colours } = plans[0];
  if (!hasLiveEars(plans[0])) return [];
  /** @type {[number, string, string | null][]} */
  const sides = [
    [FAR_EAR_OFFSET, colours.dark, null],
    [0, colours.head, genome.c2],
  ];
  return sides.map(([offset, colour, liningColour]) => {
    /** @param {MountPlan} plan */
    const shapeIn = (plan) =>
      /** @type {NonNullable<ReturnType<typeof earShape>>} */ (earShape(plan, offset));
    const ear = shapeIn(plans[0]);
    const anchor = [ear.baseX, ear.baseY];
    const lining = liningColour ? earLining(ear) : null;
    /** @type {FlexShape[]} */
    const shapes = [{ points: around(anchor, earOutline(ear)), colour }];
    if (lining && liningColour) {
      shapes.push({ points: around(anchor, lining), colour: liningColour, width: EAR_LINING_WIDTH });
    }
    return {
      model: 'flex',
      kind: 'ear',
      behind: offset !== 0,
      rim: true,
      anchors: anchorsOf(plans, (plan) => [shapeIn(plan).baseX, shapeIn(plan).baseY]),
      len: ear.length,
      shapes,
    };
  });
}

/** An elephant's flap ear with its lining. @param {MountPlan[]} plans @returns {PartSpec[]} */
function elephantEarPart(plans) {
  const { genome, colours } = plans[0];
  const ear = elephantEarShape(plans[0]);
  if (!ear) return [];
  /** The outline at a size, shifted forward. @param {number} size @param {number} forward */
  const outline = (size, forward) => outlinePoints(ELEPHANT_EAR, (x, y) => [x * size + forward, -y * size]);
  const lining = ELEPHANT_EAR_LINING;
  return [
    {
      model: 'flex',
      kind: 'flapEar',
      behind: false,
      rim: true,
      anchors: anchorsOf(plans, (plan) => {
        const { x, y } = /** @type {NonNullable<ReturnType<typeof elephantEarShape>>} */ (
          elephantEarShape(plan)
        );
        return [x, y];
      }),
      len: ear.size * 2.5,
      shapes: [
        { points: /** @type {Pixel[]} */ (outline(ear.size, 0)), colour: colours.shade },
        {
          points: /** @type {Pixel[]} */ (outline(ear.size * lining.size, lining.forward)),
          colour: genome.c2,
        },
      ],
    },
  ];
}

/** The far and the near horn or antler: [offset, colour, behind the head]. */
const HORN_SIDES = /** @type {[number, string, boolean][]} */ ([
  [FAR_HORN_OFFSET, BONE_DARK, true],
  [NEAR_HORN_OFFSET, BONE, false],
]);

/** Both horns. @param {MountPlan[]} plans @returns {PartSpec[]} */
function hornParts(plans) {
  if (!hornShape(plans[0], 0)) return [];
  return HORN_SIDES.map(([offset, colour, behind]) => {
    /** @param {MountPlan} plan */
    const shapeIn = (plan) =>
      /** @type {NonNullable<ReturnType<typeof hornShape>>} */ (hornShape(plan, offset));
    const horn = shapeIn(plans[0]);
    return {
      model: 'flex',
      kind: 'horn',
      behind,
      rim: false,
      anchors: anchorsOf(plans, (plan) => shapeIn(plan).curve[0]),
      len: horn.length,
      shapes: [{ points: around(horn.curve[0], alongCurve(horn.curve)), colour, width: horn.width }],
    };
  });
}

/** Both antlers: a beam and its tines. @param {MountPlan[]} plans @returns {PartSpec[]} */
function antlerParts(plans) {
  if (!antlerShape(plans[0], 0)) return [];
  return HORN_SIDES.map(([offset, colour, behind]) => {
    /** @param {MountPlan} plan */
    const shapeIn = (plan) =>
      /** @type {NonNullable<ReturnType<typeof antlerShape>>} */ (antlerShape(plan, offset));
    const antler = shapeIn(plans[0]);
    const foot = antler.beam[0];
    const lines = [alongCurve(antler.beam), ...antler.tines];
    return {
      model: 'flex',
      kind: 'antler',
      behind,
      rim: false,
      anchors: anchorsOf(plans, (plan) => shapeIn(plan).beam[0]),
      len: antler.length,
      shapes: lines.map((points) => ({ points: around(foot, points), colour, width: antler.width })),
    };
  });
}

/** A feathered wing, hinged at the shoulder. @param {MountPlan[]} plans @returns {PartSpec[]} */
function wingPart(plans) {
  const { colours } = plans[0];
  /** @param {MountPlan} plan */
  const shoulderOf = (plan) => {
    const wing = /** @type {number[][]} */ (foldedWingShape(plan));
    return [(wing[0][0] + wing[3][0]) / 2, (wing[0][1] + wing[3][1]) / 2];
  };
  const wing = foldedWingShape(plans[0]);
  if (!wing) return [];
  const shoulder = shoulderOf(plans[0]);
  return [
    {
      model: 'flex',
      kind: 'wing',
      behind: false,
      rim: true,
      anchors: anchorsOf(plans, shoulderOf),
      len: distance(shoulder, wing[1]),
      shapes: WING_FEATHERS.map(([dy, darker]) => ({
        points: around(
          shoulder,
          wing.map(([x, y]) => [x, y + dy]),
        ),
        colour: tone(colours.coat, darker),
      })),
    },
  ];
}

/** A bat's wings: the far one a dark shape behind the body, the near one with its bones. @param {MountPlan[]} plans @returns {PartSpec[]} */
function batWingParts(plans) {
  const { colours } = plans[0];
  if (!batWingShape(plans[0], 0, 0, 0)) return [];
  /** @param {MountPlan} plan @param {number} dx @param {number} dy */
  const shapeIn = (plan, dx, dy) =>
    /** @type {NonNullable<ReturnType<typeof batWingShape>>} */ (batWingShape(plan, dx, dy, 0));
  const { dx, dy, darker } = FAR_BAT_WING;
  const far = shapeIn(plans[0], dx, dy);
  const near = shapeIn(plans[0], 0, 0);
  const rib = tone(colours.coat, BAT_RIB_DARKER);
  const [shoulderX, shoulderY] = near.shoulder;
  /** @type {FlexShape[]} */
  const bones = near.fingers.map((finger) => ({
    points: around(near.shoulder, [near.wrist, finger]),
    colour: rib,
    width: 1,
  }));
  bones.push({
    points: around(near.shoulder, [[shoulderX + 1, shoulderY], near.wrist]),
    colour: rib,
    width: 1.5,
  });
  return [
    {
      model: 'flex',
      kind: 'batWing',
      behind: true,
      rim: true,
      anchors: anchorsOf(plans, (plan) => shapeIn(plan, dx, dy).shoulder),
      len: far.length,
      shapes: [{ points: around(far.shoulder, far.outline), colour: tone(colours.coat, darker) }],
    },
    {
      model: 'flex',
      kind: 'batWing',
      behind: false,
      rim: true,
      anchors: anchorsOf(plans, (plan) => shapeIn(plan, 0, 0).shoulder),
      len: near.length,
      shapes: [{ points: around(near.shoulder, near.outline), colour: colours.dark }, ...bones],
    },
  ];
}

/** The antenna: a springy wire with a red bead. @param {MountPlan[]} plans @returns {PartSpec[]} */
function antennaPart(plans) {
  const antenna = antennaShape(plans[0]);
  if (!antenna) return [];
  const { foot, tip } = antenna;
  const [wireFoot, wireTip] = around(foot, [foot, tip]);
  return [
    {
      model: 'flex',
      kind: 'antenna',
      behind: false,
      rim: false,
      anchors: anchorsOf(
        plans,
        (plan) => /** @type {NonNullable<ReturnType<typeof antennaShape>>} */ (antennaShape(plan)).foot,
      ),
      len: distance(foot, tip),
      shapes: [
        { points: [wireFoot, wireTip], colour: STEEL_DARK, width: 1 },
        { points: [wireTip], colour: LAMP, width: 2 },
      ],
    },
  ];
}

// ---------------------------------------------------------------- the flame

/** The flame of the booster. @param {MountPlan[]} plans @returns {PartSpec[]} */
function flamePart(plans) {
  const jet = jetShape(plans[0]);
  if (!jet) return [];
  return [
    {
      model: 'flame',
      kind: 'flame',
      behind: true,
      rim: false,
      anchors: anchorsOf(plans, (plan) => {
        const { backX, midY } = /** @type {NonNullable<ReturnType<typeof jetShape>>} */ (jetShape(plan));
        return [backX - 2, midY];
      }),
      size: jet.flame,
    },
  ];
}

/**
 * The live parts of a mount, back to front, from the plans of all the frames of its sprite sheet.
 * @param {MountPlan[]} plans
 * @returns {PartSpec[]}
 */
export function liveParts(plans) {
  const builders = [
    tailPart,
    flamePart,
    batWingParts,
    earParts,
    hornParts,
    antlerParts,
    wingPart,
    elephantEarPart,
    trunkPart,
    antennaPart,
    armPart,
  ];
  const parts = builders.flatMap((build) => build(plans));
  // the parts behind the body first; within each group they stay in the order above
  return [...parts.filter((part) => part.behind), ...parts.filter((part) => !part.behind)];
}
