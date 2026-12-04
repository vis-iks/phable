// @ts-check
// Heads: where the head sits, its outline for each kind of head, and the face on it.
import { tone } from '../../lib/creature.js';
import { P } from '../../shared/palette.js';
import { isSlug } from '../../shared/joust-model.js';
import { MW, MH, INK, WHITE, canvasX, canvasY, eye, layer, line, outlinePoints, poly, px } from './canvas.js';
import { bodyPoint } from './posture.js';

/** @typedef {import('../../shared/joust-types.js').MountBody} MountBody */
/** @typedef {import('../../shared/joust-types.js').MountPaint} MountPaint */
/** @typedef {import('../../shared/joust-types.js').MountPlan} MountPlan */
/** @typedef {import('../../shared/joust-types.js').HeadPlan} HeadPlan */
/** @typedef {import('../../shared/joust-types.js').HeadKind} HeadKind */
/** @typedef {import('../../shared/joust-types.js').Genome} Genome */
/** @typedef {import('../../shared/joust-types.js').Layer} Layer */

/** With more trunk than this the head is carried like an elephant's: big, low and forward. */
export const ELEPHANT_TRUNK = 0.4;
/** How far a full shell pushes the head forward, art pixels, and how much smaller it makes the head. */
const SHELL_PUSH = 3;
const SHELL_HEAD = 0.18;
/** A head of at least this radius gets a two-pixel eye. */
const BIG_HEAD = 3.4;
/** How far a hoofed animal carries its nose down, in radians, by build. */
const MUZZLE_PITCH = { deer: -0.42, column: -0.25, other: -0.1 };

/**
 * How long a muzzle is, in head sizes.
 * @param {Genome} genome
 */
const muzzleLength = (genome) => 1.9 + genome.bulk * 0.45;
/**
 * How long a pointed snout is, in head sizes.
 * @param {Genome} genome
 */
const pointLength = (genome) => 1.9 + genome.len * 0.35;
/**
 * How long a croc's jaws are, in art pixels.
 * @param {Genome} genome
 */
const jawLength = (genome) => 6 + genome.len * 3;

/**
 * Head outlines in head sizes around the middle of the head (x forward, y up), as flat lists [x0, y0, x1, ...].
 * A head on eye stalks is a soft round knob on a slug (a snail) and a low bump on the front of the shell on
 * anything with legs (a crab). Anything unknown gets the beak's plain outline.
 * @type {Record<Exclude<HeadKind, 'jaw'>, (genome: Genome) => number[]>}
 */
const OUTLINES = {
  muzzle: (genome) => {
    const L = muzzleLength(genome);
    return [-0.95, 0.85, -0.2, 1.02, 0.55, 0.8, L, 0.1, L + 0.1, -0.7, 0.35, -0.95, -0.95, -0.8];
  },
  snout: () => [-1, 0.85, 0.2, 1, 0.9, 0.5, 1.5, 0.35, 1.5, -0.75, 0.2, -1, -1, -0.8],
  point: (genome) => {
    const L = pointLength(genome);
    return [-1, 0.85, 0, 1, L, -0.1, L, -0.6, 0, -0.95, -1, -0.8];
  },
  round: () => [
    -1, 0.5, -0.6, 1, 0.4, 1, 0.95, 0.55, 1.3, -0.05, 1.25, -0.6, 0.5, -0.95, -0.7, -0.95, -1, -0.5,
  ],
  // a frog's: wide and flat, with the bump of the eye on top
  wide: () => [
    -1.2, 0.2, -0.5, 0.5, -0.3, 1.45, 0.5, 1.45, 0.75, 0.55, 1.6, 0.4, 2.05, -0.05, 1.9, -0.55, 0.7, -0.9,
    -1.1, -0.85,
  ],
  plain: () => [-1, 0.8, -0.4, 1.15, 0.5, 1.1, 1, 0.6, 1.1, -0.5, 0.5, -1, -0.9, -0.95],
  beak: () => [-0.9, 0.5, -0.4, 1, 0.5, 1, 1, 0.4, 1, -0.5, 0.4, -1, -0.9, -0.8],
  stalk: (genome) =>
    isSlug(genome)
      ? [-0.9, 0.3, -0.5, 0.95, 0.35, 1.1, 1.05, 0.7, 1.3, -0.1, 0.9, -0.85, -0.9, -0.8]
      : [-1, 0.45, -0.2, 0.75, 0.7, 0.55, 1.1, 0, 0.8, -0.55, -1, -0.7],
};
/** The back of a croc's skull; the long jaws are drawn separately. */
const JAW_SKULL = [-1, 0.6, 0, 1.3, 0.7, 1.3, 1, 0.5];

/**
 * A point of the head: lx forward and ly up from its middle, in head sizes, pitch included. Returns [x, y].
 * @param {Pick<HeadPlan, 'x' | 'y' | 'size' | 'cos' | 'sin'>} head
 * @param {number} lx
 * @param {number} ly
 */
export function headPoint(head, lx, ly) {
  return [
    head.x + (lx * head.cos - ly * head.sin) * head.size,
    head.y + (lx * head.sin + ly * head.cos) * head.size,
  ];
}

/**
 * Where the tip of the nose is, for each kind of head. Kinds not listed end at the front of the head.
 * @type {Partial<Record<HeadKind, (head: Pick<HeadPlan, 'x' | 'y' | 'size' | 'cos' | 'sin'>, genome: Genome) => number[]>>}
 */
const NOSE_TIP = {
  muzzle: (head, genome) => headPoint(head, muzzleLength(genome), -0.3),
  snout: (head) => [head.x + head.size * 1.2, head.y - head.size * 0.2],
  point: (head, genome) => [head.x + head.size * pointLength(genome), head.y - head.size * 0.35],
  round: (head) => [head.x + head.size * 1.25, head.y - head.size * 0.3],
  jaw: (head, genome) => [head.x + head.size + jawLength(genome), head.y],
  plain: (head) => [head.x + head.size * 1.05, head.y],
};

/**
 * Work out where the head is in this frame. It stands clear of the chest, nods with the run, and a shell
 * pulls it down toward the shell's rim and pushes it out past it.
 * @param {MountBody} body
 * @returns {HeadPlan}
 */
export function planHead(body) {
  const { genome, geo, is, posture, running, sway, bob, halfLength } = body;
  // a shell makes the head look small
  const size = geo.hr * (is.elephant ? 0.95 : 0.82) * (geo.slug ? 1 : 1 - genome.shell * SHELL_HEAD);
  const nod = running ? sway * (0.4 + genome.neck) : 0;
  const clearOfChest = geo.slug ? 0 : bodyPoint(body, halfLength, 0)[0] + size * posture.out;
  // a shell pushes the head out past its rim, so that the neck shows
  const pastRim = geo.slug ? 0 : genome.shell * SHELL_PUSH;
  const x = Math.max(geo.hx + (is.elephant ? geo.rb * 0.8 : 0), clearOfChest) + pastRim + nod;
  const pulledIn = geo.slug ? 0 : genome.shell * Math.max(0, geo.hy - geo.cy - geo.rb * 0.4) * 0.85;
  const y = geo.hy + bob + (is.elephant ? geo.rb * 0.45 : 0) - pulledIn;

  let pitch = 0;
  if (genome.head === 'muzzle') {
    if (is.deer) pitch = MUZZLE_PITCH.deer;
    else if (is.column) pitch = MUZZLE_PITCH.column;
    else pitch = MUZZLE_PITCH.other;
  }
  const placed = { x, y, size, cos: Math.cos(pitch), sin: Math.sin(pitch) };
  const tip = NOSE_TIP[genome.head]?.(placed, genome) ?? [x + size, y];
  return { ...placed, big: size > BIG_HEAD, nod, tipX: tip[0], tipY: tip[1] };
}

/**
 * The head, drawn on top of the coat of `skin` (the layer that holds body and neck), with its own markings.
 * @param {MountPaint} paint
 * @param {Layer} skin
 */
export function paintHead(paint, skin) {
  const { genome, head, colours } = paint;
  const kind = genome.head;
  const g = layer(MW, MH);
  /** @param {number[]} outline  a flat list in head sizes */
  const fill = (outline) => {
    poly(
      g,
      colours.head,
      outlinePoints(outline, (lx, ly) => headPoint(head, lx, ly)),
    );
  };
  if (kind === 'jaw') {
    fill(JAW_SKULL);
    poly(g, colours.head, [
      [head.x - head.size, head.y + head.size * 0.6],
      [head.x + head.size, head.y + head.size * 0.5],
      [head.tipX - 1.5, head.y + 0.6],
      [head.tipX, head.y + 1.4],
      [head.tipX, head.y - 2.2],
      [head.x - head.size, head.y - head.size * 0.9],
    ]);
  } else {
    fill((OUTLINES[kind] || OUTLINES.beak)(genome));
  }

  // markings, only where the head already is
  g.globalCompositeOperation = 'source-atop';
  if (genome.coat === 'belly') {
    g.fillStyle = genome.c2;
    g.fillRect(0, Math.round(canvasY(head.y - head.size * 0.4)), MW, MH);
  }
  if (kind === 'snout') {
    g.fillStyle = tone(colours.head, 0.4);
    g.fillRect(Math.round(canvasX(head.tipX)), 0, 3, MH);
  }
  if (kind === 'round') {
    g.fillStyle = tone(colours.head, 0.5);
    g.fillRect(Math.round(canvasX(head.x + head.size * 0.6)), Math.round(canvasY(head.y)), MW, MH);
  }
  skin.drawImage(g.canvas, 0, 0);
}

// ---------------------------------------------------------------- faces

/**
 * Where the eye sits, for each kind of head. A head on stalks has two eyes of its own and is not listed.
 * @type {Partial<Record<HeadKind, (head: HeadPlan) => number[]>>}
 */
const EYE = {
  beak: (head) => [head.x + head.size * 0.2, head.y + head.size * 0.45],
  snout: (head) => [head.x + head.size * 0.2, head.y + head.size * 0.45 + 0.4],
  muzzle: (head) => headPoint(head, 0.15, 0.45),
  point: (head) => [head.x + head.size * 0.2, head.y + head.size * 0.45],
  round: (head) => [head.x + head.size * 0.2, head.y + head.size * 0.45],
  wide: (head) => [head.x + 0.2, head.y + head.size * 0.95],
  jaw: (head) => [head.x + 0.6, head.y + head.size + 0.6],
  plain: (head) => [head.x + head.size * 0.35, head.y + head.size * 0.45],
};

/**
 * Where the eye of this animal is: [x, y], or null for eyes on stalks.
 * @param {MountPlan} plan
 */
export const eyePoint = (plan) => EYE[plan.genome.head]?.(plan.head) ?? null;

/**
 * The eye of a head that has one in its face.
 * @param {MountPaint} paint
 * @param {boolean} [bug]  the frog's white ball with a pupil
 */
function paintEye(paint, bug = false) {
  const [x, y] = /** @type {number[]} */ (eyePoint(paint));
  eye(paint.g, x, y, bug ? false : paint.head.big, bug);
}

/** @param {MountPaint} paint */
function beakFace(paint) {
  const { g, genome, head } = paint;
  const front = head.x + head.size;
  poly(g, P.orange, [
    [front - 1, head.y + 1.3],
    [front + 4.6, head.y - 0.7],
    [front - 1, head.y - 2],
  ]);
  paintEye(paint);
  // a short-necked bird with nothing else on its head is a chicken: comb and wattle
  if (genome.neck < 0.45 && genome.horns < 0.1 && genome.antler < 0.1) {
    px(g, head.x - 1.5, head.y + head.size + 1.6, 3, 2, genome.c2);
    px(g, head.x - 0.5, head.y + head.size + 2.4, 2, 1, genome.c2);
    px(g, front - 1.5, head.y - 1.8, 1, 2, genome.c2);
  }
}

/** @param {MountPaint} paint */
function snoutFace(paint) {
  const { g, head, colours } = paint;
  px(g, head.tipX + 1, head.tipY + 1, 1, 2, tone(colours.head, -0.45));
  paintEye(paint);
}

/** @param {MountPaint} paint */
function muzzleFace(paint) {
  const { g, head, colours } = paint;
  px(g, head.tipX - 0.6, head.tipY + 1.2, 1, 1, colours.dark);
  paintEye(paint);
}

/** A dark nose on the tip: pointed and round heads. @param {MountPaint} paint */
function nosedFace(paint) {
  const { g, head } = paint;
  px(g, head.tipX - 1, head.tipY + 1, 2, 2, INK);
  paintEye(paint);
}

/** A frog's: a bug eye on top and a long mouth. @param {MountPaint} paint */
function wideFace(paint) {
  const { g, head, colours } = paint;
  paintEye(paint, true);
  line(g, colours.dark, 1, [
    [head.x + head.size * 0.2, head.y - head.size * 0.3],
    [head.x + head.size * 1.9, head.y - head.size * 0.15],
  ]);
}

/** A croc's: the line of the mouth with teeth, an eye on top, a nostril. @param {MountPaint} paint */
function jawFace(paint) {
  const { g, head, colours } = paint;
  const front = head.x + head.size;
  const jaw = head.tipX - head.x - head.size;
  px(g, front - 1, head.y - 0.6, Math.round(jaw), 1, tone(colours.head, -0.5));
  g.fillStyle = WHITE;
  for (let i = 1; i < jaw - 1; i += 2) {
    g.fillRect(Math.round(canvasX(front + i)), Math.round(canvasY(head.y - 0.6)), 1, 1);
  }
  const [eyeX, eyeY] = /** @type {number[]} */ (eyePoint(paint));
  eye(g, eyeX, eyeY, false);
  px(g, head.tipX - 1.5, head.y + 1.2, 1, 1, colours.dark);
}

/** @param {MountPaint} paint */
function plainFace(paint) {
  paintEye(paint);
}

/** Where the two eye stalks stand: [how far along the head, how tall]. */
const EYE_STALKS = [
  [-1.2, 5.5],
  [2.4, 5],
];

/** Eyes on stalks that sway at a run, and a small mouth. @param {MountPaint} paint */
function stalkFace(paint) {
  const { g, head, colours } = paint;
  const sway = paint.running ? paint.sway : 0.3;
  // the stalks stand on top of the head, which is lower on a crab than on a snail
  const crown = head.y + head.size * (paint.is.slug ? 1 : 0.7) - 1;
  for (const [dx, height] of EYE_STALKS) {
    const eyeX = head.x + dx + sway * 0.9;
    const eyeY = crown + height;
    line(g, colours.shade, 1.4, [
      [head.x + dx * 0.5, crown],
      [eyeX, eyeY],
    ]);
    eye(g, eyeX, eyeY, false, true);
  }
  px(g, head.x + head.size * 0.3, head.y - 0.5, 2, 1, colours.dark);
}

/** @type {Record<HeadKind, (paint: MountPaint) => void>} */
const FACES = {
  beak: beakFace,
  snout: snoutFace,
  muzzle: muzzleFace,
  point: nosedFace,
  round: nosedFace,
  wide: wideFace,
  jaw: jawFace,
  plain: plainFace,
  stalk: stalkFace,
};

/**
 * Eyes, nose and mouth, on the finished head.
 * @param {MountPaint} paint
 */
export function paintFace(paint) {
  (FACES[paint.genome.head] || stalkFace)(paint);
}
