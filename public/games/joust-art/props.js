// @ts-check
// The things around mount and knight: saddle, lance (with or without a pennant), the tilt fence and the
// pennants at its ends.
import { tone } from '../../lib/creature.js';
import { P } from '../../shared/palette.js';
import { PX, LANCE } from '../../shared/joust-model.js';
import { FULL_CIRCLE, STEEL, WOOD, fillPath, inkedSheet, rect } from './canvas.js';
import { METALS } from './knight.js';

/** @typedef {import('../../shared/joust-types.js').TextureHost} TextureHost */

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
/** Width and height of the lance canvas. Above the shaft there is room for a pennant. */
export const LW = 48;
export const LH = 17;
/** (L_OX, L_OY) is the grip. The tip is LANCE track units from it. */
export const L_OX = 6;
export const L_OY = 11.5;

/** Where the shaft starts, where the guard ends and the shaft begins to taper, and where a broken lance ends. */
const SHAFT_START = 3;
const TAPER_FROM = 12;
const GUARD_END = 12.5;
const BROKEN_END = 19;
const SHAFT_WIDTH = 2.6;
/** How the splinters of a broken lance stick out: [extra length, height on the shaft]. */
const SPLINTERS = [
  [0, -1.5],
  [2, 0.5],
  [0.5, 1.6],
];
/**
 * The pennant of a lance: it is tied on this far behind the steel tip, over this length of the shaft, stands
 * this high and trails this far toward the grip; in its second frame the point is blown this much further.
 */
const LANCE_PENNANT = { behindTip: 1, hoist: 8, height: 9.5, trail: 3, flutter: 2.5 };

/**
 * The shaft of a lance up to `end`, striped like a barber's pole, with its grip and guard.
 * @param {import('../../shared/joust-types.js').Layer} g
 * @param {string} color
 * @param {number} end
 */
function paintShaft(g, color, end) {
  for (let x = SHAFT_START; x < end; x += 1) {
    g.fillStyle = Math.floor((x + 1) / 3.5) % 2 ? color : P.cream;
    const width = x < TAPER_FROM ? SHAFT_WIDTH : SHAFT_WIDTH - ((x - TAPER_FROM) / 34) * 1.1;
    g.fillRect(x, L_OY - width / 2, 1.05, width);
  }
  rect(g, P.plum, 3, L_OY - 1.5, 4.5, 3);
  fillPath(g, STEEL, [8, L_OY - 3.6, GUARD_END, L_OY - 1.3, GUARD_END, L_OY + 1.3, 8, L_OY + 3.6]);
}

/**
 * The frame of the lance sheet: whole, broken, or whole with the pennant in its other shape.
 * @param {boolean} broken
 * @param {boolean} [flutter]
 */
export const lanceFrame = (broken, flutter = false) => (broken ? 1 : Number(flutter) * 2);

/**
 * The lance: a barber-pole shaft in the player's colour, a steel guard and tip. Frame 0 is whole, frame 1
 * broken, frame 2 whole again. With `pennant` (a colour) a small flag is tied on behind the tip: it stands
 * off the shaft on the upper side, so on a lance carried upright it flies behind the pole; frames 0 and 2 are
 * its two shapes in the wind, and a broken lance has lost it. Returns the texture key.
 * @param {TextureHost} scene
 * @param {string} color
 * @param {string | null} [pennant]
 */
export function lanceTexture(scene, color, pennant = null) {
  return inkedSheet(scene, `jl2_${color}${pennant || ''}`, LW, LH, 3, (g, frame) => {
    const broken = frame === 1;
    const end = broken ? BROKEN_END : L_OX + LANCE * PX - 3;
    if (pennant && !broken) {
      const { behindTip, hoist, height, trail, flutter } = LANCE_PENNANT;
      const front = end - behindTip;
      const pointX = front - hoist - trail - (frame === 2 ? flutter : 0);
      fillPath(g, pennant, [front, L_OY, front - hoist, L_OY, pointX, L_OY - height]);
      fillPath(g, color, [front, L_OY, front - 2.5, L_OY, front - 3.5, L_OY - 2.5]);
    }
    paintShaft(g, color, end);
    if (broken) {
      for (const [extra, dy] of SPLINTERS) {
        fillPath(g, P.cream, [end, L_OY + dy - 0.8, end + 2.5 + extra, L_OY + dy, end, L_OY + dy + 0.8]);
      }
    } else {
      fillPath(g, STEEL, [end, L_OY - 1.4, end + 4.5, L_OY, end, L_OY + 1.4]);
    }
  });
}

/** The fist round the grip: from here to there along the lance, and this far to either side of it. */
const FIST = { from: 4, to: 8.5, half: 2.6 };

/**
 * The near end of the lance with the knight's fist round it: butt, grip and guard, and over the grip a
 * gauntlet in the metal of his arm. It has the canvas and the grip of the lance itself, so the stage lays it
 * exactly over the lance, in front of the knight: the lance is in his hand, whichever way it points, while
 * the rest of it still passes behind the animal's head. Returns the texture key.
 * @param {TextureHost} scene
 * @param {string} color
 * @param {number} [metal]  the metal of the knight's look (see LOOK.metal)
 */
export function gripTexture(scene, color, metal = 0) {
  const tones = METALS[metal] || METALS[0];
  return inkedSheet(scene, `jg1_${color}${metal}`, LW, LH, 1, (g) => {
    paintShaft(g, color, GUARD_END);
    rect(g, tones.deep, FIST.from, L_OY - FIST.half, FIST.to - FIST.from, 2 * FIST.half);
    rect(g, tones.lo, FIST.from, L_OY - FIST.half, FIST.to - FIST.from, 1);
    // the knuckles
    rect(g, tones.mid, FIST.from + 1, L_OY - 0.5, 1, 1);
    rect(g, tones.mid, FIST.from + 3, L_OY - 0.5, 1, 1);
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

// ---------------------------------------------------------------- quintain
/** Width and height of the quintain canvas. Its post stands on the bottom edge, in the middle. */
export const QW = 16;
export const QH = 30;

/**
 * The quintain a knight rides at when he has nobody to joust against: a post with a round shield on it. Two
 * frames: the shield facing the rider, and knocked round after a hit. Returns the texture key.
 * @param {TextureHost} scene
 */
export function quintainTexture(scene) {
  return inkedSheet(scene, 'j_quintain', QW, QH, 2, (g, frame) => {
    const post = tone(WOOD, -0.25);
    rect(g, post, 7, 8, 2.4, 22);
    rect(g, WOOD, 4, 27, 8.4, 3);
    if (frame === 1) {
      // edge on: the shield has been knocked round
      rect(g, P.rose, 7.2, 2, 2, 12);
      rect(g, P.cream, 7.2, 6, 2, 4);
      return;
    }
    for (const [radius, colour] of /** @type {[number, string][]} */ ([
      [6, P.rose],
      [4, P.cream],
      [2, P.rose],
    ])) {
      g.fillStyle = colour;
      g.beginPath();
      g.arc(8.2, 8, radius, 0, FULL_CIRCLE);
      g.fill();
    }
  });
}
