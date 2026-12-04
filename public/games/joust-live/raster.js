// @ts-check
// Hard pixels for the live parts of a mount. The baked animals are drawn soft and snapped to pixels once; the
// live parts are redrawn every frame, so they are put down as whole pixels straight away, into the bytes of
// an ImageData: no soft edges, nothing to read back. The finishing pass is the one the painter uses
// (joust-art/finish.js): the underside of every shape drops a tone, and the rim is a darker shade of whatever
// it touches.
import { INK_RGB } from '../../lib/pixelart.js';

/** @typedef {import('../../shared/joust-types.js').Pixel} Pixel */

/**
 * What a pixel of the bitmap is: empty (0), or solid, and then perhaps rimmed, perhaps behind the body, and
 * perhaps edged: rimmed also where it lies over the body.
 */
export const SOLID = 1;
export const RIMMED = 2;
export const BEHIND = 4;
export const EDGED = 8;

/** Shapes narrower than this are put down as squares, wider ones as discs. */
const DISC_FROM = 2.5;
/** A line is put down as dots this far apart, in pixels. */
const DOT_SPACING = 0.5;
/** How far the bottom edge of every shape, and the rim, are mixed toward ink (as in joust-art/finish.js). */
const UNDERSIDE_SHADE = 0.24;
const RIM_SHADE = 0.5;
const OPAQUE = 0xff000000;

/**
 * A colour, "#rrggbb" or "rgb(r,g,b)" (what tone() in lib/creature.js gives), as one number, the way the
 * bytes of an ImageData read as a 32-bit word (alpha, blue, green, red: every phone is little-endian).
 * @param {string} colour
 */
export function pack(colour) {
  let channels;
  if (colour.startsWith('#')) {
    const value = parseInt(colour.slice(1, 7), 16);
    channels = [value >> 16, (value >> 8) & 0xff, value & 0xff];
  } else {
    channels = (colour.match(/\d+/g) || []).map(Number);
  }
  const [red = 0, green = 0, blue = 0] = channels;
  return (OPAQUE | (blue << 16) | (green << 8) | red) >>> 0;
}

/**
 * A packed colour mixed toward ink by `amount`.
 * @param {number} colour
 * @param {number} amount
 */
function towardInk(colour, amount) {
  let mixed = OPAQUE;
  for (let channel = 0; channel < 3; channel++) {
    const value = (colour >> (channel * 8)) & 0xff;
    mixed |= Math.round(value + (INK_RGB[channel] - value) * amount) << (channel * 8);
  }
  return mixed >>> 0;
}

/** A small picture of whole pixels. */
export class Bitmap {
  /**
   * @param {number} width
   * @param {number} height
   * @param {Uint8ClampedArray} [bytes]  the RGBA bytes to draw into (those of an ImageData); its own if left out
   */
  constructor(width, height, bytes = new Uint8ClampedArray(width * height * 4)) {
    this.width = width;
    this.height = height;
    /** The colour of every pixel, packed (see pack()). */
    this.pixels = new Uint32Array(bytes.buffer, bytes.byteOffset, width * height);
    /** What every pixel is: 0 for empty, else SOLID with RIMMED and BEHIND added as they apply. */
    this.tags = new Uint8Array(width * height);
  }

  /** Wipe it. */
  clear() {
    this.pixels.fill(0);
    this.tags.fill(0);
  }

  /**
   * Fill a row of pixels from x0 up to (not including) x1.
   * @param {number} y
   * @param {number} x0
   * @param {number} x1
   * @param {number} colour  packed
   * @param {number} tag
   */
  span(y, x0, x1, colour, tag) {
    if (y < 0 || y >= this.height) return;
    const from = Math.max(0, x0);
    const to = Math.min(this.width, x1);
    for (let i = y * this.width + from; i < y * this.width + to; i++) {
      this.pixels[i] = colour;
      this.tags[i] = tag;
    }
  }

  /**
   * A dot centred on (x, y): a square when it is small, a disc when it is bigger.
   * @param {number} x
   * @param {number} y
   * @param {number} size  its width
   * @param {number} colour  packed
   * @param {number} tag
   */
  dot(x, y, size, colour, tag) {
    if (size < DISC_FROM) {
      const side = Math.max(1, Math.round(size));
      const left = Math.round(x - side / 2);
      const top = Math.round(y - side / 2);
      for (let row = top; row < top + side; row++) this.span(row, left, left + side, colour, tag);
      return;
    }
    const radius = size / 2;
    for (let row = Math.floor(y - radius); row <= Math.floor(y + radius); row++) {
      // half the width of the disc at the middle of this row
      const dy = row + 0.5 - y;
      const reach = radius * radius - dy * dy;
      if (reach <= 0) continue;
      const half = Math.sqrt(reach);
      this.span(row, Math.round(x - half), Math.round(x + half), colour, tag);
    }
  }

  /**
   * A line through points, as a row of dots; its width runs from width0 at the first point to width1 at the last.
   * @param {Pixel[]} points
   * @param {number} width0
   * @param {number} width1
   * @param {number} colour  packed
   * @param {number} tag
   */
  line(points, width0, width1, colour, tag) {
    let total = 0;
    for (let i = 1; i < points.length; i++) {
      total += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
    }
    if (!total) {
      this.dot(points[0][0], points[0][1], width0, colour, tag);
      return;
    }
    let done = 0;
    for (let i = 1; i < points.length; i++) {
      const [x0, y0] = points[i - 1];
      const [x1, y1] = points[i];
      const length = Math.hypot(x1 - x0, y1 - y0);
      const dots = Math.max(1, Math.ceil(length / DOT_SPACING));
      for (let k = 0; k <= dots; k++) {
        const t = k / dots;
        const along = (done + length * t) / total;
        this.dot(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, width0 + (width1 - width0) * along, colour, tag);
      }
      done += length;
    }
  }

  /**
   * A filled polygon: every pixel whose middle is inside it.
   * @param {Pixel[]} points
   * @param {number} colour  packed
   * @param {number} tag
   */
  fill(points, colour, tag) {
    const ys = points.map((point) => point[1]);
    const top = Math.max(0, Math.round(Math.min(...ys)));
    const bottom = Math.min(this.height, Math.round(Math.max(...ys)));
    for (let row = top; row < bottom; row++) {
      const y = row + 0.5;
      /** @type {number[]} */
      const crossings = [];
      for (let i = 0; i < points.length; i++) {
        const [x0, y0] = points[i];
        const [x1, y1] = points[(i + 1) % points.length];
        if (y0 <= y === y1 <= y) continue;
        crossings.push(x0 + ((y - y0) / (y1 - y0)) * (x1 - x0));
      }
      crossings.sort((a, b) => a - b);
      for (let i = 0; i + 1 < crossings.length; i += 2) {
        this.span(row, Math.round(crossings[i]), Math.round(crossings[i + 1]), colour, tag);
      }
    }
  }

  /**
   * The finishing pass. Parts behind the body are cut away where the body is (`mask`: 1 where the baked frame
   * is solid). Then the bottom edge of every shape drops a tone, and every empty pixel outside the body that
   * touches a rimmed pixel takes a darker shade of it; so does an empty pixel over the body that touches an
   * edged pixel, which is what sets a trunk off against the leg behind it.
   * @param {Uint8Array | null} [mask]
   */
  finish(mask = null) {
    const { width, height, pixels, tags } = this;
    const count = width * height;
    if (mask) {
      for (let i = 0; i < count; i++) {
        if (mask[i] && tags[i] & BEHIND) {
          tags[i] = 0;
          pixels[i] = 0;
        }
      }
    }
    for (let i = 0; i < count - width; i++) {
      if (tags[i] && !tags[i + width]) pixels[i] = towardInk(pixels[i], UNDERSIDE_SHADE);
    }
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        if (tags[i]) continue;
        // over the body only edged pixels cast a rim, elsewhere every rimmed pixel does
        const casting = mask && mask[i] ? EDGED : RIMMED;
        /** Whether pixel j casts a rim on this one. @param {number} j */
        const rims = (j) => (tags[j] & casting) !== 0;
        let from = -1;
        if (y > 0 && rims(i - width)) from = i - width;
        else if (x > 0 && rims(i - 1)) from = i - 1;
        else if (x < width - 1 && rims(i + 1)) from = i + 1;
        else if (y < height - 1 && rims(i + width)) from = i + width;
        if (from >= 0) pixels[i] = towardInk(pixels[from], RIM_SHADE);
      }
    }
  }
}
