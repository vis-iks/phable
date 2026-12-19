// @ts-check
// The symbols of the fitting room: stats, hidden traits, tabs, gear, knight parts, arrows. Hard-pixel art like
// the animals, written down here as small bitmaps (ICON_ART), nine by nine, one letter per pixel; a dark rim
// is added round each when the sheet is painted, so an icon reads on any background.
//
// One sheet holds them all: a Phaser texture with a frame per name for the stage (iconTexture), and the same
// canvas for the Canvas fallback and the contact sheet (drawIcon).
import { P } from '../../shared/palette.js';

/** @typedef {import('../../shared/joust-types.js').TextureHost} TextureHost */

/** The drawing of an icon is this many pixels square, */
const ART = 9;
/** and its cell on the sheet one pixel larger all round, for the rim. */
export const ICON_SIZE = ART + 2;

/** What the letters of the bitmaps stand for; a dot is nothing. @type {Record<string, string>} */
const LETTERS = {
  k: P.ink,
  w: P.cream,
  W: P.white,
  y: P.yellow,
  o: P.coral,
  r: P.rose,
  g: P.green,
  b: P.blue,
  v: P.violet,
  i: P.pink,
  c: P.sky,
  n: P.brown,
  t: P.paper,
  s: '#8d97ae',
  l: '#c3cad9',
  d: '#5d6680',
};

/**
 * The bitmaps, by name. Stats first, then the traits a mount can carry hidden, the coats, the tabs, the gear
 * of the shop, the parts of a knight's look, and the odds and ends.
 * @type {Record<string, string[]>}
 */
export const ICON_ART = {
  // ---- the six stats
  speed: [
    '.....yy..',
    '....yy...',
    '...yy....',
    '..yyyyy..',
    '....yy...',
    '...yy....',
    '..yy.....',
    '.yy......',
    '.y.......',
  ],
  height: [
    '....w....',
    '...www...',
    '..wwwww..',
    '....w....',
    '....w....',
    '....w....',
    '..wwwww..',
    '...www...',
    '....w....',
  ],
  weight: [
    '...sss...',
    '..s...s..',
    '..s...s..',
    '.sssssss.',
    'sssssssss',
    'ssllsssss',
    'sslssssss',
    'sssssssss',
    '.sssssss.',
  ],
  grip: [
    '.........',
    '.n.....n.',
    '.nn...nn.',
    '.nnnnnnn.',
    '.nnnnnnn.',
    '..nnnnn..',
    '...y.y...',
    '...y.y...',
    '...yyy...',
  ],
  weapons: [
    '.......ww',
    '......www',
    '.....www.',
    '....www..',
    '...wwww..',
    '..wwww...',
    '.wwwww...',
    '.wwww....',
    '..ww.....',
  ],
  hop: [
    '.........',
    '...gg....',
    '..gggg...',
    '..gggg...',
    '...gg....',
    '.........',
    'g.......g',
    '.gg...gg.',
    '...ggg...',
  ],
  // ---- the recessive features
  wing: [
    '.........',
    'ww.......',
    'wwww.....',
    'wwwwww...',
    'wwwwwwww.',
    '.wwwwwwww',
    '..wlwlwlw',
    '...w.w.w.',
    '.........',
  ],
  shell: [
    '.........',
    '...ooo...',
    '..onnno..',
    '.onooono.',
    '.ononono.',
    '.onoonno.',
    '.onnnnoo.',
    'ooooooooo',
    '.........',
  ],
  trunk: [
    '.sss.....',
    '.sls.....',
    '.sss.....',
    '.sls.....',
    '.sss.....',
    '.sls...s.',
    '.ssss.ss.',
    '..sssss..',
    '...sss...',
  ],
  spike: [
    '..w..w...',
    '..w..w..w',
    '.w.w.w.w.',
    '.n.n.n.n.',
    'nnnnnnnnn',
    'nnnnnnnnn',
    '.nnnnnnn.',
    '.........',
    '.........',
  ],
  // ---- the features that show with one copy, and the machine parts (the breeding page lists them)
  horns: [
    '.ww...ww.',
    'ww.....ww',
    'w.......w',
    'w.......w',
    'ww.....ww',
    '.ww...ww.',
    '..t...t..',
    '.........',
    '.........',
  ],
  antler: [
    'w.w...w.w',
    'w.w...w.w',
    '.ww...ww.',
    'w.w...w.w',
    '.ww...ww.',
    '..w...w..',
    '..tt.tt..',
    '...ttt...',
    '.........',
  ],
  nose: [
    '......w..',
    '.....ww..',
    '.....ww..',
    '....www..',
    '....wwt..',
    '...wwwt..',
    '..sssssss',
    '.ssssssss',
    '.........',
  ],
  tusk: [
    '.........',
    '.ss......',
    '.sss.....',
    '..ww.....',
    '..ww....w',
    '..www..ww',
    '...wwwww.',
    '....ttt..',
    '.........',
  ],
  ears: [
    '.nn...nn.',
    'nin...nin',
    'nin...nin',
    'nin...nin',
    'nin...nin',
    '.nn...nn.',
    '..n...n..',
    '.........',
    '.........',
  ],
  claw: [
    '..oo.....',
    '.oooo....',
    'ooo......',
    'oo...oo..',
    'ooo.ooo..',
    '.ooooo...',
    '..rrr....',
    '...rr....',
    '....rr...',
  ],
  jet: [
    '.........',
    '..lllll..',
    '.lsssssl.',
    '.lsssssl.',
    '..ddddd..',
    '...yoy...',
    '..yooy...',
    '...yo....',
    '....y....',
  ],
  wheel: [
    '..ddddd..',
    '.d..l..d.',
    'd.l.l.l.d',
    'd..lll..d',
    'dllllllld',
    'd..lll..d',
    'd.l.l.l.d',
    '.d..l..d.',
    '..ddddd..',
  ],
  spring: [
    '..lllll..',
    '.....ss..',
    '...ss....',
    '.ss......',
    '..lllll..',
    '.....ss..',
    '...ss....',
    '.ss......',
    '..lllll..',
  ],
  arm: [
    'l.....l..',
    'l....l...',
    'll..ll...',
    '.llll....',
    '..ss.....',
    '..ss.....',
    '.ss......',
    'dd.......',
    'd........',
  ],
  // ---- the coats: a piece of hide with the pattern on it
  plain: [
    '.ttttttt.',
    'ttttttttt',
    'ttttttttt',
    'ttttttttt',
    'ttttttttt',
    'ttttttttt',
    'ttttttttt',
    'ttttttttt',
    '.ttttttt.',
  ],
  belly: [
    '.nnnnnnn.',
    'nnnnnnnnn',
    'nnnnnnnnn',
    'nnnnnnnnn',
    'nnnnnnnnn',
    'nwwwwwwwn',
    'wwwwwwwww',
    'wwwwwwwww',
    '.wwwwwww.',
  ],
  spots: [
    '.ttttttt.',
    'ttnttttnt',
    'tttttnttt',
    'tntttttnt',
    'tttntnttt',
    'tttttttnt',
    'tntttnttt',
    'tttnttttt',
    '.ttttttt.',
  ],
  patch: [
    '.tnntttt.',
    'tnnnttnnt',
    'ttnttnnnt',
    'ttttttnnt',
    'tnntttttt',
    'nnnnttttt',
    'tnnttnntt',
    'ttttnnnnt',
    '.tttnnnt.',
  ],
  stripe: [
    '.WkWWkWW.',
    'WWkWWkWWk',
    'WkWWkWWkW',
    'WkWWkWWkW',
    'kWWkWWkWW',
    'kWWkWWkWW',
    'WWkWWkWWk',
    'WkWWkWWkW',
    '.kWWkWWk.',
  ],
  band: [
    '.ddWWWdd.',
    'dddWWWddd',
    'dddWWWddd',
    'dddWWWddd',
    'dddWWWddd',
    'dddWWWddd',
    'dddWWWddd',
    'dddWWWddd',
    '.ddWWWdd.',
  ],
  bare: [
    '.iiiiiii.',
    'iiiiiiiii',
    'iiiiiiiii',
    'kikikikik',
    'kkkkkkkkk',
    'kkkkkkkkk',
    'kkkkkkkkk',
    'kkkkkkkkk',
    '.kkkkkkk.',
  ],
  // ---- the parts an animal can carry hidden
  head: [
    '.t.....t.',
    '.tt...tt.',
    '.ttttttt.',
    '.ttttttt.',
    '.tktttkt.',
    '.ttttttt.',
    '..ttntt..',
    '..ttttt..',
    '...ttt...',
  ],
  tail: [
    '......nnn',
    '.....nnnn',
    '.....tt..',
    '....tt...',
    '....tt...',
    '...tt....',
    '..ttt....',
    '.ttt.....',
    'ttt......',
  ],
  feet: [
    '.........',
    '..t...t..',
    '.tt.t.tt.',
    '.tt.t.tt.',
    '....t....',
    '..ttttt..',
    '.ttttttt.',
    '.ttttttt.',
    '..ttttt..',
  ],
  build: [
    '.........',
    '..ttttt..',
    '.ttttttt.',
    'ttttttttt',
    'ttttttttt',
    'ttttttttt',
    '.ttttttt.',
    '..ttttt..',
    '.........',
  ],
  quad: [
    '.........',
    '.........',
    '.ttttttt.',
    'ttttttttt',
    'ttttttttt',
    'tt.t.t.tt',
    'tt.t.t.tt',
    'tt.t.t.tt',
    '.........',
  ],
  // ---- the tabs
  animal: [
    '.........',
    '..y...y..',
    '.yy.y.yy.',
    '.yy.y.yy.',
    '....y....',
    '..yyyyy..',
    '.yyyyyyy.',
    '.yyyyyyy.',
    '..yyyyy..',
  ],
  knight: [
    '....r....',
    '...rr....',
    '..sssss..',
    '.sssssss.',
    '.sllssss.',
    '.skkkkks.',
    '.sssksss.',
    '.sssksss.',
    '..sssss..',
  ],
  shop: [
    '...n.n...',
    '....n....',
    '...nnn...',
    '..nnnnn..',
    '.nnnnnnn.',
    '.nnyynnn.',
    '.nnyynnn.',
    '.nnnnnnn.',
    '..nnnnn..',
  ],
  // ---- the gear of the shop
  g_helm: [
    '..lllll..',
    '.lllllll.',
    '.lWWllll.',
    '.yyyyyyy.',
    '.lkkkkkl.',
    '.lllklll.',
    '.lllklll.',
    '.yyyyyyy.',
    '.........',
  ],
  g_plate: [
    '.ll...ll.',
    '.lll.lll.',
    '.lllllll.',
    '.lWlllll.',
    '.lWlllll.',
    '.lllllll.',
    '..lllll..',
    '..yyyyy..',
    '.........',
  ],
  g_shield: [
    '.bbbwbbb.',
    '.bbbwbbb.',
    '.bbbwbbb.',
    '.wwwwwww.',
    '.bbbwbbb.',
    '.bbbwbbb.',
    '..bbwbb..',
    '...bwb...',
    '....w....',
  ],
  g_plume: [
    '.....rrr.',
    '....rrrrr',
    '...rrrrr.',
    '..rrrrr..',
    '..rrrr...',
    '.rrrr....',
    '.rr.w....',
    '....w....',
    '...w.....',
  ],
  g_cape: [
    '..y...y..',
    '..rrrrr..',
    '.rrrrrrr.',
    '.rrrrrrr.',
    '.rrorrrr.',
    'rrrorrrrr',
    'rrrorrorr',
    'rrrrrrorr',
    'r.rr.rr.r',
  ],
  g_banner: [
    '.w.......',
    '.wvvvv...',
    '.wvvvvvv.',
    '.wvvvvvvv',
    '.wvvvvvv.',
    '.wvvvv...',
    '.w.......',
    '.w.......',
    '.w.......',
  ],
  // ---- the parts of a knight's look
  l_helm: [
    '.........',
    '..sssss..',
    '.sssssss.',
    '.sllssss.',
    '.sssssss.',
    '.sssssss.',
    '.sssssss.',
    '..sssss..',
    '.........',
  ],
  l_visor: [
    '.........',
    '.sssssss.',
    '.sssssss.',
    '.kkkkkkk.',
    '.kykkyks.',
    '.sssssss.',
    '.s.s.s.s.',
    '.s.s.s.s.',
    '.........',
  ],
  l_crest: [
    '...r.r...',
    '..rrrrr..',
    '..rrrrr..',
    '...rrr...',
    '..sssss..',
    '.sssssss.',
    '.sssssss.',
    '.........',
    '.........',
  ],
  l_coat: [
    '.bb...bb.',
    '.bbbbbbb.',
    '.bbbwbbb.',
    '.bbwwwbb.',
    '.bbbwbbb.',
    '.bbbwbbb.',
    '.bbbbbbb.',
    '.yyyyyyy.',
    '.........',
  ],
  l_build: [
    '.........',
    'sss...sss',
    'sssssssss',
    'slsssssss',
    '.sssssss.',
    '..sssss..',
    '..sssss..',
    '..sssss..',
    '.........',
  ],
  l_metal: [
    '.........',
    '.........',
    '..lllll..',
    '.lWWllll.',
    'lllllllll',
    'sssssssss',
    'sssssssss',
    '.........',
    '.........',
  ],
  // ---- odds and ends
  coin: [
    '..yyyyy..',
    '.yyyyyyy.',
    'yyyoooyyy',
    'yyoyyyyyy',
    'yyoyyyyyy',
    'yyoyyyyyy',
    'yyyoooyyy',
    '.yyyyyyy.',
    '..yyyyy..',
  ],
  check: [
    '.........',
    '........g',
    '.......gg',
    '......gg.',
    'g....gg..',
    'gg..gg...',
    '.gggg....',
    '..gg.....',
    '.........',
  ],
  left: [
    '.....w...',
    '....ww...',
    '...www...',
    '..wwww...',
    '.wwwww...',
    '..wwww...',
    '...www...',
    '....ww...',
    '.....w...',
  ],
  up: [
    '.........',
    '....g....',
    '...ggg...',
    '..ggggg..',
    '.ggggggg.',
    '...ggg...',
    '...ggg...',
    '...ggg...',
    '.........',
  ],
  heart: [
    '.........',
    '.rr...rr.',
    'rrrr.rrrr',
    'rrrrrrrrr',
    'rrrrrrrrr',
    '.rrrrrrr.',
    '..rrrrr..',
    '...rrr...',
    '....r....',
  ],
  wild: [
    '......gg.',
    '....gggg.',
    '...ggggg.',
    '..gggwgg.',
    '.gggwggg.',
    '.ggwggg..',
    '.gwggg...',
    '.wgg.....',
    'w........',
  ],
  lab: [
    '...www...',
    '...w.w...',
    '...w.w...',
    '...w.w...',
    '..w...w..',
    '..wvvvw..',
    '.wvvvvvw.',
    '.wvvvvvw.',
    '.wwwwwww.',
  ],
  ride: [
    '.w.......',
    '.www.....',
    '.wwwww...',
    '.wwwwwww.',
    '.wwwwwwww',
    '.wwwwwww.',
    '.wwwww...',
    '.www.....',
    '.w.......',
  ],
  wait: [
    '.yyyyyyy.',
    '..w...w..',
    '..wtttw..',
    '...wtw...',
    '....w....',
    '...w.w...',
    '..w.t.w..',
    '..wtttw..',
    '.yyyyyyy.',
  ],
};

// ---- outside the fitting room: the sound button, the how-to, the result
Object.assign(ICON_ART, {
  sound: [
    '....w....',
    '...ww..w.',
    'wwwww...w',
    'wwwww.w.w',
    'wwwww.w.w',
    'wwwww.w.w',
    'wwwww...w',
    '...ww..w.',
    '....w....',
  ],
  mute: [
    '....w....',
    '...ww....',
    'wwwww.r.r',
    'wwwww.r.r',
    'wwwww..r.',
    'wwwww.r.r',
    'wwwww.r.r',
    '...ww....',
    '....w....',
  ],
  hold: [
    '...ww....',
    '...ww....',
    '...ww....',
    '...wwww..',
    '.w.wwwwww',
    '.wwwwwwww',
    '..wwwwwww',
    '..wwwwww.',
    '...wwww..',
  ],
  cross: [
    '.........',
    '.rr...rr.',
    '..rr.rr..',
    '...rrr...',
    '...rrr...',
    '..rr.rr..',
    '.rr...rr.',
    '.........',
    '.........',
  ],
  lance: [
    '.......ll',
    '......ll.',
    '.....ww..',
    '....ww...',
    '...ww....',
    '.nww.....',
    '.nn......',
    'n........',
    '.........',
  ],
});

/** A bitmap mirrored left to right. @param {string[]} rows */
const mirrored = (rows) => rows.map((row) => [...row].reverse().join(''));
/** A bitmap turned upside down, in another colour. @param {string[]} rows @param {string} from @param {string} to */
const turned = (rows, from, to) => [...rows].reverse().map((row) => row.replaceAll(from, to));
ICON_ART.right = mirrored(ICON_ART.left);
ICON_ART.down = turned(ICON_ART.up, 'g', 'o');

/** The name of every icon, in the order they lie on the sheet. */
export const ICON_KEYS = Object.keys(ICON_ART);
/** The sheet has this many icons in a row. */
const COLUMNS = 8;

/**
 * Where an icon lies on the sheet: the corner of its cell, in sheet pixels. An unknown name gives the first.
 * @param {string} name
 * @returns {[number, number]}
 */
export function iconCell(name) {
  const at = Math.max(0, ICON_KEYS.indexOf(name));
  return [(at % COLUMNS) * ICON_SIZE, Math.floor(at / COLUMNS) * ICON_SIZE];
}

/**
 * The pixels of an icon with its rim: ICON_SIZE rows of ICON_SIZE colours ("#rrggbb", or '' for nothing). The
 * rim is ink on every empty pixel that touches a drawn one, corners included.
 * @param {string} name
 * @returns {string[][]}
 */
export function iconPixels(name) {
  const rows = ICON_ART[name] || ICON_ART[ICON_KEYS[0]];
  /** Whether the bitmap has a pixel there. @param {number} x @param {number} y */
  const drawn = (x, y) => (rows[y]?.[x] ?? '.') !== '.';
  return Array.from({ length: ICON_SIZE }, (_, cy) =>
    Array.from({ length: ICON_SIZE }, (_, cx) => {
      const x = cx - 1;
      const y = cy - 1;
      if (drawn(x, y)) return LETTERS[rows[y][x]];
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) if (drawn(x + dx, y + dy)) return P.ink;
      }
      return '';
    }),
  );
}

/** The sheet, painted once. @type {HTMLCanvasElement | null} */
let painted = null;

/** The canvas with every icon on it, one sheet pixel per art pixel. */
export function iconSheet() {
  if (painted) return painted;
  const canvas = document.createElement('canvas');
  canvas.width = COLUMNS * ICON_SIZE;
  canvas.height = Math.ceil(ICON_KEYS.length / COLUMNS) * ICON_SIZE;
  const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  for (const name of ICON_KEYS) {
    const [left, top] = iconCell(name);
    iconPixels(name).forEach((row, y) =>
      row.forEach((colour, x) => {
        if (!colour) return;
        g.fillStyle = colour;
        g.fillRect(left + x, top + y, 1, 1);
      }),
    );
  }
  painted = canvas;
  return canvas;
}

/** Texture key of the icon sheet. */
const ICON_TEXTURE = 'j_icons';

/**
 * The icon sheet as a texture with a frame per icon name. Returns the texture key.
 * @param {TextureHost} scene
 */
export function iconTexture(scene) {
  if (scene.textures.exists(ICON_TEXTURE)) return ICON_TEXTURE;
  const texture = scene.textures.addCanvas(ICON_TEXTURE, iconSheet());
  for (const name of ICON_KEYS) {
    const [x, y] = iconCell(name);
    // Phaser takes a name for a frame as readily as a number
    texture?.add(/** @type {number} */ (/** @type {unknown} */ (name)), 0, x, y, ICON_SIZE, ICON_SIZE);
  }
  return ICON_TEXTURE;
}

/**
 * Draw an icon on a canvas, its middle at (x, y), `size` wide and high. Hard pixels.
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} name
 * @param {number} x
 * @param {number} y
 * @param {number} size
 */
export function drawIcon(ctx, name, x, y, size) {
  const [left, top] = iconCell(name);
  const smooth = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(iconSheet(), left, top, ICON_SIZE, ICON_SIZE, x - size / 2, y - size / 2, size, size);
  ctx.imageSmoothingEnabled = smooth;
}
