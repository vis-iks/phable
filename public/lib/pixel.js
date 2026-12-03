// Procedural pixel art: textures built from text maps, so the 16-bit look needs no asset files (and no extra requests on a cafe network).
//   pixelTexture(scene, 'key', ['..oo..', ...], { o: '#101820', b: '#ff0000' })   '.' = transparent
export function pixelTexture(scene, key, rows, palette) {
  if (scene.textures.exists(key)) return key;
  const w = Math.max(...rows.map((r) => r.length)), h = rows.length;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  rows.forEach((row, y) => { for (let x = 0; x < row.length; x++) { const col = palette[row[x]]; if (col) { g.fillStyle = col; g.fillRect(x, y, 1, 1); } } });
  scene.textures.addCanvas(key, c);
  return key;
}

export function shade(hex, k) {
  const n = parseInt(hex.slice(1, 7), 16), f = (v) => Math.max(0, Math.min(255, Math.round(v * k)));
  return '#' + [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => f(v).toString(16).padStart(2, '0')).join('');
}

export const INK = '#1a1c2c';

/** A 16x14 blob in the player's colour, with outline, shading and googly eyes. */
export const BLOB = [
  '....oooooooo....',
  '..oooBBBBBBooo..',
  '.ooBBBBBBBBBBoo.',
  '.oBBBBBBBBBBBBo.',
  'oBBBBwwBBwwBBBBo',
  'oBBBBwkBBwkBBBBo',
  'oBBBBBBBBBBBBBBo',
  'oBBBBBBBBBBBBBDo',
  'oBBBBBBBBBBBBDDo',
  '.oBBBBBBBBBBDDo.',
  '.ooBBBBBBBBDDoo.',
  '..oooDDDDDDooo..',
  '....oooooooo....',
];
export function blobTexture(scene, color) {
  return pixelTexture(scene, 'blob' + color, BLOB, { o: INK, B: color, D: shade(color, 0.7), w: '#ffffff', k: INK });
}
export const BLOB_SIZE = { w: 16, h: BLOB.length };

const BOMB = [
  '.....yy..',
  '....y....',
  '..oooo...',
  '.oggggo..',
  'oggwgggo.',
  'oggggggo.',
  'oggggggo.',
  '.oggggo..',
  '..oooo...',
];
export function bombTexture(scene) { return pixelTexture(scene, 'bomb', BOMB, { o: INK, g: '#3a4466', w: '#8b9bb4', y: '#f4b41b' }); }

export function squareTexture(scene, key = 'px', color = '#ffffff') { return pixelTexture(scene, key, ['xx', 'xx'], { x: color }); }

const GRASS = ['gggGgggggggGgggg', 'gggggggggggggggg', 'gGggggggggGggggg', 'gggggggGgggggggg', 'ggggggggggggGggg', 'gggGggggggggggGg', 'gggggggggGgggggg', 'gGgggggggggggggg'];
export function grassTexture(scene) { return pixelTexture(scene, 'grass', GRASS, { g: '#38b764', G: '#3e8948' }); }

const ROPE = ['bbbbllll', 'dddbbbbl'];
export function ropeTexture(scene) { return pixelTexture(scene, 'rope', ROPE, { b: '#a77b5b', l: '#c9a67f', d: '#733e39' }); }

const FLAG = ['.pppp...', '.pppppp.', '.pppppppp', '.pppppp.', '.pppp...', '.p......', '.p......', '.p......', '.p......', '.p......', '.p......', 'pppp....'];
export function flagTexture(scene) { return pixelTexture(scene, 'flag', FLAG, { p: '#ef7d57' }); }
