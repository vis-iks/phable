// @ts-check
// The finishing pass for the animals: hard pixels without an ink line. The underside of every shape drops a
// tone, and the rim outside is a darker shade of whatever it touches, so a green frog still reads on grass.
import { INK_RGB } from '../../lib/pixelart.js';

/** @typedef {import('../../shared/joust-types.js').Layer} Layer */

/** A pixel is solid when its alpha is at least this (of 255). */
const SOLID_ALPHA = 110;
/** How far the bottom edge of every shape is mixed toward ink. */
const UNDERSIDE_SHADE = 0.24;

/** How far the rim is mixed toward ink (0 for no rim at all). */
let rimStrength = 0.5;

/**
 * For the contact sheet: how dark the rim around an animal is (0 for none).
 * @param {number} strength
 */
export const setEdge = (strength) => {
  rimStrength = strength;
};

/**
 * Hard pixels the way the animals want them. Whatever is on `thin` (legs, tails, horns) gets no rim, so it
 * stays thin and the daylight between thin parts stays open. Returns the canvas of g.
 * @param {Layer} g
 * @param {Layer | null} thin
 */
export function finish(g, thin) {
  const { width, height } = g.canvas;
  const image = g.getImageData(0, 0, width, height);
  const data = image.data;
  const count = width * height;

  // every pixel becomes either solid or empty
  const solid = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    if (data[i * 4 + 3] >= SOLID_ALPHA) {
      solid[i] = 1;
      data[i * 4 + 3] = 255;
    } else {
      data[i * 4 + 3] = 0;
    }
  }

  /**
   * Make pixel i the colour of pixel j mixed toward ink by `amount`, and opaque.
   * @param {number} i
   * @param {number} j
   * @param {number} amount
   */
  const mixToInk = (i, j, amount) => {
    for (let c = 0; c < 3; c++) {
      data[i * 4 + c] = Math.round(data[j * 4 + c] + (INK_RGB[c] - data[j * 4 + c]) * amount);
    }
    data[i * 4 + 3] = 255;
  };
  /**
   * How many of the four neighbours of pixel i at (x, y) are solid.
   * @param {number} i
   * @param {number} x
   * @param {number} y
   */
  const solidNeighbours = (i, x, y) =>
    (x > 0 && solid[i - 1] ? 1 : 0) +
    (x < width - 1 && solid[i + 1] ? 1 : 0) +
    (y > 0 && solid[i - width] ? 1 : 0) +
    (y < height - 1 && solid[i + width] ? 1 : 0);

  // clean the edge the way a pixel artist would: fill one-pixel notches, then take off one-pixel spurs
  const notches = [];
  const spurs = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const neighbours = solidNeighbours(i, x, y);
      if (!solid[i] && neighbours >= 3) notches.push(i);
      else if (solid[i] && neighbours === 0) spurs.push(i);
    }
  }
  for (const i of notches) {
    // take the colour of the solid neighbour in the same row: three of the four neighbours are solid, so the
    // left or the right one is. At the edge of the canvas there is no neighbour on that side.
    const x = i % width;
    const from = x > 0 && solid[i - 1] ? i - 1 : i + 1;
    for (let c = 0; c < 4; c++) data[i * 4 + c] = data[from * 4 + c];
    solid[i] = 1;
  }
  for (const i of spurs) {
    solid[i] = 0;
    data[i * 4 + 3] = 0;
  }

  // the underside of every shape drops a tone
  for (let y = height - 2; y >= 0; y--) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (solid[i] && !solid[i + width]) mixToInk(i, i, UNDERSIDE_SHADE);
    }
  }

  // the rim: every empty pixel that touches the animal takes a darker shade of the pixel it touches
  if (rimStrength) {
    const thinData = thin ? thin.getImageData(0, 0, width, height).data : null;
    /**
     * Whether pixel i casts a rim: solid, and not part of something thin.
     * @param {number} i
     */
    const rims = (i) => solid[i] && !(thinData && thinData[i * 4 + 3] >= SOLID_ALPHA);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        if (solid[i]) continue;
        let from = -1;
        if (y > 0 && rims(i - width)) from = i - width;
        else if (x > 0 && rims(i - 1)) from = i - 1;
        else if (x < width - 1 && rims(i + 1)) from = i + 1;
        else if (y < height - 1 && rims(i + width)) from = i + width;
        if (from >= 0) mixToInk(i, from, rimStrength);
      }
    }
  }

  g.putImageData(image, 0, 0);
  return g.canvas;
}
