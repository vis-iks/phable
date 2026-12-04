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

export const INK = '#2e1f3e';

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
  return pixelTexture(scene, key, rows, { o: INK, B: color, D: shade(color, 0.7), w: '#ffffff', k: INK, r: '#ff7aa8' });
}
export const blobTexture = (scene, color) => faceTexture(scene, color, 'normal');

/** Silly hats: 12-ish wide, drawn on top of the head. */
export const HATS = {
  crown: { rows: ['y..y..y..y.', 'yyyyyyyyyyy', 'yoyyyyyyoyy', 'yyyyyyyyyyy'], pal: { y: '#ffd84d', o: '#f25c6e' } },
  party: { rows: ['.....p.....', '....pwp....', '....wpw....', '...pwpwp...', '..pwpwpwp..', '.ppppppppp.'], pal: { p: '#ff7aa8', w: '#ffffff' } },
  top: { rows: ['..kkkkkk..', '..kkkkkk..', '..kRRRRk..', '..kkkkkk..', 'kkkkkkkkkk'], pal: { k: INK, R: '#f25c6e' } },
  prop: { rows: ['..bbbbbbb..', '....ooo....', '..mmmmmmm..', '.mmmmmmmmm.'], pal: { b: '#58c98b', o: INK, m: '#9b7bf0' } },
  sprout: { rows: ['..g.gg..', '.gggg...', '..gg.g..', '...gg...', '...ss...'], pal: { g: '#58c98b', s: '#8a5a2b' } },
  cone: { rows: ['....y....', '....y....', '...yoy...', '..yoooy..', '.yyyyyyy.'], pal: { y: '#ffa53c', o: '#ff6b35' } },
};
export const HAT_KEYS = Object.keys(HATS);
export function hatTexture(scene, name) { const h = HATS[name]; return pixelTexture(scene, 'hat_' + name, h.rows, h.pal); }
export const hatHeight = (name) => HATS[name].rows.length;

/** Loud two-colour backgrounds (stripes, dots, checks) that scroll slowly. */
/**
 * Tiling backgrounds, 32x32 texels: two neighbouring tones in a pattern, plus hand-sprinkled grain so no surface is ever flat.
 * kinds: stripes, dots, check, grain (speckles only), tufts (grass), waves (water, ice), confetti.
 */
export function patternTexture(scene, kind, a, b) {
  const key = `pat_${kind}${a}${b}`;
  if (scene.textures.exists(key)) return key;
  const N = 32, g = Array.from({ length: N }, () => Array(N).fill('a'));
  let s = 12345 + kind.length * 977; const R = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  const put = (x, y, c) => { g[((y % N) + N) % N][((x % N) + N) % N] = c; };
  if (kind === 'stripes') for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if ((x + y) % 16 < 8) put(x, y, 'b');
  if (kind === 'check') for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (((x >> 4) + (y >> 4)) % 2) put(x, y, 'b');
  if (kind === 'dots') for (const [cx, cy] of [[6, 6], [22, 22]]) for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) if (Math.abs(x) + Math.abs(y) < 4) put(cx + x, cy + y, 'b');
  if (kind === 'tufts') for (let i = 0; i < 7; i++) { const x = Math.floor(R() * N), y = Math.floor(R() * N); put(x, y, 'b'); put(x + 1, y - 1, 'b'); put(x + 2, y, 'b'); put(x + 1, y, 'b'); if (i % 3 === 0) put(x + 1, y - 2, 'c'); }
  if (kind === 'waves') for (let i = 0; i < 5; i++) { const x = Math.floor(R() * N), y = Math.floor(R() * N); for (let k = 0; k < 6; k++) put(x + k, y + (k === 0 || k === 5 ? 1 : 0), k % 5 ? 'b' : 'c'); }
  if (kind === 'confetti') for (let i = 0; i < 9; i++) { const x = Math.floor(R() * N), y = Math.floor(R() * N), c = i % 3 ? 'b' : 'c'; put(x, y, c); put(x + 1, y, c); if (i % 2) put(x + 1, y + 1, c); else put(x, y + 1, c); }
  for (let i = 0; i < 16; i++) put(Math.floor(R() * N), Math.floor(R() * N), i % 4 ? 'b' : 'c');                 // grain
  return pixelTexture(scene, key, g.map((r) => r.join('')), { a, b, c: shade(a, 1.08) });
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
export function bombTexture(scene) { return pixelTexture(scene, 'bomb', BOMB, { o: INK, g: '#5a3a6e', w: '#8b9bb4', y: '#f4b41b' }); }

export function squareTexture(scene, key = 'px', color = '#ffffff') { return pixelTexture(scene, key, ['xx', 'xx'], { x: color }); }

const GRASS = ['gggGgggggggGgggg', 'gggggggggggggggg', 'gGggggggggGggggg', 'gggggggGgggggggg', 'ggggggggggggGggg', 'gggGggggggggggGg', 'gggggggggGgggggg', 'gGgggggggggggggg'];
export function grassTexture(scene) { return pixelTexture(scene, 'grass', GRASS, { g: '#58c98b', G: '#49bb7c' }); }

const ROPE = ['bbbbllll', 'dddbbbbl'];
export function ropeTexture(scene) { return pixelTexture(scene, 'rope', ROPE, { b: '#a77b5b', l: '#c9a67f', d: '#733e39' }); }

const FLAG = ['.pppp...', '.pppppp.', '.pppppppp', '.pppppp.', '.pppp...', '.p......', '.p......', '.p......', '.p......', '.p......', '.p......', 'pppp....'];
export function flagTexture(scene) { return pixelTexture(scene, 'flag', FLAG, { p: '#ffd84d' }); }
