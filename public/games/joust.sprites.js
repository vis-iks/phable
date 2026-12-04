// @ts-check
// Tiny Joust on Phaser: what the table (joust.stage.js) and the fitting room (joust.room.js) share. Sprites of
// the pieces of the rig, a mount with its live parts, a player's second colour.
import { ACCENTS, P } from '../shared/palette.js';
import * as A from './joust.art.js';
import { setParts, stepLive, drawLive } from './joust.live.js';

/** @typedef {import('../shared/joust-types.js').JoustState} JoustState */
/** @typedef {import('../shared/joust-types.js').JoustPlayer} JoustPlayer */
/** @typedef {import('../shared/joust-types.js').Genome} Genome */
/** @typedef {import('./joust.live.js').LiveLayer} LiveLayer */
/** @typedef {import('./joust.live.js').LiveStep} LiveStep */
/** @typedef {import('phaser').GameObjects.Image} Image */
/** @typedef {import('phaser').GameObjects.Container} Container */
/**
 * A word from the stage kit (lib/kit.js word()): a container of letter sprites.
 * @typedef {Container & {
 *   textWidth: number,
 *   ox: number,
 *   str: string | null,
 *   setText(text: string): Word,
 *   setColor(color: string): Word,
 *   setOrigin(x: number): Word,
 * }} Word
 */

/**
 * The typeface of Tiny Joust, for the stage kit (scene.kitFont): Pixelify Sans, a pixel font to go with the
 * hard-pixel animals, with a thin square ink edge. It is shipped in public/fonts (SIL Open Font License) and
 * declared in index.html.
 */
export const PIXEL_FONT = {
  key: 'px',
  css: '700 %px "Pixelify Sans", "DynaPuff", monospace',
  draw: 0.92,
  outline: 0.2,
};
/** The game waits this long for its typeface, ms, before it starts in the next one of the list. */
const FONT_PATIENCE_MS = 1500;

// The typeface is only fetched when something asks for it. Words are drawn from an atlas made when they are
// first laid out, so the font has to be there before the first word: this module, and with it the game, is
// not ready until it is (or until the patience runs out).
if (typeof document !== 'undefined' && document.fonts) {
  await Promise.race([
    document.fonts.load(PIXEL_FONT.css.replace('%', '20')).catch(() => []),
    new Promise((resolve) => setTimeout(resolve, FONT_PATIENCE_MS)),
  ]);
}

/**
 * A player's second colour: the accent that goes with their place at the table, or cream if that happens to
 * be their own colour.
 * @param {JoustPlayer} player
 * @param {JoustState} s
 */
export function accentFor(player, s) {
  const place = Math.max(
    0,
    s.players.findIndex((p) => p.id === player.id),
  );
  const accent = ACCENTS[place % ACCENTS.length];
  return accent === player.color ? P.cream : accent;
}

/**
 * The scale of the sprite of a piece of the rig on this mount, when an art pixel of the mount is `scale` wide.
 * @param {Genome} genome
 * @param {import('./joust-art/rig.js').RigPiece} piece
 * @param {number} scale
 * @returns {[number, number]}
 */
export function scaleOf(genome, piece, scale) {
  const [along, up] = A.rigScale(genome)[piece];
  return [scale * along, scale * up];
}

/**
 * The origin of the sprite of a piece of the rig (see joust-art/rig.js), as Phaser wants it: shares of its
 * width and height. A piece that is flipped has its origin mirrored.
 * @param {import('./joust-art/rig.js').RigPiece} piece
 * @param {boolean} [flip]
 * @returns {[number, number]}
 */
export function originOf(piece, flip = false) {
  const { width, height, anchorX, anchorY } = A.RIG_CANVAS[piece];
  const x = anchorX / width;
  return [flip ? 1 - x : x, anchorY / height];
}

/**
 * How long ago something was last drawn, in seconds; 0 the first time and whenever the clock jumped.
 * @param {number} now  ms
 * @param {number} seenAt  ms
 */
export function secondsSince(now, seenAt) {
  const seconds = (now - seenAt) / 1000;
  return seenAt && seconds > 0 && seconds < 0.25 ? seconds : 0;
}

/**
 * Show a mount with its live parts: the sheet without them on `mount`, and over it, on `live`, the parts as
 * they are after one more step. Where and how big the mount is drawn is up to the caller.
 * @param {import('../shared/joust-types.js').TextureHost} scene
 * @param {{ mount: Image, live: Image }} sprites
 * @param {LiveLayer} layer
 * @param {Genome} genome
 * @param {LiveStep} step  what the mount is doing
 */
export function showLiveMount(scene, sprites, layer, genome, step) {
  const sheet = A.liveMount(scene, genome);
  setParts(layer, sheet);
  stepLive(layer, step);
  drawLive(layer);
  sprites.mount.setTexture(sheet.key, step.frame);
  sprites.live.setVisible(layer.parts.length > 0);
}
