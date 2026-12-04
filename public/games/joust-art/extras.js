// @ts-check
// Everything an animal can have besides body, legs and head: ears, horns, antlers, a beard, trunk, tusk and
// nose horn, tails, wings, a shell, quills and a crab's pincer. Each paint function paints one of them, or
// nothing when the animal does not show it (see places.js).
//
// Trunks, tails, long ears, horns, antlers and wings are alive on the track (see parts.js and joust.live.js).
// For those a "shape" function says where the part is and how big, from the same plan the painter uses; the
// paint function draws the part at rest from that shape, and leaves it out when the frame is painted `live`.
import { tone } from '../../lib/creature.js';
import { P } from '../../shared/palette.js';
import {
  MW,
  MH,
  TAU,
  FULL_CIRCLE,
  BONE,
  canvasX,
  canvasY,
  chain,
  disc,
  layer,
  line,
  poly,
  shape,
  sweep,
} from './canvas.js';
import { spiralShell } from '../../shared/joust-model.js';
import { leanClearOf } from './places.js';
import { backPoint, torsoPoint } from './posture.js';

/** @typedef {import('../../shared/joust-types.js').MountPaint} MountPaint */
/** @typedef {import('../../shared/joust-types.js').MountPlan} MountPlan */
/** @typedef {import('../../shared/joust-types.js').TailKind} TailKind */

// Whether a part is drawn at all, and how big, is not decided here: every size comes from plan.shown (see
// places.js), which is 0 for a part that is not drawn.

/** A goat's beard comes with this much horn on a muzzle. */
const BEARD_HORNS = 0.45;
/** With more wing than this, and no beak, the wing is a bat's. */
export const BAT_WING = 0.8;
/** With more neck than this the animal has a real neck, and quills stop short of it. */
export const MIN_NECK = 0.08;
/** The far ear and horn stand this far from the near ones (ears forward, horns back). */
export const FAR_EAR_OFFSET = 1.8;
export const FAR_HORN_OFFSET = -1.6;
export const NEAR_HORN_OFFSET = 0.8;
/** Pointed ears longer than this (art pixels) flop and bounce on the track; shorter ones are part of the head. */
const LIVE_EAR_LENGTH = 4.5;

/** Draw the same thing on the frame and on the thin layer. @param {MountPaint} paint @param {(g: CanvasRenderingContext2D) => void} draw */
function onBoth(paint, draw) {
  draw(paint.g);
  draw(paint.thin);
}

// ---------------------------------------------------------------- on the head

/** How far the tip of an ear leans, in ear lengths (forward is positive): the near one back, the more the longer
 * the ears are, and the far one forward, so that two long ears stand apart in a V. */
const EAR_LEAN = { near: -0.12, nearPerEars: -0.18, far: -0.12, farPerEars: 0.3 };

/**
 * Where an ear grows, how long it is and how it is held, or null for an animal without ears to speak of (an
 * elephant has its own, see elephantEarShape). `offset` shifts the far ear so it shows behind the near one.
 * A dog (a pointed head on a cat's build) has ears that hang; the far one is hidden behind its head.
 * @param {MountPlan} plan
 * @param {number} offset
 */
export function earShape(plan, offset) {
  const { genome, head, is } = plan;
  const ears = plan.shown.ears;
  if (!ears || is.elephant) return null;
  const floppy = is.cat && genome.head === 'point';
  if (floppy && offset) return null;
  const length = 2 + ears * (genome.head === 'point' ? 6.5 : 4.5);
  const baseX = head.x - head.size * 0.45 + offset * (1 + ears);
  const lean = offset
    ? EAR_LEAN.far + ears * EAR_LEAN.farPerEars
    : EAR_LEAN.near + ears * EAR_LEAN.nearPerEars;
  return {
    length,
    baseX,
    baseY: head.y + head.size * 0.55,
    // an ear leans back no further than the knight's space lets it
    lean: lean < 0 ? -leanClearOf(baseX, -lean * length, plan.space) / length : lean,
    round: genome.head === 'round',
    floppy,
  };
}

/** @typedef {{ baseX: number, baseY: number, length: number, lean: number, floppy?: boolean }} Ear */

/**
 * The outline of a pointed ear, or of one that hangs.
 * @param {Ear} ear
 */
export const earOutline = ({ baseX, baseY, length, lean, floppy }) =>
  floppy
    ? [
        [baseX - 1.6, baseY + 0.4],
        [baseX + 1.2, baseY + 0.8],
        [baseX + 0.8, baseY - length * 0.75],
        [baseX - 0.6, baseY - length],
        [baseX - 2.2, baseY - length * 0.6],
      ]
    : [
        [baseX - 1.4, baseY],
        [baseX - 1.2 + length * lean, baseY + length * 0.8],
        [baseX - 0.4 + length * lean, baseY + length],
        [baseX + 0.4 + length * (lean - EAR_LEAN.near) * 0.75, baseY + length * 0.75],
        [baseX + 1.2, baseY + 0.4],
      ];

/**
 * The line of the second colour inside a long ear, or null for an ear too short to show it or one that hangs.
 * @param {Ear} ear
 */
export const earLining = ({ baseX, baseY, length, lean, floppy }) =>
  length > 4.5 && !floppy
    ? [
        [baseX, baseY + 1],
        [baseX - 0.4 + length * (lean + 0.04), baseY + length - 1.6],
      ]
    : null;
/** How wide the lining of an ear is drawn. */
export const EAR_LINING_WIDTH = 1.1;

/**
 * Whether the ears of this animal are alive on the track: pointed, standing, and long enough to flop.
 * @param {MountPlan} plan
 */
export function hasLiveEars(plan) {
  const ear = earShape(plan, 0);
  return !!ear && !ear.round && !ear.floppy && ear.length > LIVE_EAR_LENGTH;
}

/**
 * An ear on the back of the skull. `inner` is the colour inside the near ear.
 * @param {MountPaint} paint
 * @param {number} offset
 * @param {string} colour
 * @param {string} [inner]
 */
export function paintEar(paint, offset, colour, inner) {
  const { g } = paint;
  const ear = earShape(paint, offset);
  if (!ear || (paint.live && hasLiveEars(paint))) return;
  const { baseX, baseY } = ear;
  if (ear.round) {
    disc(g, colour, baseX + 0.3, baseY + 1, 1.2 + paint.shown.ears * 1.2);
    if (inner) disc(g, inner, baseX + 0.5, baseY + 0.8, 0.4 + paint.shown.ears * 0.6);
    return;
  }
  // an ear that hangs lies on the head, so it is darker than the head
  poly(g, ear.floppy && !offset ? paint.colours.dark : colour, earOutline(ear));
  const lining = earLining(ear);
  if (inner && lining) line(g, inner, EAR_LINING_WIDTH, lining);
}

/** The outline of an elephant's ear around its hinge, in ear sizes (x forward, y up). */
export const ELEPHANT_EAR = [-1, 0, -0.2, 0.25, 0.9, 0, 1, -1.6, 0.3, -2.5, -0.7, -2.2, -1.15, -1.1];
/** The second colour inside the ear: the same outline drawn in toward this point of the ear by this much, so
 * that it has a margin of ear all round and stays inside however the ear is stretched. */
const EAR_LINING_INSET = { x: -0.05, y: -1.15, size: 0.6 };
export const ELEPHANT_EAR_LINING = ELEPHANT_EAR.map((value, i) => {
  const centre = i % 2 ? EAR_LINING_INSET.y : EAR_LINING_INSET.x;
  return centre + (value - centre) * EAR_LINING_INSET.size;
});

/**
 * Where an elephant's ear hangs from and how big it is, or null for an animal without one.
 * @param {MountPlan} plan
 */
export function elephantEarShape(plan) {
  const { head, is, shown } = plan;
  if (!is.elephant || !shown.ears) return null;
  return {
    x: head.x - head.size * 0.75,
    y: head.y + head.size * 0.75,
    size: 2.2 + shown.ears * 2.6,
  };
}

/**
 * An elephant's ear: a big flap hanging from the top of the head, with the second colour inside.
 * @param {MountPaint} paint
 */
export function paintElephantEar(paint) {
  const { g, genome, colours } = paint;
  const ear = elephantEarShape(paint);
  if (!ear || paint.live) return;
  shape(g, colours.shade, ear.x, ear.y, ear.size, ELEPHANT_EAR);
  shape(g, genome.c2, ear.x, ear.y, ear.size, ELEPHANT_EAR_LINING);
}

/** Where the three tines stand along an antler's beam, 0..1, and where each points, in antler lengths. */
const ANTLER_TINES = [0.4, 0.7, 1];
const TINE = [0.3, 0.26];
/** How far back the tip of a horn and the top of an antler would like to be, in their own lengths. */
const HORN_SWEEP = 0.55;
const ANTLER_SWEEP = 0.45;

/**
 * How far back something on top of the head may sweep (art pixels): as far as it likes when it stays below
 * the saddle, and else only up to the knight's space.
 * @param {MountPlan} plan
 * @param {number} footX
 * @param {number} tipY  how high it reaches
 * @param {number} sweep  how far back it would like to
 */
const sweepOf = (plan, footX, tipY, sweep) =>
  tipY < plan.space.bottom ? sweep : leanClearOf(footX, sweep, plan.space);

/**
 * A horn on top of the head, standing up and curving back (but never into the knight): the three points of
 * its curve (the middle one steers it) and its width, or null. `offset` shifts the far one.
 * @param {MountPlan} plan
 * @param {number} offset
 */
export function hornShape(plan, offset) {
  const { head } = plan;
  const horns = plan.shown.horns;
  if (!horns) return null;
  const length = 3 + horns * 7;
  const baseX = head.x + offset + 0.5;
  const baseY = head.y + head.size - 0.8;
  const sweep = sweepOf(plan, baseX, baseY + length, length * HORN_SWEEP);
  return {
    length,
    width: 1.4 + horns * 0.8,
    curve: [
      [baseX, baseY],
      [baseX + length * 0.2, baseY + length * 0.9],
      [baseX - sweep, baseY + length * 0.85],
    ],
  };
}

/**
 * An antler on top of the head: a beam up and back (three points of a curve, never into the knight) with
 * tines pointing forward and up (each a straight line), and its width, or null. `offset` shifts the far one.
 * @param {MountPlan} plan
 * @param {number} offset
 */
export function antlerShape(plan, offset) {
  const { head } = plan;
  const antler = plan.shown.antler;
  if (!antler) return null;
  const length = 4 + antler * 9;
  const baseX = head.x - 0.5 + offset;
  const baseY = head.y + head.size - 1;
  const rise = length * 0.8;
  const sweep = sweepOf(plan, baseX, baseY + rise, length * ANTLER_SWEEP);
  // the beam rises evenly and sweeps back more and more; every tine points forward and up from it
  const tines = ANTLER_TINES.map((t) => {
    const tineX = baseX - sweep * t * t;
    const tineY = baseY + rise * t;
    return [
      [tineX, tineY],
      [tineX + length * TINE[0], tineY + length * TINE[1]],
    ];
  });
  return {
    length,
    width: 1.3 + antler * 0.5,
    beam: [
      [baseX, baseY],
      [baseX, baseY + rise / 2],
      [baseX - sweep, baseY + rise],
    ],
    tines,
  };
}

/**
 * A horn and an antler on top of the head. `offset` shifts the far one.
 * @param {MountPaint} paint
 * @param {number} offset
 * @param {string} colour
 */
export function paintHorns(paint, offset, colour) {
  if (paint.live) return;
  const horn = hornShape(paint, offset);
  if (horn) onBoth(paint, (g) => line(g, colour, horn.width, horn.curve, true));
  const antler = antlerShape(paint, offset);
  if (antler) {
    onBoth(paint, (g) => {
      line(g, colour, antler.width, antler.beam, true);
      for (const tine of antler.tines) line(g, colour, antler.width, tine);
    });
  }
}

/**
 * A goat's beard: a small wedge under the chin of a horned animal with a muzzle.
 * @param {MountPaint} paint
 */
export function paintBeard(paint) {
  const { g, genome, head, colours } = paint;
  if (!(paint.shown.horns > BEARD_HORNS && genome.head === 'muzzle')) return;
  poly(g, tone(colours.head, -0.2), [
    [head.tipX - 1.6, head.tipY - head.size * 0.4],
    [head.tipX - 0.4, head.tipY - head.size * 0.4 - 3.2],
    [head.tipX + 0.6, head.tipY - head.size * 0.3],
  ]);
}

/** A trunk is this much darker than the face, so it reads against the leg it hangs in front of. */
const TRUNK_DARKER = -0.14;

/**
 * The colour of a trunk.
 * @param {MountPlan} plan
 */
export const trunkColour = (plan) => tone(plan.colours.head, TRUNK_DARKER);

/**
 * Where a trunk hangs from, how long and how wide it is, or null for an animal without one. Only an elephant's
 * hangs: with less trunk than that it is a proboscis, a short snout that droops over the mouth (a tapir's).
 * @param {MountPlan} plan
 */
export function trunkShape(plan) {
  const { head, is } = plan;
  const trunk = plan.shown.trunk;
  if (!trunk) return null;
  return {
    proboscis: !is.elephant,
    baseX: head.tipX - 0.6,
    baseY: head.y - head.size * 0.2,
    length: 4 + trunk * 14,
    width: 2.2 + trunk * 1.8,
  };
}

/**
 * A trunk: it hangs from the face, curls forward at the tip and sways at a run. A proboscis is part of the
 * face and is painted on every frame, live or not.
 * @param {MountPaint} paint
 */
export function paintTrunk(paint) {
  const { g, head, colours } = paint;
  const trunk = trunkShape(paint);
  if (!trunk) return;
  const { baseX, baseY, length, width } = trunk;
  if (trunk.proboscis) {
    chain(
      g,
      [
        [head.tipX - 2, head.tipY + 0.4, width + 2.4],
        [head.tipX + length * 0.28, head.tipY - length * 0.12, width + 0.8],
        [head.tipX + length * 0.4, head.tipY - length * 0.62, width * 0.8],
      ],
      colours.head,
    );
    return;
  }
  if (paint.live) return;
  const sway = paint.running ? paint.sway * 1.5 : 0;
  const end = Math.max(1.6, baseY - length);
  // it hangs a little forward of the face, clear of the front leg
  chain(
    g,
    [
      [baseX - 0.5, baseY, width + 2],
      [baseX + 2 + sway * 0.4, (baseY + end) / 2, width],
      [baseX + 2.2 + sway, end + 1.5, width * 0.75],
      [baseX + 4.8 + sway, end + 0.8, width * 0.6],
    ],
    trunkColour(paint),
  );
}

/**
 * A tusk curving forward from the mouth.
 * @param {MountPaint} paint
 */
export function paintTusk(paint) {
  const { g, head, is } = paint;
  const tusk = paint.shown.tusk;
  if (!tusk) return;
  const length = 2.5 + tusk * 4.5;
  const rootY = is.elephant ? head.y - head.size * 0.75 : head.tipY - 2.2;
  const curve = [
    [head.tipX - 2, rootY],
    [head.tipX + length * 0.5, rootY - 2.2],
    [head.tipX + length * 0.95, rootY + 0.6],
  ];
  line(g, BONE, 1.7, curve, true);
}

/**
 * A rhino's horn standing on the tip of the nose.
 * @param {MountPaint} paint
 */
export function paintNoseHorn(paint) {
  const { g, head } = paint;
  const nose = paint.shown.nose;
  if (!nose) return;
  const length = 2.5 + nose * 6;
  poly(g, BONE, [
    [head.tipX - 2.4, head.tipY + 1],
    [head.tipX + length * 0.2, head.tipY + 1.8 + length],
    [head.tipX + 0.8, head.tipY],
  ]);
}

// ---------------------------------------------------------------- tails

/**
 * What every tail starts from: the point on the rump where it grows and how far it swings right now.
 * @typedef {{ x: number, y: number, swing: number }} TailRoot
 */

/** A fan of feathers; bigger on a bird with big wings. @param {MountPaint} paint @param {TailRoot} root */
function featherTail(paint, { x, y }) {
  const size = paint.is.bird ? 1 + paint.shown.wing * 0.5 : 1;
  poly(paint.g, paint.colours.shade, [
    [x + 4, y + 2],
    [x - 3 * size, y + 3 + 3.5 * size],
    [x - 4.5 * size, y + 1 + 1.5 * size],
    [x - 3.2 * size, y + 0.5],
    [x + 4, y - 2.5],
  ]);
}

/** A pig's curl. @param {MountPaint} paint @param {TailRoot} root */
function curlTail(paint, { x, y }) {
  onBoth(paint, (g) => {
    g.strokeStyle = paint.colours.shade;
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(canvasX(x - 1.8), canvasY(y + 1.5), 2.2, 0.9, 6);
    g.stroke();
  });
}

/** How big a rabbit's puff is, and its colour: the coat, this much lighter. */
export const PUFF = { radius: 2.6, lighter: 0.55 };

/** A rabbit's pale puff. @param {MountPaint} paint @param {TailRoot} root */
function puffTail(paint, { x, y }) {
  disc(paint.g, tone(paint.colours.coat, PUFF.lighter), x - 0.8, y + 1.5, PUFF.radius);
}

/**
 * A thick tail: where it leaves the body, how thick it is there, in the middle and at the end, and how far
 * back it reaches along the ground.
 * @param {MountPlan} plan
 */
export function thickTailShape(plan) {
  const { genome, geo, halfLength } = plan;
  const [baseX, baseY] = torsoPoint(plan, -0.7, 0);
  return {
    baseX,
    baseY,
    radius: geo.rb * 0.62,
    midRadius: 2.4 + genome.bulk,
    endRadius: 1.1,
    endX: Math.min(baseX, -halfLength) - geo.rb - 7 - genome.len * 4,
  };
}

/** A croc's or a kangaroo's: the body itself tapering away to a point on the ground. @param {MountPaint} paint @param {TailRoot} root */
function thickTail(paint, { swing }) {
  const { g, colours } = paint;
  const { baseX, baseY, radius, midRadius, endRadius, endX } = thickTailShape(paint);
  const path = [
    [baseX, baseY, radius],
    [(baseX + endX) / 2 - 1, Math.max(2.4, baseY * 0.42), midRadius],
    [endX, 1.4 + swing * 0.3, endRadius],
  ];
  onBoth(paint, (target) => sweep(target, path, colours.coat));
  // the root once more, on the frame only
  g.fillStyle = colours.coat;
  g.beginPath();
  g.arc(canvasX(baseX), canvasY(baseY), radius, 0, FULL_CIRCLE);
  g.fill();
}

/** A short stub; a deer carries it up. @param {MountPaint} paint @param {TailRoot} root */
function stubTail(paint, { x, y }) {
  const path = [
    [x + 2, y + 1, 1.3],
    [x - 2.2, y + (paint.is.deer ? 2.6 : -0.6), 0.9],
  ];
  onBoth(paint, (g) => sweep(g, path, paint.colours.shade));
}

/** A cat's long tail: out, down, and up again at the dark tip. @param {MountPaint} paint @param {TailRoot} root */
function catTail(paint, { x, y, swing }) {
  const { colours } = paint;
  const path = [
    [x + 2, y + 1, 1.3],
    [x - 3.5, y - 2.5, 1.1],
    [x - 6.5, y - 6.5 - swing * 0.4, 1],
    [x - 9.5, y - 7.2 - swing, 1],
    [x - 11.5, y - 5 - swing, 1],
  ];
  const tip = [
    [x - 11.5, y - 5 - swing, 1],
    [x - 12, y - 3.4 - swing, 1.1],
  ];
  onBoth(paint, (g) => {
    sweep(g, path, colours.shade);
    sweep(g, tip, colours.dark);
  });
}

/** How long a cat's tail is, art pixels, and how thick. */
export const CAT_TAIL = { length: 18, radius: 1 };
/** The radius of the tuft on a long tail. */
export const TUFT_RADIUS = 1.5;

/**
 * A long tail: where it starts inside the rump, where it leaves the rump and starts to hang, and how far
 * above the ground its tuft ends.
 * @param {MountPlan} plan
 * @param {{ x: number, y: number }} root
 */
export function longTailShape(plan, { x, y }) {
  return {
    start: [x + 2, y + 1.5],
    hang: [x - 2.8, y + 0.3],
    endY: Math.max(2.5, y - plan.geo.rb * 1.5 - 2),
  };
}

/** A long tail that hangs clear of the rump, with a tuft; a cat has its own. @param {MountPaint} paint @param {TailRoot} root */
function longTail(paint, root) {
  if (paint.is.cat) {
    catTail(paint, root);
    return;
  }
  const { swing } = root;
  const { colours } = paint;
  const { start, hang, endY } = longTailShape(paint, root);
  const tipX = hang[0] - 0.8 - swing;
  const path = [
    [start[0], start[1], 1.1],
    [hang[0], hang[1], 0.9],
    [tipX, endY + 1.5, 0.9],
  ];
  onBoth(paint, (g) => {
    sweep(g, path, colours.shade);
    disc(g, colours.dark, tipX, endY, TUFT_RADIUS);
  });
}

/** @type {Record<TailKind, ((paint: MountPaint, root: TailRoot) => void) | null>} */
const TAILS = {
  feather: featherTail,
  curl: curlTail,
  puff: puffTail,
  thick: thickTail,
  stub: stubTail,
  long: longTail,
  none: null,
};

/** The tails that are alive on the track. */
const LIVE_TAILS = ['long', 'thick', 'puff'];

/**
 * The point on the rump where the tail grows, or null for a slug: its tail is its body.
 * @param {MountPlan} plan
 */
export function tailRoot(plan) {
  if (plan.geo.slug) return null;
  const [x, y] = torsoPoint(plan, -0.93, 0.3);
  return { x, y };
}

/**
 * The tail, behind the body.
 * @param {MountPaint} paint
 */
export function paintTail(paint) {
  const root = tailRoot(paint);
  const kind = paint.shown.tail;
  if (!root || (paint.live && LIVE_TAILS.includes(kind))) return;
  const swing = paint.running ? paint.sway * 1.5 : 0;
  TAILS[kind]?.(paint, { ...root, swing });
}

// ---------------------------------------------------------------- on the body

/** A bat's wings grow this many art pixels behind the knight's space. */
const BAT_SHOULDER_BEHIND = 1.5;
/** The far bat wing: how far forward of the near one it stands, how much higher its tips are held (so its
 * points show above the near wing's and not in the gaps between them), and how much darker than the coat it is. */
export const FAR_BAT_WING = { forward: 3, lift: 5, darker: -0.6 };
/**
 * A bat's wing in wing lengths from the shoulder (x forward, y up): the wrist, the tips of the three long
 * fingers, and the outline of the skin. It trails behind the body, and between every two tips the skin is cut
 * back almost to the wrist, so the fingers read at any size.
 */
const BAT_WRIST = [-0.4, 0.7];
const BAT_FINGERS = [
  [-1.0, 1.25],
  [-1.7, 0.6],
  [-1.45, -0.1],
];
const BAT_SKIN = [
  BAT_WRIST,
  BAT_FINGERS[0],
  [-0.95, 0.75],
  BAT_FINGERS[1],
  [-1.0, 0.35],
  BAT_FINGERS[2],
  [-0.6, 0.15],
];

/**
 * A bat's wing, held up and back, clear of the body: the shoulder, the wrist, the outline of the skin and the
 * tips of the three fingers, or null for an animal without one. `flap` lifts the wing, the more the further
 * out.
 * @param {MountPlan} plan
 * @param {boolean} far  the far wing, a little forward of the near one and held higher
 * @param {number} flap
 */
export function batWingShape(plan, far, flap) {
  const { is, halfLength, space } = plan;
  if (!is.bat) return null;
  // the wings grow behind the knight
  const along = Math.max(-0.9, Math.min(0.25, (space.back - BAT_SHOULDER_BEHIND) / halfLength));
  const [shoulderX0, shoulderY0] = backPoint(plan, along);
  const shoulderX = shoulderX0 + (far ? FAR_BAT_WING.forward : 0);
  const shoulderY = shoulderY0 - 1.5;
  const length = 8 + plan.shown.wing * 6;
  const lift = flap + (far ? FAR_BAT_WING.lift : 0);
  /**
   * A point of the wing, given in wing lengths from the shoulder; the further out, the more it is lifted.
   * @param {number[]} point
   */
  const at = ([a, b]) => [shoulderX + a * length, shoulderY + b * length + lift * Math.min(1, -a * 1.2)];
  return {
    length,
    shoulder: [shoulderX, shoulderY],
    wrist: at(BAT_WRIST),
    fingers: BAT_FINGERS.map(at),
    outline: [[shoulderX + 1.5, shoulderY], ...BAT_SKIN.map(at), [shoulderX - 1.5, shoulderY]],
  };
}

/**
 * A bat's wing: an arm to the wrist, three long fingers, and the skin between them cut in deep scallops.
 * Painted twice: the far wing in one dark colour, then the near one with its bones (`rib`).
 * @param {MountPaint} paint
 * @param {boolean} far
 * @param {string} colour
 * @param {string} [rib]
 */
export function paintBatWing(paint, far, colour, rib) {
  const { g } = paint;
  const wing = batWingShape(paint, far, paint.running ? paint.sway * 2.5 : 0);
  if (!wing || paint.live) return;
  poly(g, colour, wing.outline);
  if (rib) {
    for (const finger of wing.fingers) line(g, rib, 1, [wing.wrist, finger]);
    const [shoulderX, shoulderY] = wing.shoulder;
    line(g, rib, 1.5, [[shoulderX + 1, shoulderY], wing.wrist]);
  }
}

/** A folded wing is painted twice: a dark copy a pixel lower, then the wing itself. [how far down, how dark]. */
export const WING_FEATHERS = [
  [-1, -0.4],
  [0, -0.16],
];

/**
 * A feathered wing folded along the body: its outline from the shoulder round the tip, or null for an animal
 * without one (a bat has its own).
 * @param {MountPlan} plan
 */
export function foldedWingShape(plan) {
  const { geo, is, cy, halfLength } = plan;
  const size = plan.shown.wing;
  if (!size || is.bat) return null;
  return [
    [geo.hl * 0.45, cy + geo.rb * 0.5],
    [-halfLength * 0.75 - size * 3, cy + geo.rb * 0.25 + size * 1.5],
    [-geo.hl * 0.5, cy - geo.rb * 0.35],
    [geo.hl * 0.35, cy - geo.rb * 0.15],
  ];
}

/**
 * A feathered wing folded along the body, in two tones.
 * @param {MountPaint} paint
 */
export function paintFoldedWing(paint) {
  const { g, colours } = paint;
  const wing = foldedWingShape(paint);
  if (!wing || paint.live) return;
  for (const [dy, darker] of WING_FEATHERS) {
    poly(
      g,
      tone(colours.coat, darker),
      wing.map(([x, y]) => [x, y + dy]),
    );
  }
}

/**
 * Quills: they follow the line of the back and lean toward the tail.
 * @param {MountPaint} paint
 */
export function paintSpikes(paint) {
  const { g, genome, geo, colours } = paint;
  const spike = paint.shown.spike;
  if (!spike || geo.slug) return;
  // few and big, so that they read as quills and not as a rough back
  const count = 4 + Math.round(genome.len * 3 + spike * 2);
  const height = 2.5 + spike * 5.5;
  const from = -0.98;
  const to = genome.neck > MIN_NECK ? 0.5 : 0.62;
  for (let i = 0; i < count; i++) {
    const u = from + (i / (count - 1)) * (to - from);
    const [x, y] = backPoint(paint, u);
    // taller in the middle of the back, and leaning further back toward the rump
    const size = height * (0.75 + 0.25 * Math.sin((i / (count - 1)) * Math.PI));
    const lean = -0.5 - Math.max(0, -u) * 0.9;
    poly(g, i % 2 ? colours.dark : tone(colours.coat, -0.62), [
      [x - 2, y - 1.2],
      [x + lean * size * 0.7, y + size * (0.9 - Math.max(0, -u - 0.5) * 0.9)],
      [x + 2, y - 0.8],
    ]);
  }
}

/** Second colours too pale for a shell; such an animal gets a coral one. */
const PALE_SHELL_COLOURS = [BONE, '#fff3dc'];

/**
 * A shell on the back: a snail's spiral on a slug or a stalk-eyed animal, a tortoise's dome on the others.
 * @param {MountPaint} paint
 */
export function paintShell(paint) {
  const { genome, geo } = paint;
  if (!paint.shown.shell) return;
  const colour = PALE_SHELL_COLOURS.includes(genome.c2) ? P.coral : genome.c2;
  const dark = tone(colour, -0.4);
  if (geo.slug || genome.head === 'stalk') snailShell(paint, colour, dark);
  else tortoiseShell(paint, colour, dark);
}

/** How far a snail's spiral winds, in radians: one and a half turns. */
const SPIRAL_ANGLE = 9.5;

/**
 * A snail's spiral, where the model has it: the knight sits on top of it.
 * @param {MountPaint} paint @param {string} colour @param {string} dark
 */
function snailShell(paint, colour, dark) {
  const { g, genome, bob } = paint;
  const spiral = spiralShell(genome);
  if (!spiral) return;
  const { radius } = spiral;
  const x = canvasX(spiral.x);
  const y = canvasY(spiral.y + bob);
  g.fillStyle = colour;
  g.beginPath();
  g.arc(x, y, radius, 0, FULL_CIRCLE);
  g.fill();
  // the spiral: a line winding outward
  g.strokeStyle = dark;
  g.lineWidth = 1.4;
  g.beginPath();
  for (let angle = 0; angle < SPIRAL_ANGLE; angle += 0.3) {
    const out = 0.6 + (angle / SPIRAL_ANGLE) * (radius - 2);
    if (angle === 0) g.moveTo(x + out, y);
    else g.lineTo(x + Math.cos(angle) * out, y + Math.sin(angle) * out);
  }
  g.stroke();
}

/** The saddle sinks this many art pixels into a tortoise's dome. */
const DOME_SADDLE_SINK = 0.8;

/**
 * A tortoise's dome over the back. It is no higher than the saddle allows: under the seat its surface is
 * where the saddle rests, so the knight sits on the shell and not in it.
 * @param {MountPaint} paint @param {string} colour @param {string} dark
 */
function tortoiseShell(paint, colour, dark) {
  const { g, geo, cy, bob, halfLength } = paint;
  const shell = paint.shown.shell;
  const radiusX = halfLength * (0.62 + shell * 0.4);
  const baseY = cy - geo.rb * 0.25;
  const middleX = -0.5;
  // how much lower than its top the dome is where the saddle sits
  const fromMiddle = Math.min(0.9, Math.abs(geo.seatX - middleX) / radiusX);
  const underSeat = Math.sqrt(1 - fromMiddle * fromMiddle);
  const radiusY = Math.min(
    geo.rb * (0.7 + shell * 0.95),
    (geo.seatY + bob + DOME_SADDLE_SINK - baseY) / underSeat,
  );
  const dome = layer(MW, MH);
  dome.fillStyle = colour;
  dome.beginPath();
  dome.ellipse(canvasX(middleX), canvasY(baseY), radiusX, radiusY, 0, Math.PI, TAU);
  dome.fill();
  dome.fillRect(canvasX(middleX - radiusX), canvasY(baseY), radiusX * 2, 1.5);
  // scutes and a highlight, only where the dome already is
  dome.globalCompositeOperation = 'source-atop';
  dome.fillStyle = dark;
  const bottom = Math.round(canvasY(baseY));
  for (let y = bottom - 1, row = 0; y > 0; y -= 4, row++) {
    dome.fillRect(0, y, MW, 1);
    const stagger = row % 2 ? 2 : 0;
    for (let x = stagger; x < MW; x += 5) dome.fillRect(x, y - 3, 1, 3);
  }
  dome.fillStyle = 'rgba(255,244,200,0.3)';
  dome.fillRect(0, 0, MW, Math.round(canvasY(baseY + radiusY * 0.62)));
  g.drawImage(dome.canvas, 0, 0);
}

/** The far pincer is held this much further back and higher than the near one, and is this much smaller. */
const FAR_CLAW = { back: 2, up: 8.5, size: 0.85 };

/**
 * A crab's pincer, held out in front, open. The far one is dark, raised above the near one and painted behind
 * the body, so that two pincers show.
 * @param {MountPaint} paint
 * @param {boolean} [far]
 */
export function paintClaw(paint, far = false) {
  const { g, geo, head, colours } = paint;
  const claw = paint.shown.claw;
  if (!claw) return;
  const size = (2.2 + claw * 2.8) * (far ? FAR_CLAW.size : 1);
  const [armX, armY0] = torsoPoint(paint, 0.8, 0);
  const armY = armY0 - geo.rb * 0.1;
  const x = Math.max(armX, head.x) + 3 + size - (far ? FAR_CLAW.back : 0);
  const y = armY + 1 + (paint.running ? paint.sway * (far ? -1 : 1) : 0) + (far ? FAR_CLAW.up : 0);
  const shell = far ? colours.dark : colours.coat;
  line(g, far ? colours.dark : colours.shade, 2, [
    [armX - 2, armY],
    [x - size * 0.6, y],
  ]);
  disc(g, shell, x, y, size * 0.7);
  poly(g, shell, [
    [x - size * 0.3, y + size * 0.65],
    [x + size * 1.5, y + size * 1.1],
    [x + size * 0.6, y + 0.3],
  ]);
  poly(g, far ? tone(colours.coat, -0.6) : colours.dark, [
    [x - size * 0.2, y - size * 0.65],
    [x + size * 1.4, y - size * 0.5],
    [x + size * 0.6, y - 0.3],
  ]);
}
