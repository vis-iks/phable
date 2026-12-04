// @ts-check
// Everything an animal can have besides body, legs and head: ears, horns, antlers, a beard, trunk, tusk and
// nose horn, tails, wings, a shell, quills and a crab's pincer. Each function paints one of them, or nothing
// when the genome has too little of it.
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
import { backPoint, torsoPoint } from './posture.js';

/** @typedef {import('../../shared/joust-types.js').MountPaint} MountPaint */
/** @typedef {import('../../shared/joust-types.js').TailKind} TailKind */

/** Below these gene values the part is not drawn at all. */
const MIN_EARS = 0.15;
const MIN_HORNS = 0.1;
const MIN_ANTLER = 0.1;
const MIN_SPIKE = 0.12;
const MIN_SHELL = 0.12;
const MIN_TRUNK = 0.15;
const MIN_TUSK = 0.12;
const MIN_NOSE = 0.1;
const MIN_CLAW = 0.12;
const MIN_WING = 0.25;
/** A goat's beard comes with this much horn on a muzzle. */
const BEARD_HORNS = 0.45;
/** With more wing than this, and no beak, the wing is a bat's. */
export const BAT_WING = 0.8;
/** With more neck than this the animal has a real neck, and quills stop short of it. */
export const MIN_NECK = 0.08;

/** Draw the same thing on the frame and on the thin layer. @param {MountPaint} paint @param {(g: CanvasRenderingContext2D) => void} draw */
function onBoth(paint, draw) {
  draw(paint.g);
  draw(paint.thin);
}

// ---------------------------------------------------------------- on the head

/**
 * An ear on the back of the skull. `offset` shifts the far ear so it shows behind the near one; `inner` is the
 * colour inside the near ear. Elephants have their own (see paintElephantEar).
 * @param {MountPaint} paint
 * @param {number} offset
 * @param {string} colour
 * @param {string} [inner]
 */
export function paintEar(paint, offset, colour, inner) {
  const { g, genome, head, is } = paint;
  if (genome.ears <= MIN_EARS || is.elephant) return;
  const length = 2 + genome.ears * (genome.head === 'point' ? 6.5 : 4.5);
  const baseX = head.x - head.size * 0.45 + offset * (1 + genome.ears);
  const baseY = head.y + head.size * 0.55;
  if (genome.head === 'round') {
    disc(g, colour, baseX + 0.3, baseY + 1, 1.2 + genome.ears * 1.2);
    if (inner) disc(g, inner, baseX + 0.5, baseY + 0.8, 0.4 + genome.ears * 0.6);
    return;
  }
  poly(g, colour, [
    [baseX - 1.4, baseY],
    [baseX - 1.2 - length * 0.12, baseY + length * 0.8],
    [baseX - 0.4 - length * 0.12, baseY + length],
    [baseX + 0.4, baseY + length * 0.75],
    [baseX + 1.2, baseY + 0.4],
  ]);
  if (inner && length > 4.5) {
    line(g, inner, 1.1, [
      [baseX, baseY + 1],
      [baseX - 0.4 - length * 0.08, baseY + length - 1.6],
    ]);
  }
}

/**
 * An elephant's ear: a big flap hanging from the top of the head, with the second colour inside.
 * @param {MountPaint} paint
 */
export function paintElephantEar(paint) {
  const { g, genome, head, is, colours } = paint;
  if (!is.elephant || genome.ears <= MIN_EARS) return;
  const size = 2.2 + genome.ears * 2.6;
  const flap = [-1, 0, -0.2, 0.25, 0.9, 0, 1, -1.6, 0.3, -2.5, -0.7, -2.2, -1.15, -1.1];
  const flapX = head.x - head.size * 0.75;
  const flapY = head.y + head.size * 0.75;
  shape(g, colours.shade, flapX, flapY, size, flap);
  shape(g, genome.c2, flapX + 0.2, flapY, size * 0.62, flap);
}

/** Where the three tines stand along an antler's beam, 0..1. */
const ANTLER_TINES = [0.35, 0.65, 0.95];

/**
 * A horn (curving up and back) and an antler (a beam up and back with tines pointing up) on top of the head.
 * `offset` shifts the far one.
 * @param {MountPaint} paint
 * @param {number} offset
 * @param {string} colour
 */
export function paintHorns(paint, offset, colour) {
  const { genome, head } = paint;
  if (genome.horns > MIN_HORNS) {
    const length = 3 + genome.horns * 7;
    const baseX = head.x + offset + 0.5;
    const baseY = head.y + head.size - 0.8;
    const width = 1.4 + genome.horns * 0.8;
    const curve = [
      [baseX, baseY],
      [baseX + length * 0.1, baseY + length * 0.95],
      [baseX - length * 0.6, baseY + length * 0.8],
    ];
    onBoth(paint, (g) => line(g, colour, width, curve, true));
  }
  if (genome.antler > MIN_ANTLER) {
    const length = 4 + genome.antler * 9;
    const baseX = head.x - 0.5 + offset;
    const baseY = head.y + head.size - 1;
    const width = 1.3 + genome.antler * 0.5;
    onBoth(paint, (g) => {
      const beam = [
        [baseX, baseY],
        [baseX - length * 0.1, baseY + length * 0.6],
        [baseX - length * 0.7, baseY + length * 0.7],
      ];
      line(g, colour, width, beam, true);
      for (const t of ANTLER_TINES) {
        const tineX = baseX - length * 0.7 * t * t;
        const tineY = baseY + length * 0.7 * t;
        line(g, colour, width, [
          [tineX, tineY],
          [tineX + length * 0.12, tineY + length * 0.38],
        ]);
      }
    });
  }
}

/**
 * A goat's beard: a small wedge under the chin of a horned animal with a muzzle.
 * @param {MountPaint} paint
 */
export function paintBeard(paint) {
  const { g, genome, head, colours } = paint;
  if (!(genome.horns > BEARD_HORNS && genome.head === 'muzzle')) return;
  poly(g, tone(colours.head, -0.2), [
    [head.tipX - 1.6, head.tipY - head.size * 0.4],
    [head.tipX - 0.4, head.tipY - head.size * 0.4 - 3.2],
    [head.tipX + 0.6, head.tipY - head.size * 0.3],
  ]);
}

/**
 * A trunk: it hangs from the face, curls forward at the tip and sways at a run.
 * @param {MountPaint} paint
 */
export function paintTrunk(paint) {
  const { g, genome, head, colours } = paint;
  if (!(genome.trunk > MIN_TRUNK)) return;
  const length = 4 + genome.trunk * 14;
  const sway = paint.running ? paint.sway * 1.5 : 0;
  const baseX = head.tipX - 1.4;
  const baseY = head.y - head.size * 0.2;
  const end = Math.max(1.6, baseY - length);
  const width = 2.2 + genome.trunk * 1.8;
  chain(
    g,
    [
      [baseX - 0.5, baseY, width + 2],
      [baseX + 1.2 + sway * 0.4, (baseY + end) / 2, width],
      [baseX + 0.8 + sway, end + 1.5, width * 0.75],
      [baseX + 3.4 + sway, end + 0.8, width * 0.6],
    ],
    colours.head,
  );
}

/**
 * A tusk curving forward from the mouth.
 * @param {MountPaint} paint
 */
export function paintTusk(paint) {
  const { g, genome, head, is } = paint;
  if (!(genome.tusk > MIN_TUSK)) return;
  const length = 2.5 + genome.tusk * 4.5;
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
  const { g, genome, head } = paint;
  if (!(genome.nose > MIN_NOSE)) return;
  const length = 2.5 + genome.nose * 6;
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
  const size = paint.is.bird ? 1 + paint.genome.wing * 0.5 : 1;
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

/** A rabbit's pale puff. @param {MountPaint} paint @param {TailRoot} root */
function puffTail(paint, { x, y }) {
  disc(paint.g, tone(paint.colours.coat, 0.55), x - 0.8, y + 1.5, 2.6);
}

/** A croc's or a kangaroo's: the body itself tapering away to a point on the ground. @param {MountPaint} paint @param {TailRoot} root */
function thickTail(paint, { swing }) {
  const { g, genome, geo, halfLength, colours } = paint;
  const [baseX, baseY] = torsoPoint(paint, -0.7, 0);
  const radius = geo.rb * 0.62;
  const endX = Math.min(baseX, -halfLength) - geo.rb - 7 - genome.len * 4;
  const path = [
    [baseX, baseY, radius],
    [(baseX + endX) / 2 - 1, Math.max(2.4, baseY * 0.42), 2.4 + genome.bulk],
    [endX, 1.4 + swing * 0.3, 1.1],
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

/** A long tail that hangs clear of the rump, with a tuft; a cat has its own. @param {MountPaint} paint @param {TailRoot} root */
function longTail(paint, root) {
  if (paint.is.cat) {
    catTail(paint, root);
    return;
  }
  const { x, y, swing } = root;
  const { geo, colours } = paint;
  const endY = Math.max(2.5, y - geo.rb * 1.5 - 2);
  const path = [
    [x + 2, y + 1.5, 1.1],
    [x - 2.8, y + 0.3, 0.9],
    [x - 3.6 - swing, endY + 1.5, 0.9],
  ];
  onBoth(paint, (g) => {
    sweep(g, path, colours.shade);
    disc(g, colours.dark, x - 3.6 - swing, endY, 1.5);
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

/**
 * The tail, behind the body. A slug has none: its tail is its body.
 * @param {MountPaint} paint
 */
export function paintTail(paint) {
  if (paint.geo.slug) return;
  const [x, y] = torsoPoint(paint, -0.93, 0.3);
  const swing = paint.running ? paint.sway * 1.5 : 0;
  TAILS[paint.genome.tail]?.(paint, { x, y, swing });
}

// ---------------------------------------------------------------- on the body

/** Where the skin of a bat's wing ends between the fingers: the finger tips, in wing lengths from the shoulder. */
const BAT_FINGERS = [
  [-0.9, 1.15],
  [-1.45, 0.5],
  [-1.25, -0.15],
];

/**
 * A bat's wing, held up and back: an arm to the wrist, three long fingers, and the skin between them cut in
 * deep scallops. Painted twice: the far wing in one dark colour, then the near one with its bones (`rib`).
 * @param {MountPaint} paint
 * @param {number} dx
 * @param {number} dy
 * @param {string} colour
 * @param {string} [rib]
 */
export function paintBatWing(paint, dx, dy, colour, rib) {
  const { g, genome, is } = paint;
  if (!is.bat) return;
  const [shoulderX0, shoulderY0] = backPoint(paint, 0.25);
  const shoulderX = shoulderX0 + dx;
  const shoulderY = shoulderY0 - 1.5 + dy;
  const length = 8 + genome.wing * 6;
  const flap = paint.running ? paint.sway * 2.5 : 0;
  /**
   * A point of the wing in wing lengths from the shoulder; the further out, the more it flaps.
   * @param {number} a
   * @param {number} b
   */
  const at = (a, b) => [shoulderX + a * length, shoulderY + b * length + flap * Math.min(1, -a * 1.2)];
  const wrist = at(-0.2, 0.75);
  poly(g, colour, [
    [shoulderX + 1.5, shoulderY],
    wrist,
    at(-0.9, 1.15),
    at(-0.62, 0.62),
    at(-1.45, 0.5),
    at(-0.72, 0.3),
    at(-1.25, -0.15),
    at(-0.45, 0.14),
    [shoulderX - 3.5, shoulderY - 2.5],
  ]);
  if (rib) {
    for (const [a, b] of BAT_FINGERS) line(g, rib, 1, [wrist, at(a, b)]);
    line(g, rib, 1.5, [[shoulderX + 1, shoulderY], wrist]);
  }
}

/**
 * A feathered wing folded along the body, in two tones.
 * @param {MountPaint} paint
 */
export function paintFoldedWing(paint) {
  const { g, genome, geo, is, cy, halfLength, colours } = paint;
  if (!(genome.wing > MIN_WING) || is.bat) return;
  const size = genome.wing;
  /** @param {number} dy @param {string} colour */
  const feather = (dy, colour) => {
    poly(g, colour, [
      [geo.hl * 0.45, cy + geo.rb * 0.5 + dy],
      [-halfLength * 0.75 - size * 3, cy + geo.rb * 0.25 + size * 1.5 + dy],
      [-geo.hl * 0.5, cy - geo.rb * 0.35 + dy],
      [geo.hl * 0.35, cy - geo.rb * 0.15 + dy],
    ]);
  };
  feather(-1, tone(colours.coat, -0.4));
  feather(0, tone(colours.coat, -0.16));
}

/**
 * Quills: they follow the line of the back and lean toward the tail.
 * @param {MountPaint} paint
 */
export function paintSpikes(paint) {
  const { g, genome, geo, colours } = paint;
  if (!(genome.spike > MIN_SPIKE) || geo.slug) return;
  const count = 5 + Math.round(genome.len * 4 + genome.spike * 4);
  const height = 1.5 + genome.spike * 4.5;
  const from = -0.98;
  const to = genome.neck > MIN_NECK ? 0.5 : 0.62;
  for (let i = 0; i < count; i++) {
    const u = from + (i / (count - 1)) * (to - from);
    const [x, y] = backPoint(paint, u);
    // taller in the middle of the back, and leaning further back toward the rump
    const size = height * (0.75 + 0.25 * Math.sin((i / (count - 1)) * Math.PI));
    const lean = -0.5 - Math.max(0, -u) * 0.9;
    poly(g, i % 2 ? colours.dark : tone(colours.coat, -0.62), [
      [x - 1.6, y - 1.2],
      [x + lean * size * 0.7, y + size * (0.9 - Math.max(0, -u - 0.5) * 0.9)],
      [x + 1.6, y - 0.8],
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
  if (!(genome.shell > MIN_SHELL)) return;
  const colour = PALE_SHELL_COLOURS.includes(genome.c2) ? P.coral : genome.c2;
  const dark = tone(colour, -0.4);
  if (geo.slug || genome.head === 'stalk') snailShell(paint, colour, dark);
  else tortoiseShell(paint, colour, dark);
}

/** How far a snail's spiral winds, in radians: one and a half turns. */
const SPIRAL_ANGLE = 9.5;

/** @param {MountPaint} paint @param {string} colour @param {string} dark */
function snailShell(paint, colour, dark) {
  const { g, genome, geo, cy } = paint;
  const radius = 2.5 + genome.shell * 6.3;
  const x = canvasX(-geo.hl * 0.35 - 2.5);
  const y = canvasY(cy + geo.rb * 0.4 + radius * 0.55);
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

/** @param {MountPaint} paint @param {string} colour @param {string} dark */
function tortoiseShell(paint, colour, dark) {
  const { g, genome, geo, cy, halfLength } = paint;
  const radiusX = halfLength * (0.62 + genome.shell * 0.4);
  const radiusY = geo.rb * (0.7 + genome.shell * 0.75);
  const baseY = cy - geo.rb * 0.25;
  const dome = layer(MW, MH);
  dome.fillStyle = colour;
  dome.beginPath();
  dome.ellipse(canvasX(-0.5), canvasY(baseY), radiusX, radiusY, 0, Math.PI, TAU);
  dome.fill();
  dome.fillRect(canvasX(-0.5 - radiusX), canvasY(baseY), radiusX * 2, 1.5);
  // scutes and a highlight, only where the dome already is
  dome.globalCompositeOperation = 'source-atop';
  dome.fillStyle = dark;
  const bottom = Math.round(canvasY(baseY));
  for (let y = bottom - 1; y > 0; y -= 4) {
    dome.fillRect(0, y, MW, 1);
    const stagger = ((bottom - y) / 4) % 2 ? 2 : 0;
    for (let x = stagger; x < MW; x += 5) dome.fillRect(x, y - 3, 1, 3);
  }
  dome.fillStyle = 'rgba(255,244,200,0.3)';
  dome.fillRect(0, 0, MW, Math.round(canvasY(baseY + radiusY * 0.62)));
  g.drawImage(dome.canvas, 0, 0);
}

/**
 * A crab's pincer, held out in front, open.
 * @param {MountPaint} paint
 */
export function paintClaw(paint) {
  const { g, genome, geo, head, colours } = paint;
  if (!(genome.claw > MIN_CLAW)) return;
  const size = 2.5 + genome.claw * 3.5;
  const [armX, armY0] = torsoPoint(paint, 0.8, 0);
  const armY = armY0 - geo.rb * 0.1;
  const x = Math.max(armX, head.x) + 3 + size;
  const y = armY + 2.5 + (paint.running ? paint.sway : 0);
  line(g, colours.shade, 2, [
    [armX - 2, armY],
    [x - size * 0.6, y],
  ]);
  disc(g, colours.coat, x, y, size * 0.7);
  poly(g, colours.coat, [
    [x - size * 0.3, y + size * 0.65],
    [x + size * 1.5, y + size * 1.1],
    [x + size * 0.6, y + 0.3],
  ]);
  poly(g, colours.dark, [
    [x - size * 0.2, y - size * 0.65],
    [x + size * 1.4, y - size * 0.5],
    [x + size * 0.6, y - 0.3],
  ]);
}
