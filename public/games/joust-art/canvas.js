// @ts-check
// The drawing board of the Tiny Joust painter: canvas sizes, shared colours and the handful of primitives
// everything is drawn with. Shapes are drawn soft at one canvas pixel per art pixel and snapped to hard pixels
// afterwards. Throughout the painter `g` is a 2D canvas context ("graphics").
import { snapOutline } from '../../lib/pixelart.js';
import { P } from '../../shared/palette.js';

/** @typedef {import('../../shared/joust-types.js').Layer} Layer */
/** @typedef {import('../../shared/joust-types.js').TextureHost} TextureHost */

/** Width of the mount canvas, in art pixels. */
export const MW = 88;
/** Height of the mount canvas. */
export const MH = 74;
/** The ground line of the mount canvas: the row the feet stand on. */
export const MG = 67;

/** A whole turn, in radians. */
export const TAU = 2 * Math.PI;
/** End angle for a whole circle. Anything past 2 pi will do; it stays 7 so the pixels stay what they were. */
export const FULL_CIRCLE = 7;

/** Colours every part of the art shares: outline ink, eye white, horn, metal, wood and trim. */
export const INK = P.ink;
export const WHITE = '#ffffff';
export const BONE = '#f6e3c0';
export const BONE_DARK = '#c9a688';
export const STEEL = '#cfd6e4';
/** Machine parts: steel in shade, the dark of bolts and panel lines, tyres, and a lamp. */
export const STEEL_DARK = '#8a93a8';
export const BOLT = '#4d5468';
export const TYRE = '#3e3454';
export const LAMP = '#ff5c5c';
export const FLAME = '#ffa53c';
export const FLAME_CORE = '#ffe9a0';
export const WOOD = P.brown;
export const GOLD = '#ffd84d';

/**
 * A new transparent canvas to draw on, cheap to read back.
 * @param {number} width
 * @param {number} height
 */
export function layer(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  if (!g) throw new Error('Tiny Joust art needs a 2D canvas');
  g.lineCap = 'round';
  g.lineJoin = 'round';
  return g;
}

/**
 * Snap a layer to hard pixels with an ink outline (knight and props). Returns its canvas.
 * @param {Layer} g
 */
export function snapInk(g) {
  const { width, height } = g.canvas;
  const image = g.getImageData(0, 0, width, height);
  snapOutline(image.data, width, height);
  g.putImageData(image, 0, 0);
  return g.canvas;
}

/**
 * A sprite sheet of `frames` frames side by side, registered under `key` (made once, then reused by key).
 * paintFrame(g, index) draws one frame on a fresh layer and returns the finished canvas.
 * @param {TextureHost} scene
 * @param {string} key
 * @param {number} width
 * @param {number} height
 * @param {number} frames
 * @param {(g: Layer, index: number) => HTMLCanvasElement} paintFrame
 */
export function sheet(scene, key, width, height, frames, paintFrame) {
  if (scene.textures.exists(key)) return key;
  const canvas = document.createElement('canvas');
  canvas.width = width * frames;
  canvas.height = height;
  const out = canvas.getContext('2d');
  if (!out) throw new Error('Tiny Joust art needs a 2D canvas');
  for (let i = 0; i < frames; i++) {
    const g = layer(width, height);
    out.drawImage(paintFrame(g, i), i * width, 0);
  }
  const texture = scene.textures.addCanvas(key, canvas);
  if (!texture) throw new Error(`Tiny Joust art: could not add the texture ${key}`);
  for (let i = 0; i < frames; i++) texture.add(i, 0, i * width, 0, width, height);
  return key;
}

/**
 * The same, for art that only needs the ink outline: paint(g, index) just draws.
 * @param {TextureHost} scene
 * @param {string} key
 * @param {number} width
 * @param {number} height
 * @param {number} frames
 * @param {(g: Layer, index: number) => void} paint
 */
export function inkedSheet(scene, key, width, height, frames, paint) {
  return sheet(scene, key, width, height, frames, (g, index) => {
    paint(g, index);
    return snapInk(g);
  });
}

// ---------------------------------------------------------------- mount coordinates
// The animals are drawn in their own coordinates: x forward from the middle of the canvas, y up from the ground.

/**
 * Mount x to canvas x.
 * @param {number} x
 */
export const canvasX = (x) => MW / 2 + x;
/**
 * Mount y (up from the ground) to canvas y (down from the top).
 * @param {number} y
 */
export const canvasY = (y) => MG - y;

/**
 * A filled polygon through [x, y] points in mount coordinates.
 * @param {Layer} g
 * @param {string} colour
 * @param {number[][]} points
 */
export function poly(g, colour, points) {
  g.fillStyle = colour;
  g.beginPath();
  g.moveTo(canvasX(points[0][0]), canvasY(points[0][1]));
  for (let i = 1; i < points.length; i++) g.lineTo(canvasX(points[i][0]), canvasY(points[i][1]));
  g.fill();
}

/**
 * Turn a constant outline, written as a flat list [x0, y0, x1, y1, ...], into [x, y] points with `place`.
 * @param {number[]} outline
 * @param {(x: number, y: number) => number[]} place
 */
export function outlinePoints(outline, place) {
  const points = [];
  for (let i = 0; i < outline.length; i += 2) points.push(place(outline[i], outline[i + 1]));
  return points;
}

/**
 * A polygon whose outline is given around a centre in units of `size` (x forward, y up), as a flat list.
 * @param {Layer} g
 * @param {string} colour
 * @param {number} cx
 * @param {number} cy
 * @param {number} size
 * @param {number[]} outline
 */
export function shape(g, colour, cx, cy, size, outline) {
  poly(
    g,
    colour,
    outlinePoints(outline, (x, y) => [cx + x * size, cy + y * size]),
  );
}

/**
 * A filled circle, or an ellipse when ry is given.
 * @param {Layer} g
 * @param {string} colour
 * @param {number} x
 * @param {number} y
 * @param {number} r
 * @param {number} [ry]
 */
export function disc(g, colour, x, y, r, ry = r) {
  g.fillStyle = colour;
  g.beginPath();
  g.ellipse(canvasX(x), canvasY(y), r, ry, 0, 0, FULL_CIRCLE);
  g.fill();
}

/**
 * A crisp block of art pixels: (x, y) is its top left in mount coordinates.
 * @param {Layer} g
 * @param {number} x
 * @param {number} y
 * @param {number} width
 * @param {number} height
 * @param {string} colour
 */
export function px(g, x, y, width, height, colour) {
  g.fillStyle = colour;
  g.fillRect(Math.round(canvasX(x)), Math.round(canvasY(y)), width, height);
}

/**
 * A stroked line through [x, y] points. With `curved` there are three points and the middle one is the
 * control point of a curve.
 * @param {Layer} g
 * @param {string} colour
 * @param {number} width
 * @param {number[][]} points
 * @param {boolean} [curved]
 */
export function line(g, colour, width, points, curved = false) {
  g.strokeStyle = colour;
  g.lineWidth = width;
  g.beginPath();
  g.moveTo(canvasX(points[0][0]), canvasY(points[0][1]));
  if (curved) {
    const [, control, end] = points;
    g.quadraticCurveTo(canvasX(control[0]), canvasY(control[1]), canvasX(end[0]), canvasY(end[1]));
  } else {
    for (let i = 1; i < points.length; i++) g.lineTo(canvasX(points[i][0]), canvasY(points[i][1]));
  }
  g.stroke();
}

/** How many circles sweep() lays between two points of its path, as a step from 0 to 1. */
const SWEEP_STEP = 0.1;

/**
 * Circles swept along a path of [x, y, radius] points: lumpy, soft things like a slug's body or a thick tail.
 * @param {Layer} g
 * @param {number[][]} points
 * @param {string} colour
 */
export function sweep(g, points, colour) {
  g.fillStyle = colour;
  for (let i = 0; i < points.length - 1; i++) {
    const from = points[i];
    const to = points[i + 1];
    for (let t = 0; t <= 1.001; t += SWEEP_STEP) {
      g.beginPath();
      g.arc(
        canvasX(from[0] + (to[0] - from[0]) * t),
        canvasY(from[1] + (to[1] - from[1]) * t),
        from[2] + (to[2] - from[2]) * t,
        0,
        FULL_CIRCLE,
      );
      g.fill();
    }
  }
}

/**
 * Straight-sided limbs: trapezoids between [x, y, width] points, with a small disc on each joint.
 * This is what keeps the animals from going soft.
 * @param {Layer} g
 * @param {number[][]} points
 * @param {string} colour
 */
export function chain(g, points, colour) {
  g.fillStyle = colour;
  for (let i = 0; i < points.length - 1; i++) {
    const [x1, y1, w1] = points[i];
    const [x2, y2, w2] = points[i + 1];
    const length = Math.hypot(x2 - x1, y2 - y1) || 1;
    // half a unit across the limb
    const nx = -(y2 - y1) / length / 2;
    const ny = (x2 - x1) / length / 2;
    g.beginPath();
    g.moveTo(canvasX(x1 + nx * w1), canvasY(y1 + ny * w1));
    g.lineTo(canvasX(x2 + nx * w2), canvasY(y2 + ny * w2));
    g.lineTo(canvasX(x2 - nx * w2), canvasY(y2 - ny * w2));
    g.lineTo(canvasX(x1 - nx * w1), canvasY(y1 - ny * w1));
    g.fill();
    if (i > 0) {
      g.beginPath();
      g.arc(canvasX(x1), canvasY(y1), w1 / 2, 0, FULL_CIRCLE);
      g.fill();
    }
  }
}

/**
 * A small dark eye with one light pixel when it is `big`, the way the big cats have it.
 * `bug` is the frog's and the snail's white ball with a pupil.
 * @param {Layer} g
 * @param {number} x
 * @param {number} y
 * @param {boolean} big
 * @param {boolean} [bug]
 */
export function eye(g, x, y, big, bug = false) {
  const ix = Math.round(canvasX(x));
  const iy = Math.round(canvasY(y));
  if (bug) {
    g.fillStyle = '#fff6e6';
    g.fillRect(ix - 1, iy - 1, 3, 3);
    g.fillStyle = INK;
    g.fillRect(ix, iy, 2, 2);
    return;
  }
  g.fillStyle = INK;
  g.fillRect(ix, iy, big ? 2 : 1, 2);
  if (big) {
    g.fillStyle = WHITE;
    g.fillRect(ix, iy, 1, 1);
  }
}

// ---------------------------------------------------------------- canvas coordinates
// The knight and the props are drawn straight in canvas pixels.

/**
 * A filled rectangle in canvas pixels.
 * @param {Layer} g
 * @param {string} colour
 * @param {number} x
 * @param {number} y
 * @param {number} width
 * @param {number} height
 */
export function rect(g, colour, x, y, width, height) {
  g.fillStyle = colour;
  g.fillRect(x, y, width, height);
}

/**
 * A filled polygon from a flat list [x0, y0, x1, y1, ...] in canvas pixels.
 * @param {Layer} g
 * @param {string} colour
 * @param {number[]} points
 */
export function fillPath(g, colour, points) {
  g.fillStyle = colour;
  g.beginPath();
  g.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) g.lineTo(points[i], points[i + 1]);
  g.fill();
}
