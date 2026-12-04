// @ts-check
// Machine parts on a flesh animal: a booster on the rump, wheels or pogo springs for legs, a claw arm on the
// shoulder, and on a very bionic animal an antenna and a lamp for an eye. All of it is drawn in steel with a
// bolt or a panel line, so it reads as something fitted on, not grown.
//
// Like extras.js: a "shape" function says where a part is, a paint function draws it. The arm, the antenna and
// the flame of the booster are alive on the track (see parts.js); painted `live`, a frame leaves them out.
import { bionic } from '../../shared/joust-model.js';
import {
  TAU,
  STEEL,
  STEEL_DARK,
  BOLT,
  TYRE,
  LAMP,
  FLAME,
  FLAME_CORE,
  canvasX,
  canvasY,
  disc,
  line,
  poly,
  px,
} from './canvas.js';
import { eyePoint } from './heads.js';
import { farLegOffset } from './legs.js';
import { backPoint, bellyPoint, torsoPoint } from './posture.js';

/** @typedef {import('../../shared/joust-types.js').MountPaint} MountPaint */
/** @typedef {import('../../shared/joust-types.js').MountPlan} MountPlan */
/** @typedef {import('../../shared/joust-types.js').Layer} Layer */

// Whether a part is fitted at all, and how big, comes from plan.shown (see places.js).

/** How bionic an animal has to be (see bionic() in the model) for a lamp eye. */
const LAMP_LEVEL = 0.75;

/** Draw the same thing on the frame and on the thin layer. @param {MountPaint} paint @param {(g: Layer) => void} draw */
function onBoth(paint, draw) {
  draw(paint.g);
  draw(paint.thin);
}

// ---------------------------------------------------------------- wheels and pogo legs

/**
 * Where the legs of one side stand: [x, height of the hip] for the hind leg and, on four legs, the foreleg.
 * @param {MountPlan} plan
 * @param {boolean} far
 */
function legStands(plan, far) {
  const { genome, legs } = plan;
  const offset = far ? farLegOffset(plan) : 0;
  const stands = [[legs.hipX + offset, legs.hipY]];
  if (genome.quad) stands.push([legs.shoulderX - offset, legs.shoulderY]);
  return stands;
}

/** The smallest and the largest wheel, and how much of the height of the hip a wheel takes. */
const WHEEL_RADIUS = { min: 3, max: 5.5, perHipHeight: 0.3 };
/** The steel rim starts this far inside the tyre. */
const TYRE_WIDTH = 1.4;
/** A wheel has two spokes across; from one frame of the run to the next they turn a quarter of a quarter turn. */
const SPOKE_TURN = TAU / 4;
const SPOKE_START = 0.4;

/**
 * One wheel on a steel fork under a hip.
 * @param {MountPaint} paint
 * @param {number} x
 * @param {number} hipY
 * @param {boolean} far
 */
function paintWheel(paint, x, hipY, far) {
  const { g, running, phase } = paint;
  const radius = Math.max(WHEEL_RADIUS.min, Math.min(WHEEL_RADIUS.max, 2 + hipY * WHEEL_RADIUS.perHipHeight));
  const steel = far ? STEEL_DARK : STEEL;
  const fork = [
    [x, hipY],
    [x, radius],
  ];
  onBoth(paint, (layer) => line(layer, steel, 1.6, fork));
  disc(g, far ? BOLT : TYRE, x, radius, radius);
  const inner = radius - TYRE_WIDTH;
  disc(g, steel, x, radius, inner);
  // rolling forward, the spokes turn clockwise
  const turned = SPOKE_START - (running ? phase : 0) * SPOKE_TURN;
  for (const angle of [turned, turned + TAU / 4]) {
    const dx = Math.cos(angle) * inner;
    const dy = Math.sin(angle) * inner;
    line(g, far ? BOLT : STEEL_DARK, 1, [
      [x - dx, radius - dy],
      [x + dx, radius + dy],
    ]);
  }
  px(g, x - 1, radius + 1, 2, 2, BOLT);
}

/**
 * Wheels in place of the legs of one side.
 * @param {MountPaint} paint
 * @param {boolean} far
 */
export function paintWheels(paint, far) {
  for (const [x, hipY] of legStands(paint, far)) paintWheel(paint, x, hipY, far);
}

/**
 * A coil spring at this size is a stack of steel rings: wide rings and the narrower gaps between them, each
 * this many pixels high (two, so that the finishing pass does not fill the gaps in), on a foot plate.
 */
const COIL = { ring: 2, halfWidth: 2.5, gapHalfWidth: 1.5, plateHalfWidth: 3.5, lift: 0.3, maxLift: 3 };

/**
 * One pogo leg: a cap under the body, a coil spring and a foot plate. At a run the coil draws its foot up.
 * @param {MountPaint} paint
 * @param {number} x
 * @param {number} top  where it leaves the body
 * @param {number} lift  how far the foot is off the ground
 * @param {boolean} far
 */
function paintPogoLeg(paint, x, top, lift, far) {
  const left = Math.round(x);
  const plateTop = Math.round(lift) + 2;
  const steel = far ? STEEL_DARK : STEEL;
  const gap = far ? TYRE : BOLT;
  // rings from the plate up to the body, a wide one first
  for (let y = plateTop + COIL.ring, ring = 0; y - COIL.ring < top; y += COIL.ring, ring++) {
    const half = ring % 2 ? COIL.gapHalfWidth : COIL.halfWidth;
    onBoth(paint, (layer) => px(layer, left - half + 0.5, y, half * 2, COIL.ring, ring % 2 ? gap : steel));
  }
  px(paint.g, left - COIL.plateHalfWidth + 0.5, plateTop, COIL.plateHalfWidth * 2, 2, far ? TYRE : BOLT);
}

/**
 * Pogo springs in place of the legs of one side: each stands where a leg would, from the underside of the
 * body down, so that it shows whole also under an animal that sits up. The hind and the fore springs take
 * turns.
 * @param {MountPaint} paint
 * @param {boolean} far
 */
export function paintPogoLegs(paint, far) {
  legStands(paint, far).forEach(([x], i) => {
    const along = Math.max(-0.85, Math.min(0.85, x / paint.halfLength));
    const top = bellyPoint(paint, along)[1] + 1;
    const bounce = paint.running ? Math.max(0, Math.sin(paint.phase * TAU + i * Math.PI)) : 0;
    paintPogoLeg(paint, x, top, bounce * Math.min(COIL.maxLift, top * COIL.lift), far);
  });
}

// ---------------------------------------------------------------- the booster

/**
 * The booster stands off the rump on two struts: this much daylight under it, its nose at least this far
 * behind the knight's space (where the cape hangs), and no further forward along the back than JET.along.
 */
const JET = { standOff: 2.5, behindKnight: 3, along: -0.45 };
/** How far a full tortoise shell stands above the line of the back at the rump, in body radii. */
const SHELL_OVER_RUMP = 0.3;

/**
 * A booster on struts over the rump, behind the knight: the middle of its back end (where the flame comes
 * out), its length and half its height, where its struts stand on the back, or null for an animal without
 * one. It rides on top of a shell.
 * @param {MountPlan} plan
 */
export function jetShape(plan) {
  const { geo, halfLength, shown, space } = plan;
  const jet = shown.jet;
  if (!jet) return null;
  const radius = 1.8 + jet * 1.2;
  const length = 6 + jet * 4;
  const frontX = Math.min(backPoint(plan, JET.along)[0], space.back - JET.behindKnight);
  const backX = frontX - length;
  /** The line of the back under a point of the booster, or the end of the rump. @param {number} x */
  const backUnder = (x) => backPoint(plan, Math.max(-0.92, x / halfLength));
  const feet = [backUnder(frontX - length * 0.3), backUnder(backX + length * 0.3)];
  const top = Math.max(feet[0][1], feet[1][1]) + shown.shell * geo.rb * SHELL_OVER_RUMP;
  return {
    length,
    radius,
    backX,
    midY: top + JET.standOff + radius,
    feet,
    flame: 6 + jet * 5,
  };
}

/**
 * The booster: a steel tube with a round nose, a dark nozzle, a strap and a bolt, on its struts.
 * @param {MountPaint} paint
 */
export function paintJet(paint) {
  const { g } = paint;
  const jet = jetShape(paint);
  if (!jet) return;
  const { length, radius, backX, midY, feet } = jet;
  const frontX = backX + length;
  // the struts: from the back up to the tube
  for (const [x, y] of feet) {
    onBoth(paint, (layer) =>
      line(layer, STEEL_DARK, 1.2, [
        [x, y - 1],
        [Math.max(x, backX + 1.5), midY - radius],
      ]),
    );
  }
  poly(g, STEEL, [
    [backX, midY + radius],
    [frontX - radius, midY + radius],
    [frontX, midY],
    [frontX - radius, midY - radius],
    [backX, midY - radius],
  ]);
  // the nozzle flares out at the back
  poly(g, BOLT, [
    [backX + 1, midY + radius * 0.7],
    [backX - 2, midY + radius + 0.6],
    [backX - 2, midY - radius - 0.6],
    [backX + 1, midY - radius * 0.7],
  ]);
  const strapX = backX + length * 0.55;
  line(g, STEEL_DARK, 1.2, [
    [strapX, midY + radius],
    [strapX, midY - radius - 1.5],
  ]);
  px(g, strapX + 2, midY + 0.5, 1, 1, BOLT);
}

/**
 * The flame of the booster in the baked picture: none standing, a short one at a run.
 * @param {MountPaint} paint
 */
export function paintJetFlame(paint) {
  const { g } = paint;
  const jet = jetShape(paint);
  if (!jet || paint.live || !paint.running) return;
  const x = jet.backX - 2;
  const reach = jet.flame * (0.75 + 0.25 * paint.sway);
  /** @param {string} colour @param {number} size */
  const tongue = (colour, size) => {
    poly(g, colour, [
      [x, jet.midY + jet.radius * size],
      [x - reach * size, jet.midY],
      [x, jet.midY - jet.radius * size],
    ]);
  };
  tongue(FLAME, 1);
  tongue(FLAME_CORE, 0.5);
}

// ---------------------------------------------------------------- the claw arm

/**
 * Where the arm is bolted on, in body units (see torsoPoint): low on the chest, in front of the saddle cloth
 * and the knight's leg and under the chin.
 */
const ARM_MOUNT = [0.78, -0.4];

/**
 * A claw arm: the shoulder it is bolted to, the length of each of its two bones and of its claw, or null for
 * an animal without one.
 * @param {MountPlan} plan
 */
export function armShape(plan) {
  const arm = plan.shown.arm;
  if (!arm) return null;
  const [x, y] = torsoPoint(plan, ARM_MOUNT[0], ARM_MOUNT[1]);
  return { x, y, bone: 4.5 + arm * 3, claw: 2.5 + arm };
}

/**
 * The plate the arm is bolted to. It is part of the baked picture also when the arm itself is alive.
 * @param {MountPaint} paint
 */
function paintArmMount(paint) {
  const arm = armShape(paint);
  if (!arm) return;
  disc(paint.g, STEEL_DARK, arm.x, arm.y, 2.2);
  px(paint.g, arm.x - 1, arm.y + 1, 2, 2, BOLT);
}

/**
 * How the arm is held at rest, in bone lengths from the shoulder (x forward, y up): out in front of the chest,
 * the elbow hanging low and the hand up again, so that there is daylight between the arm and the animal.
 */
const ARM_REST = { elbow: [0.62, -0.78], hand: [1, 0.15] };

/**
 * The claw arm at rest: held out from its mount on the chest, elbow down, claw shut and pointing forward.
 * @param {MountPaint} paint
 */
export function paintArm(paint) {
  const arm = armShape(paint);
  if (!arm) return;
  if (!paint.live) {
    const elbow = [arm.x + arm.bone * ARM_REST.elbow[0], arm.y + arm.bone * ARM_REST.elbow[1]];
    const hand = [arm.x + arm.bone * ARM_REST.hand[0], arm.y + arm.bone * ARM_REST.hand[1]];
    onBoth(paint, (g) => {
      line(g, STEEL, 2, [[arm.x, arm.y], elbow, hand]);
      line(g, STEEL_DARK, 1.2, [hand, [hand[0] + arm.claw * 0.85, hand[1] + arm.claw * 0.5]]);
      line(g, STEEL_DARK, 1.2, [hand, [hand[0] + arm.claw, hand[1] + arm.claw * 0.1]]);
    });
    px(paint.g, elbow[0] - 0.5, elbow[1] + 0.5, 1, 1, BOLT);
  }
  paintArmMount(paint);
}

// ---------------------------------------------------------------- antenna and lamp eye

/**
 * An antenna on top of the head: its foot and its tip, or null for an animal that is not bionic enough or
 * has something else on its head.
 * @param {MountPlan} plan
 */
export function antennaShape(plan) {
  const { genome, head } = plan;
  if (!plan.shown.antenna) return null;
  const foot = [head.x, head.y + head.size * 0.85];
  // it leans forward, away from the knight
  return { foot, tip: [foot[0] + 1.5, foot[1] + 4.5 + bionic(genome) * 2] };
}

/**
 * The antenna in the baked picture: a wire with a red bead.
 * @param {MountPaint} paint
 */
export function paintAntenna(paint) {
  const antenna = antennaShape(paint);
  if (!antenna || paint.live) return;
  const { foot, tip } = antenna;
  onBoth(paint, (g) => line(g, STEEL_DARK, 1, [foot, tip]));
  px(paint.g, tip[0] - 1, tip[1] + 1, 2, 2, LAMP);
}

/**
 * A lamp where the eye was, on a very bionic animal: a steel socket with a red light.
 * @param {MountPaint} paint
 */
export function paintLampEye(paint) {
  const { g, genome, head } = paint;
  const at = eyePoint(paint);
  if (!at || !(bionic(genome) > LAMP_LEVEL)) return;
  const x = Math.round(canvasX(at[0]));
  const y = Math.round(canvasY(at[1]));
  const size = head.big ? 2 : 1;
  g.fillStyle = STEEL_DARK;
  g.fillRect(x - 1, y - 1, size + 2, size + 2);
  g.fillStyle = LAMP;
  g.fillRect(x, y, size, size);
  if (head.big) {
    g.fillStyle = FLAME_CORE;
    g.fillRect(x, y, 1, 1);
  }
}
