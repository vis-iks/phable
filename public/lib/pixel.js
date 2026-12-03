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

/** A 16x13 blob body with NO face; faces are overlaid so one character can feel things (see FACES). */
export const BODY = [
  '....oooooooo....',
  '..oooBBBBBBooo..',
  '.ooBBBBBBBBBBoo.',
  '.oBBBBBBBBBBBBo.',
  'oBBBBBBBBBBBBBBo',
  'oBBBBBBBBBBBBBBo',
  'oBBBBBBBBBBBBBBo',
  'oBBBBBBBBBBBBBDo',
  'oBBBBBBBBBBBBDDo',
  '.oBBBBBBBBBBDDo.',
  '.ooBBBBBBBBDDoo.',
  '..oooDDDDDDooo..',
  '....oooooooo....',
];
export const BLOB = BODY;                                   // (kept for tests: rectangular map check)
export const BLOB_SIZE = { w: 16, h: BODY.length };

/** Face overlays, same grid as BODY ('.' = leave the body alone): k ink, w white, r tongue/pink. Goofy on purpose. */
export const FACES = {
  normal: { 4: '.....ww..ww.....', 5: '.....wk..wk.....', 8: '.....k....k.....', 9: '......kkkk......' },
  blink: { 5: '.....kk..kk.....', 8: '.....k....k.....', 9: '......kkkk......' },
  happy: { 4: '.....k....k.....', 5: '....k.k..k.k....', 8: '.....kkkkkk.....', 9: '.....krrrrk.....', 10: '......kkkk......' },
  strain: { 4: '....kk....kk....', 5: '.....kk..kk.....', 8: '....kkkkkkkk....', 9: '....kwkwkwkw....', 10: '....kkkkkkkk....' },
  shock: { 3: '.....ww..ww.....', 4: '....wwww.wwww...', 5: '....wkkw.wkkw...', 6: '....wwww.wwww...', 8: '.......kk.......', 9: '......k..k......', 10: '.......kk.......' },
  dead: { 4: '....k.k..k.k....', 5: '.....k....k.....', 6: '....k.k..k.k....', 8: '.....kkkkkk.....', 9: '......rrrr......', 10: '......rrrr......' },
};
/** Body + face composed into one texture per (colour, face). */
export function faceTexture(scene, color, face = 'normal') {
  const key = `blob${color}${face}`;
  if (scene.textures.exists(key)) return key;
  const rows = BODY.map((r, y) => { const f = FACES[face]?.[y]; if (!f) return r; return [...r].map((c, x) => (f[x] && f[x] !== '.' ? f[x] : c)).join(''); });
  return pixelTexture(scene, key, rows, { o: INK, B: color, D: shade(color, 0.7), w: '#ffffff', k: INK, r: '#ff6f91' });
}
export const blobTexture = (scene, color) => faceTexture(scene, color, 'normal');

/** Silly hats: 12-ish wide, drawn on top of the head. */
export const HATS = {
  crown: { rows: ['y..y..y..y.', 'yyyyyyyyyyy', 'yoyyyyyyoyy', 'yyyyyyyyyyy'], pal: { y: '#ffd23f', o: '#ee4266' } },
  party: { rows: ['.....p.....', '....pwp....', '....wpw....', '...pwpwp...', '..pwpwpwp..', '.ppppppppp.'], pal: { p: '#ff6fb5', w: '#ffffff' } },
  top: { rows: ['..kkkkkk..', '..kkkkkk..', '..kRRRRk..', '..kkkkkk..', 'kkkkkkkkkk'], pal: { k: INK, R: '#ee4266' } },
  prop: { rows: ['..bbbbbbb..', '....ooo....', '..mmmmmmm..', '.mmmmmmmmm.'], pal: { b: '#2ee6a8', o: INK, m: '#7b5cff' } },
  sprout: { rows: ['..g.gg..', '.gggg...', '..gg.g..', '...gg...', '...ss...'], pal: { g: '#3ddc84', s: '#8a5a2b' } },
  cone: { rows: ['....y....', '....y....', '...yoy...', '..yoooy..', '.yyyyyyy.'], pal: { y: '#ffb627', o: '#ff6b35' } },
};
export const HAT_KEYS = Object.keys(HATS);
export function hatTexture(scene, name) { const h = HATS[name]; return pixelTexture(scene, 'hat_' + name, h.rows, h.pal); }
export const hatHeight = (name) => HATS[name].rows.length;

/** Loud two-colour backgrounds (stripes, dots, checks) that scroll slowly. */
export function patternTexture(scene, kind, a, b) {
  const key = `pat_${kind}${a}${b}`;
  const rows = {
    stripes: Array.from({ length: 16 }, (_, y) => [...'aaaaaaaabbbbbbbb'].map((_, x) => ((x + y) % 16 < 8 ? 'a' : 'b')).join('')),
    dots: Array.from({ length: 16 }, (_, y) => [...'................'].map((_, x) => ((x % 8 < 2 && y % 8 < 2) ? 'b' : 'a')).join('')),
    check: Array.from({ length: 16 }, (_, y) => [...'................'].map((_, x) => (((x >> 3) + (y >> 3)) % 2 ? 'b' : 'a')).join('')),
  }[kind];
  return pixelTexture(scene, key, rows, { a, b });
}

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
export function flagTexture(scene) { return pixelTexture(scene, 'flag', FLAG, { p: '#ffe66d' }); }
