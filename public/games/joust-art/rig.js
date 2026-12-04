// @ts-check
// The rig: where saddle, knight and lance sit on a mount, how large they are drawn on it, and in which order
// the pieces are drawn. The stage (joust.stage.js) and the contact sheet (joust-full.html) both place their
// sprites from this file, so the sheet shows the picture the game shows.
//
// Positions are in art pixels in the mount's own coordinates: x forward from the middle of the mount, y up from
// the ground.
import { geom, PX, FLIGHT } from '../../shared/joust-model.js';
import { MW, MH, MG } from './canvas.js';
import { RW, RH, RCX, RCY, handOf } from './knight.js';
import { SDW, SDH, SD_OX, SD_OY, LW, LH, L_OX, L_OY } from './props.js';

/** @typedef {import('../../shared/joust-types.js').Genome} Genome */

/**
 * The animal is the star, and a small animal can only carry a small knight. Knight and saddle are drawn
 * smaller than the mount: at KNIGHT_SCALE.most of its pixel size on a big animal (three knight pixels to four
 * of the mount), down to KNIGHT_SCALE.least on a small one, so that head, back and rump always show around
 * them.
 */
export const KNIGHT_SCALE = { least: 0.45, most: 0.75 };
/**
 * How big a mount is for its knight: the length of its body plus the height of its saddle, in art pixels. At
 * MOUNT_SIZE.small and below the knight is at his smallest, at MOUNT_SIZE.big and above at his largest.
 */
const MOUNT_SIZE = { small: 32, big: 48 };
/** The lance is as thin as the hand that holds it, but never thinner than this share of its own canvas. */
const LANCE_LEAST_WIDTH = 0.6;
/** The knight sits this many track units above the saddle. */
export const SEAT_HEIGHT = FLIGHT.seat;

/**
 * How large the knight is drawn on this mount, in art pixels of the mount per pixel of his own: it follows the
 * size of the animal (see KNIGHT_SCALE) and depends on nothing but the genome, so it never changes mid-ride.
 * @param {Genome} genome
 */
export function knightScale(genome) {
  const { hl, rb, seatY } = geom(genome);
  const size = 2 * (hl + rb * 0.7) + seatY;
  const share = (size - MOUNT_SIZE.small) / (MOUNT_SIZE.big - MOUNT_SIZE.small);
  return KNIGHT_SCALE.least + Math.max(0, Math.min(1, share)) * (KNIGHT_SCALE.most - KNIGHT_SCALE.least);
}

/** @typedef {'lance' | 'mount' | 'live' | 'saddle' | 'rider' | 'grip'} RigPiece */

/**
 * The pieces of a mounted knight, back to front. The lance is drawn before the mount, so it passes the far
 * side of the neck and the animal stays in view; the live parts lie exactly over the mount, under saddle and
 * knight. Last comes the grip: the near end of the lance with the knight's fist round it, over the knight, so
 * that he holds the lance in his hand instead of wearing it on his back.
 * @type {RigPiece[]}
 */
export const RIG_ORDER = ['lance', 'mount', 'live', 'saddle', 'rider', 'grip'];

/**
 * The canvas of each piece: its size, and the pixel of it that is put on the piece's place in the rig.
 * @type {Record<RigPiece, { width: number, height: number, anchorX: number, anchorY: number }>}
 */
export const RIG_CANVAS = {
  lance: { width: LW, height: LH, anchorX: L_OX, anchorY: L_OY },
  mount: { width: MW, height: MH, anchorX: MW / 2, anchorY: MG },
  live: { width: MW, height: MH, anchorX: MW / 2, anchorY: MG },
  saddle: { width: SDW, height: SDH, anchorX: SD_OX, anchorY: SD_OY },
  rider: { width: RW, height: RH, anchorX: RCX, anchorY: RCY },
  grip: { width: LW, height: LH, anchorX: L_OX, anchorY: L_OY },
};

/**
 * How large each piece is drawn on this mount, in art pixels of the mount per pixel of its own canvas:
 * [along, up]. Saddle and knight are at the knight's scale. The lance is as long as the duel says, whoever
 * holds it, and as thin as his hand.
 * @param {Genome} genome
 * @returns {Record<RigPiece, [number, number]>}
 */
export function rigScale(genome) {
  const knight = knightScale(genome);
  /** @type {[number, number]} */
  const lance = [1, Math.max(knight, LANCE_LEAST_WIDTH)];
  return {
    lance,
    mount: [1, 1],
    live: [1, 1],
    saddle: [knight, knight],
    rider: [knight, knight],
    grip: lance,
  };
}

/**
 * Where every piece is on this mount. Without a height the knight sits in the saddle; the duel hands in where
 * it has him right now. The grip of the lance is in his hand, wherever that is in his stance.
 * @param {Genome} genome
 * @param {number} [riderY]  the height the knight is held at, track units above the ground
 * @param {string} [stance]  how the knight sits: one of RIDER_STANCES
 * @returns {Record<RigPiece, [number, number]>}
 */
export function rigOf(genome, riderY, stance = 'up') {
  const { seatX, seatY } = geom(genome);
  const scale = knightScale(genome);
  const saddleHeight = seatY / PX;
  // a height the duel gives for the knight is drawn at the knight's scale above the saddle
  const riderHeight = seatY + ((riderY ?? saddleHeight + SEAT_HEIGHT) * PX - seatY) * scale;
  const [handX, handY] = handOf(stance);
  /** @type {[number, number]} */
  const hand = [seatX + handX * scale, riderHeight + handY * scale];
  return {
    lance: hand,
    mount: [0, 0],
    live: [0, 0],
    saddle: [seatX, seatY],
    rider: [seatX, riderHeight],
    grip: hand,
  };
}

/**
 * How high the knight holds his lance on this mount when he sits in the saddle, track units above the ground.
 * @param {Genome} genome
 */
export const handHeight = (genome) => rigOf(genome).lance[1] / PX;
