// @ts-check
// The things around mount and knight: banner, saddle, lance, the tilt fence and the pennants at its ends.
import { tone } from '../../lib/creature.js';
import { P } from '../../shared/palette.js';
import { PX, LANCE } from '../../shared/joust-model.js';
import { FULL_CIRCLE, STEEL, WOOD, fillPath, inkedSheet, rect } from './canvas.js';

/** @typedef {import('../../shared/joust-types.js').TextureHost} TextureHost */

// ---------------------------------------------------------------- banner
/** Width and height of the banner canvas. */
export const BW = 20;
export const BH = 42;
/** The pole stands at x = B_OX, its foot at the bottom edge. */
export const B_OX = 17;
/** Frames of waving. */
export const B_FRAMES = 4;

/** The flag is this many columns long, and the swallow tail is cut into the columns past TAIL_FROM. */
const FLAG_LENGTH = 15;
const TAIL_FROM = 10;

/**
 * The banner: a tall pole with a swallow-tailed flag in the player's colours, four frames of waving. The flag
 * trails behind the knight, above his plume. Returns the texture key.
 * @param {TextureHost} scene
 * @param {string} color
 * @param {string} accent
 */
export function bannerTexture(scene, color, accent) {
  return inkedSheet(scene, `jb2_${color}${accent}`, BW, BH, B_FRAMES, (g, frame) => {
    // the flag, one column at a time; x counts away from the pole
    for (let x = 0; x < FLAG_LENGTH; x++) {
      const wave = Math.round(Math.sin(x * 0.55 - (frame / B_FRAMES) * 2 * Math.PI) * (0.4 + x * 0.12));
      const cut = x > TAIL_FROM ? x - TAIL_FROM : 0;
      const column = B_OX - 2 - x;
      g.fillStyle = color;
      g.fillRect(column, 3 + wave, 1, 5 - cut);
      g.fillRect(column, 8 + wave + cut, 1, 5 - cut);
      g.fillStyle = accent;
      g.fillRect(column, 7 + wave, 1, 2 - Math.min(2, cut));
    }
    rect(g, P.cream, B_OX - 1, 2, 2, BH - 2);
    rect(g, P.yellow, B_OX - 2, 0, 4, 3);
  });
}

// ---------------------------------------------------------------- saddle
/** Width and height of the saddle canvas. */
export const SDW = 22;
export const SDH = 16;
/** (SD_OX, SD_OY) is where the saddle rests on the mount's back. */
export const SD_OX = 11;
export const SD_OY = 4;

/**
 * The saddle: a blanket in the player's colour with a cream hem and tassels, a leather seat with pommel and
 * cantle, a stirrup. Returns the texture key.
 * @param {TextureHost} scene
 * @param {string} color
 * @param {string} accent
 */
export function saddleTexture(scene, color, accent) {
  return inkedSheet(scene, `js2_${color}${accent}`, SDW, SDH, 1, (g) => {
    // blanket, hem and tassels
    g.fillStyle = color;
    g.beginPath();
    g.roundRect(5, 3.5, 12, 5.5, 2);
    g.fill();
    rect(g, P.cream, 5, 7.2, 12, 1.2);
    for (let x = 6.5; x < 16; x += 3.4) fillPath(g, accent, [x, 9, x + 2.2, 9, x + 1.1, 11]);
    // seat, cantle and pommel
    g.fillStyle = WOOD;
    g.beginPath();
    g.ellipse(11, 3.6, 6.4, 2.3, 0, 0, FULL_CIRCLE);
    g.fill();
    g.beginPath();
    g.arc(16.4, 2.6, 1.9, 0, FULL_CIRCLE);
    g.fill();
    g.beginPath();
    g.arc(5.4, 2.4, 2.1, 0, FULL_CIRCLE);
    g.fill();
    rect(g, tone(WOOD, 0.3), 8, 2.4, 5, 1);
    // stirrup
    g.strokeStyle = P.plum;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(12.5, 5.5);
    g.lineTo(12.5, 9.5);
    g.stroke();
    rect(g, STEEL, 11, 9.2, 3.4, 2);
  });
}

// ---------------------------------------------------------------- lance
/** Width and height of the lance canvas. */
export const LW = 48;
export const LH = 11;
/** (L_OX, L_OY) is the grip. The tip is LANCE track units from it. */
export const L_OX = 6;
export const L_OY = 5.5;

/** Where the shaft starts, where the guard ends and the shaft begins to taper, and where a broken lance ends. */
const SHAFT_START = 3;
const TAPER_FROM = 12;
const BROKEN_END = 19;
const SHAFT_WIDTH = 2.6;
/** How the splinters of a broken lance stick out: [extra length, height on the shaft]. */
const SPLINTERS = [
  [0, -1.5],
  [2, 0.5],
  [0.5, 1.6],
];

/**
 * The lance, frame 0 whole and frame 1 broken: a barber-pole shaft in the player's colour, a steel guard and
 * tip. Returns the texture key.
 * @param {TextureHost} scene
 * @param {string} color
 */
export function lanceTexture(scene, color) {
  return inkedSheet(scene, 'jl_' + color, LW, LH, 2, (g, frame) => {
    const broken = frame === 1;
    const end = broken ? BROKEN_END : L_OX + LANCE * PX - 3;
    for (let x = SHAFT_START; x < end; x += 1) {
      g.fillStyle = Math.floor((x + 1) / 3.5) % 2 ? color : P.cream;
      const width = x < TAPER_FROM ? SHAFT_WIDTH : SHAFT_WIDTH - ((x - TAPER_FROM) / 34) * 1.1;
      g.fillRect(x, L_OY - width / 2, 1.05, width);
    }
    // grip and guard
    rect(g, P.plum, 3, L_OY - 1.5, 4.5, 3);
    fillPath(g, STEEL, [8, L_OY - 3.6, 12.5, L_OY - 1.3, 12.5, L_OY + 1.3, 8, L_OY + 3.6]);
    if (broken) {
      for (const [extra, dy] of SPLINTERS) {
        fillPath(g, P.cream, [end, L_OY + dy - 0.8, end + 2.5 + extra, L_OY + dy, end, L_OY + dy + 0.8]);
      }
    } else {
      fillPath(g, STEEL, [end, L_OY - 1.4, end + 4.5, L_OY, end, L_OY + 1.4]);
    }
  });
}

// ---------------------------------------------------------------- tilt and pennant
/** Width and height of one tile of the tilt. Its bottom edge is the ground. */
export const TILT_W = 48;
export const TILT_H = 16;

const BUNTING = [P.pink, P.yellow, P.sky, P.cream, P.coral, P.lilac];

/**
 * The tilt: a wooden rail on posts with bunting, as a tile that repeats along the lane. Returns the texture key.
 * @param {TextureHost} scene
 */
export function tiltTexture(scene) {
  return inkedSheet(scene, 'j_tilt', TILT_W, TILT_H, 1, (g) => {
    const post = tone(WOOD, -0.25);
    rect(g, post, 4, 5, 3, 11);
    rect(g, post, 28, 5, 3, 11);
    rect(g, WOOD, 0, 5, TILT_W, 3);
    rect(g, tone(WOOD, 0.3), 0, 5, TILT_W, 1);
    BUNTING.forEach((colour, i) => {
      const x = 1 + i * 8;
      fillPath(g, colour, [x, 8, x + 6, 8, x + 3, 13]);
    });
  });
}

/**
 * A pennant on a pole for each end of a lane, in the player's colour. Returns the texture key.
 * @param {TextureHost} scene
 * @param {string} color
 */
export function pennantTexture(scene, color) {
  return inkedSheet(scene, 'j_pen' + color, 14, 30, 1, (g) => {
    rect(g, P.cream, 2, 2, 1.8, 28);
    g.fillStyle = P.yellow;
    g.beginPath();
    g.arc(2.9, 2.4, 1.7, 0, FULL_CIRCLE);
    g.fill();
    fillPath(g, color, [3.8, 4, 13, 7, 3.8, 11]);
  });
}
