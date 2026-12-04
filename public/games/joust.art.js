// @ts-check
// Tiny Joust art: the mount (drawn from its genome, so every child of every pairing has a picture), the knight
// who rides it, the saddle, the lance, the banner and the tilt fence. Everything is drawn with soft canvas calls
// at one canvas pixel per art pixel and then snapped to hard pixels (the creature technique, see
// lib/creature.js). One art pixel is 1 / PX of a track unit, so sprites agree with the duel model: the saddle
// sits at geom(genome).seatY.
//
// This file is only the front door: it re-exports what the rest of the game uses. The code lives in joust-art/:
//   canvas.js   the drawing board: canvas sizes, colours, primitives, sprite sheets
//   posture.js  how each build carries itself, the outline of the body, points on the body
//   legs.js     walking legs, a hopper's jumping legs, a crab's eight
//   heads.js    where the head sits, head outlines, faces
//   extras.js   ears, horns, antlers, trunk, tusk, tails, wings, shell, quills, pincer
//   coats.js    the skin: neck, torso, coat patterns, the shade of the underside
//   finish.js   hard pixels, edge cleanup and the rim
//   mount.js    puts a mount together: the paint context, the steps, the sprite sheet
//   knight.js   the rider
//   props.js    banner, saddle, lance, tilt and pennant
export { PX } from '../shared/joust-model.js';
export { MW, MH, MG } from './joust-art/canvas.js';
export { setEdge } from './joust-art/finish.js';
export { MOUNT_FRAMES, stride, mountBob, mountKey, mountTexture } from './joust-art/mount.js';
export {
  RW,
  RH,
  RCX,
  RCY,
  RIDER_STANCES,
  RIDER_MOODS,
  riderFrame,
  riderTexture,
} from './joust-art/knight.js';
export {
  BW,
  BH,
  B_OX,
  B_FRAMES,
  bannerTexture,
  SDW,
  SDH,
  SD_OX,
  SD_OY,
  saddleTexture,
  LW,
  LH,
  L_OX,
  L_OY,
  lanceTexture,
  TILT_W,
  TILT_H,
  tiltTexture,
  pennantTexture,
} from './joust-art/props.js';
