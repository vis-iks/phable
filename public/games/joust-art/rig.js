// @ts-check
// The rig: where saddle, knight, lance and banner sit on a mount, and in which order the pieces are drawn. The
// stage (joust.stage.js) and the contact sheet (joust-full.html) both place their sprites from this file, so the
// sheet shows the picture the game shows.
//
// Positions are in art pixels in the mount's own coordinates: x forward from the middle of the mount, y up from
// the ground.
import { geom, PX, SHOULDER } from '../../shared/joust-model.js';
import { MW, MH, MG } from './canvas.js';
import { RW, RH, RCX, RCY } from './knight.js';
import { BW, BH, B_OX, SDW, SDH, SD_OX, SD_OY, LW, LH, L_OX, L_OY } from './props.js';

/** @typedef {import('../../shared/joust-types.js').Genome} Genome */

/**
 * The animal is the star: knight, saddle and banner are drawn this much smaller than the mount (three knight
 * pixels to four of the mount), so that the mount's head, back and rump show around them. The lance keeps its
 * length, which is the duel's.
 */
export const KNIGHT_SCALE = 0.75;
/** The knight sits this many track units above the saddle. */
export const SEAT_HEIGHT = 2;
/** The banner pole stands this many art pixels behind the saddle, */
export const BANNER_BEHIND = 6;
/** and its foot is this many track units below the point the knight is held by. */
export const BANNER_DROP = 1.5;

/** @typedef {'banner' | 'lance' | 'mount' | 'live' | 'saddle' | 'rider'} RigPiece */

/**
 * The pieces of a mounted knight, back to front. The lance is drawn before the mount, so it passes the far
 * side of the neck and the animal stays in view; the live parts lie exactly over the mount, under saddle and
 * knight.
 * @type {RigPiece[]}
 */
export const RIG_ORDER = ['banner', 'lance', 'mount', 'live', 'saddle', 'rider'];

/**
 * The canvas of each piece: its size, and the pixel of it that is put on the piece's place in the rig.
 * @type {Record<RigPiece, { width: number, height: number, anchorX: number, anchorY: number }>}
 */
export const RIG_CANVAS = {
  banner: { width: BW, height: BH, anchorX: B_OX, anchorY: BH },
  lance: { width: LW, height: LH, anchorX: L_OX, anchorY: L_OY },
  mount: { width: MW, height: MH, anchorX: MW / 2, anchorY: MG },
  live: { width: MW, height: MH, anchorX: MW / 2, anchorY: MG },
  saddle: { width: SDW, height: SDH, anchorX: SD_OX, anchorY: SD_OY },
  rider: { width: RW, height: RH, anchorX: RCX, anchorY: RCY },
};

/**
 * How large each piece is drawn, in art pixels of the mount per pixel of its own canvas: [along, up]. The
 * lance is as long as the duel says and as thin as the knight's hand.
 * @type {Record<RigPiece, [number, number]>}
 */
export const RIG_SCALE = {
  banner: [KNIGHT_SCALE, KNIGHT_SCALE],
  lance: [1, KNIGHT_SCALE],
  mount: [1, 1],
  live: [1, 1],
  saddle: [KNIGHT_SCALE, KNIGHT_SCALE],
  rider: [KNIGHT_SCALE, KNIGHT_SCALE],
};

/**
 * Where every piece is on this mount. Without heights the knight sits in the saddle with his lance level;
 * the duel hands in where it has the knight and the lance right now.
 * @param {Genome} genome
 * @param {number} [riderY]  the height the knight is held at, track units above the ground
 * @param {number} [lanceY]  the height of the grip of the lance, track units
 * @returns {Record<RigPiece, [number, number]>}
 */
export function rigOf(genome, riderY, lanceY) {
  const { seatX, seatY } = geom(genome);
  const saddleHeight = seatY / PX;
  const rider = riderY ?? saddleHeight + SEAT_HEIGHT;
  const lance = lanceY ?? saddleHeight + SHOULDER;
  /** A height the duel gives for the knight, drawn at the knight's scale above the saddle. @param {number} y  track units */
  const aboveSaddle = (y) => seatY + (y * PX - seatY) * KNIGHT_SCALE;
  return {
    banner: [seatX - BANNER_BEHIND * KNIGHT_SCALE, aboveSaddle(rider - BANNER_DROP)],
    lance: [seatX, aboveSaddle(lance)],
    mount: [0, 0],
    live: [0, 0],
    saddle: [seatX, seatY],
    rider: [seatX, aboveSaddle(rider)],
  };
}
