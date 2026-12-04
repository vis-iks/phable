// @ts-check
// The skin: neck, body and head painted into one layer, so that the coat pattern and the shade of the
// underside stay inside the silhouette.
import { hashStr } from '../../shared/joust-model.js';
import { MW, MH, MG, TAU, canvasX, canvasY, chain, layer, sweep } from './canvas.js';
import { bodyPath, tilted, torsoPoint } from './posture.js';
import { MIN_NECK } from './extras.js';
import { paintHead } from './heads.js';

/** @typedef {import('../../shared/joust-types.js').MountPaint} MountPaint */
/** @typedef {import('../../shared/joust-types.js').CoatKind} CoatKind */
/** @typedef {import('../../shared/joust-types.js').Layer} Layer */

/** The plum wash laid over the underside. */
const SHADE = 'rgba(70,30,95,0.2)';
/** How far below the midline the shade of the underside begins, in waist depths: lower on a pale belly. */
const SHADE_LINE = 0.45;
const SHADE_LINE_BELLY = 0.72;
/** Where the pale belly begins, in waist depths below the midline. */
const BELLY_LINE = 0.3;
/** How much thinner a full shell makes the root of the neck. */
const SHELL_NECK = 0.35;
/** A slug is shaded below this height. */
const SLUG_SHADE_HEIGHT = 1.8;

/**
 * A repeatable random number 0..1 for a pixel, so a coat looks the same every time it is painted.
 * @param {number} x
 * @param {number} y
 */
const noise = (x, y) => (hashStr(x + ':' + y) % 100) / 100;

/**
 * The neck: long necks rise first, then reach forward; a bird's is thin and bends back.
 * @param {MountPaint} paint
 * @param {Layer} skin
 */
function paintNeck(paint, skin) {
  const { genome, geo, is, head, bob, colours } = paint;
  if (!(genome.neck > MIN_NECK)) return;
  let root;
  if (geo.slug) root = [geo.nx - 3, geo.ny + bob - 2.5];
  else if (is.bird) root = torsoPoint(paint, 0.6, 0.35);
  else if (is.low) root = torsoPoint(paint, 0.7, 0);
  else root = torsoPoint(paint, 0.62, 0.3);
  const [rootX, rootY] = root;
  // a bird's neck is thin, and so is the stalk a snail carries its head on
  const thin = is.bird || is.slug;
  const bendBack = thin ? 3.5 : 2.2;
  const midX = (rootX + head.x) / 2 - genome.neck * bendBack + head.nod * 0.4;
  const midY = (rootY + head.y) / 2 + genome.neck * 1.5;

  let rootWidth;
  if (thin) rootWidth = 3.4 + genome.bulk * 3;
  else rootWidth = geo.rb * (is.deer ? 1.15 : is.low ? 0.75 : 1.3);
  const headWidth = thin ? 2 + genome.bulk * 1.5 : head.size * (is.deer ? 1.25 : 1.5);
  // a neck that comes out of a shell is thinner
  if (!thin) rootWidth *= 1 - genome.shell * SHELL_NECK;
  const midWidth = rootWidth * 0.35 + headWidth * 0.65 - genome.neck * 0.8;
  chain(
    skin,
    [
      [rootX, rootY, Math.max(thin ? 3 : 4, rootWidth)],
      [midX, midY, Math.max(thin ? 2.2 : 3.6, midWidth)],
      [head.x - 0.3, head.y - 0.5, headWidth],
    ],
    colours.head,
  );
}

/**
 * The torso. A slug is a soft sweep along the ground that ripples as it glides; everything else is the
 * outline of its posture, tilted if it sits up.
 * @param {MountPaint} paint
 * @param {Layer} skin
 */
function paintTorso(paint, skin) {
  const { geo, cy, posture, halfLength, colours } = paint;
  if (!geo.slug) {
    tilted(paint, skin, () => {
      skin.fillStyle = colours.coat;
      bodyPath(skin, posture, halfLength, geo.rb, cy);
      skin.fill();
    });
    return;
  }
  /** @param {number} i  which point along the body */
  const ripple = (i) => (paint.running ? Math.sin(paint.phase * TAU - i * 1.3) * 0.7 : 0);
  sweep(
    skin,
    [
      [-geo.hl - 7, 2.3 + ripple(0), 2.2],
      [-geo.hl * 0.4, cy * 0.9 + ripple(1), geo.rb * 0.75],
      [geo.hl * 0.5, cy + ripple(2), geo.rb * 0.8],
      [geo.nx - 1, cy + 1 + ripple(3), geo.rb * 0.7],
    ],
    colours.coat,
  );
}

// ---------------------------------------------------------------- coat patterns
// Each is painted over the whole layer with 'source-atop', so it only shows where the animal already is.

/** A leopard's: small dark flecks on a loose grid. @param {MountPaint} paint @param {Layer} skin */
function spots(paint, skin) {
  skin.fillStyle = paint.colours.dark;
  for (let x = 2; x < MW; x += 4) {
    for (let y = 1, row = 0; y < MH; y += 3, row++) {
      if (!(canvasY(y) < MG - 2)) continue;
      const stagger = row % 2 ? 2 : 0;
      skin.fillRect(
        x + stagger + Math.round(noise(x, y)),
        y + Math.round(noise(y, x)),
        noise(x, y + 1) > 0.5 ? 2 : 1,
        1 + (noise(x + 1, y) > 0.6 ? 1 : 0),
      );
    }
  }
}

/** A giraffe's: blocks of the second colour, each with two ragged edges. @param {MountPaint} paint @param {Layer} skin */
function patches(paint, skin) {
  skin.fillStyle = paint.genome.c2;
  for (let x = 1; x < MW; x += 5) {
    for (let y = 0, row = 0; y < MH; y += 5, row++) {
      const stagger = row % 2 ? 2 : 0;
      const left = x + stagger + Math.round(noise(x, y) * 1.5);
      const top = y + Math.round(noise(y, x) * 1.5);
      skin.fillRect(left, top, 3, 3);
      skin.fillRect(left + (noise(x, y + 2) > 0.5 ? 3 : -1), top + 1, 1, 2);
      skin.fillRect(left + 1, top + (noise(x + 2, y) > 0.5 ? 3 : -1), 2, 1);
    }
  }
}

/** A zebra's: slanted stripes of the second colour. @param {MountPaint} paint @param {Layer} skin */
function stripes(paint, skin) {
  const slant = MH * 0.18;
  const width = 1.6;
  skin.fillStyle = paint.genome.c2;
  for (let x = -MH; x < MW; x += 4) {
    skin.beginPath();
    skin.moveTo(x, 0);
    skin.lineTo(x + width, 0);
    skin.lineTo(x + width + slant, MH);
    skin.lineTo(x + slant, MH);
    skin.fill();
  }
}

/** A tapir's: one broad band of the second colour round the middle. @param {MountPaint} paint @param {Layer} skin */
function band(paint, skin) {
  if (paint.geo.slug) return;
  skin.fillStyle = paint.genome.c2;
  skin.fillRect(canvasX(-paint.halfLength * 0.62), 0, paint.halfLength * 0.95, MH);
}

/**
 * The patterns laid over the whole animal. A pale belly is part of the underside below; plain and bare have none.
 * @type {Partial<Record<CoatKind, (paint: MountPaint, skin: Layer) => void>>}
 */
const PATTERNS = { spots, patch: patches, stripe: stripes, band };

/**
 * The underside: a pale belly if the coat has one, then shade.
 * @param {MountPaint} paint
 * @param {Layer} skin
 */
function paintUnderside(paint, skin) {
  const { genome, geo, cy, posture } = paint;
  if (geo.slug) {
    skin.fillStyle = SHADE;
    skin.fillRect(0, canvasY(SLUG_SHADE_HEIGHT), MW, MH);
    return;
  }
  const belly = genome.coat === 'belly';
  tilted(paint, skin, () => {
    if (belly) {
      skin.fillStyle = genome.c2;
      skin.fillRect(0, canvasY(cy - geo.rb * posture.waist * BELLY_LINE), MW, MH);
    }
    skin.fillStyle = SHADE;
    skin.fillRect(0, canvasY(cy - geo.rb * posture.waist * (belly ? SHADE_LINE_BELLY : SHADE_LINE)), MW, MH);
  });
}

/**
 * Paint neck, torso, coat and head onto the frame.
 * @param {MountPaint} paint
 */
export function paintSkin(paint) {
  const skin = layer(MW, MH);
  paintNeck(paint, skin);
  paintTorso(paint, skin);
  skin.globalCompositeOperation = 'source-atop';
  PATTERNS[paint.genome.coat]?.(paint, skin);
  paintUnderside(paint, skin);
  skin.globalCompositeOperation = 'source-over';
  paintHead(paint, skin);
  paint.g.drawImage(skin.canvas, 0, 0);
}
