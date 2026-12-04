// Stage kit: the Sokpop-style toolbox shared by every Phaser game (see docs/PHASER.md).
//   text      word()            all letters come from ONE glyph atlas (many Text objects overflow Phaser's 16-textures-per-batch limit)
//   people    blob(), setFace, poke, animate     blobs with moods, silly hats, jelly squash, blinking
//   noise     shout(), burst()                    onomatopoeia and confetti, plain sprites + tweens
//   places    initKit(), tickKit(), setWorld()    loud flat backgrounds that scroll with server time (same on every phone)
//   chrome    pill(), card()                      the coloured name pill and the slide-in title card
import { newEvents } from './juice.js';
import { hatTexture, HAT_KEYS, patternTexture, squareTexture, INK } from './pixel.js';
import { design, creatureTexture, shadowTexture, CH, GROUND } from './creature.js';

export const CREAM = '#fff3dc';
export const T = 0.8;                                   // mm per texel of a 16-texel blob (12.8 mm wide)
export const hex = (c) => parseInt(String(c).slice(1, 7), 16);
export const hash = (str) => { let h = 7; for (const c of String(str)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };
export const pick = (list) => list[Math.floor(Math.random() * list.length)];
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const SHOUT = {
  tug: ['HNNG!', 'YANK!', 'HUP!', 'GRRR', 'PULL!', 'OOF'], oops: ['WHOOPS', 'OOPS!', 'NOO', 'D\'OH'], yay: ['YIPPEE', 'YEAH!', 'WOO!', 'NICE'],
  boom: ['BOOM!', 'OH NO', 'KABLAM'], hit: ['BONK!', 'POW!', 'WHAM!', 'OOF!'], goal: ['GOOOAL!', 'SCORE!', 'YES!!'], splat: ['SPLAT!', 'SPLOOSH', 'BYE!'],
};

// ---------------------------------------------------------------- text
const CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!?.,:;+-*/%#&()\'"=★…▶◀ ';
const BASE = 10;                                         // font size the atlas is drawn at, in world units (mm)
const DRAW = 0.86;                                       // the display font is wide: drawn a little smaller, a letter averages 0.6 of the size
export const FONT = '700 %px "DynaPuff", "Fredoka", ui-rounded, system-ui, sans-serif';
/** A game can set `scene.kitFont = { key, css, draw, outline }` before its first word to have its text in another shipped typeface (Tiny Joust: a pixel font to go with its pixel animals). css is like FONT, draw like DRAW; outline is the width of the ink edge as a share of the font size, with square corners. */
const faceOf = (scene) => scene.kitFont || { key: '', css: FONT, draw: DRAW };
const fontReady = (css) => { try { return document.fonts.check(css.replace('%', '20')); } catch { return false; } };
/** One texture with every character, drawn in the display font with a fat ink outline. Proportional: each glyph keeps its own advance. */
function glyphs(scene, dark = false) {
  const face = faceOf(scene), res = Math.min(12, Math.max(2, Math.ceil(scene.pxZoom || 4))), key = 'glyphs' + face.key + res + (fontReady(face.css) ? 'f' : 's') + (dark ? 'd' : '');
  const have = scene.glyphSets?.[key]; if (have) return have;
  const px = BASE * res, pad = Math.ceil(px / 3), cw = Math.ceil(px * 1.05) + pad * 2, ch = Math.ceil(px * 1.3) + pad * 2, cols = 16;
  const cv = document.createElement('canvas'); cv.width = cols * cw; cv.height = Math.ceil([...CHARS].length / cols) * ch;
  const g = cv.getContext('2d'); g.font = face.css.replace('%', Math.round(px * face.draw)); g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineJoin = face.outline ? 'miter' : 'round'; g.lineWidth = Math.max(2, px * (face.outline || 1 / 3.6)); g.strokeStyle = dark ? CREAM : INK; g.fillStyle = dark ? INK : '#ffffff';       // dark words: ink letters on a cream edge (a tint cannot do that)
  const adv = {};
  [...CHARS].forEach((c, i) => { const x = (i % cols) * cw + cw / 2, y = Math.floor(i / cols) * ch + ch / 2; g.strokeText(c, x, y); g.fillText(c, x, y); adv[c] = Math.max(0.28, g.measureText(c).width / px + 0.04); });
  const tex = scene.textures.addCanvas(key, cv);
  [...CHARS].forEach((c, i) => tex.add(c, 0, (i % cols) * cw, Math.floor(i / cols) * ch, cw, ch));
  tex.setFilter(window.Phaser.Textures.FilterMode.LINEAR);          // smooth, so rotated/wobbling letters do not shred
  return ((scene.glyphSets ||= {})[key] = { key, res, adv });
}
/** A word: a container of letter sprites. setText, setColor, setOrigin(0|0.5|1), textWidth. Unknown characters show as "?". */
export function word(scene, layer, x, y, str, size, color = CREAM) {
  const c = scene.add.container(x, y);
  const isDark = (col) => { const n = hex(col); return ((n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) < 70; };
  Object.assign(c, { str: null, tint: isDark(color) ? 0xffffff : hex(color), dark: isDark(color), ox: 0.5 });
  const lay = () => {
    const { key, res, adv } = glyphs(scene, c.dark), chars = [...c.str].map((ch) => (CHARS.includes(ch) ? ch : '?'));
    const total = chars.reduce((n, ch) => n + adv[ch], 0) * size;
    let x0 = -total * c.ox;
    c.removeAll(true);
    for (const ch of chars) { const w = adv[ch] * size; if (ch !== ' ') c.add(scene.add.image(x0 + w / 2, 0, key, ch).setScale(size / BASE / res).setTint(c.tint)); x0 += w; }
    c.textWidth = total;
  };
  c.setText = (t) => { t = String(t); if (t !== c.str) { c.str = t; lay(); } return c; };
  c.setColor = (col) => { const dk = isDark(col), tint = dk ? 0xffffff : hex(col); if (dk !== c.dark) { c.dark = dk; c.tint = tint; if (c.str !== null) lay(); } else if (tint !== c.tint) { c.tint = tint; c.list.forEach((i) => i.setTint(tint)); } return c; };
  c.setOrigin = (ox) => { c.ox = ox; if (c.str !== null) lay(); return c; };
  c.setText(str); layer?.add(c); return c;
}

// ---------------------------------------------------------------- setup and per-frame
/** Call once from stage.create(). bg = a world spec (see WORLDS) for the first background. */
export function initKit(scene, f, bg) {
  const W = f.world;
  squareTexture(scene);
  scene.bg = scene.add.tileSprite(0, 0, W.w / T, W.h / T, patternTexture(scene, bg.kind, bg.a, bg.b)).setOrigin(0).setScale(T);
  scene.world.add(scene.bg);
  scene.stuff = scene.add.container(0, 0); scene.world.add(scene.stuff);
  scene.over = scene.add.container(0, 0); scene.ui.add(scene.over);
  Object.assign(scene, { seen: {}, blobs: new Map(), letters: [], lastNow: 0, bgSpeed: bg.speed || 0.01 });
  scene.cameras.main.setBackgroundColor(bg.a);
}
/** Loud flat background for a game or phase. */
export function setWorld(scene, w) {
  scene.bg.setTexture(patternTexture(scene, w.kind, w.a, w.b)); scene.bgSpeed = w.speed || 0.01; scene.cameras.main.setBackgroundColor(w.a);
}
/** First thing in every update(): time step, background size and scroll, fx bursts, blob + letter animation. Returns dt (s). */
export function tickKit(scene, f, onFx) {
  const now = f.now, W = f.world, dt = clamp((now - scene.lastNow) / 1000, 0, 0.05); scene.lastNow = now;
  if (scene.bg.width !== Math.round(W.w / T)) scene.bg.setSize(Math.round(W.w / T), Math.round(W.h / T));      // the table can be re-laid out mid-game
  scene.bg.tilePositionX = now * scene.bgSpeed; scene.bg.tilePositionY = now * scene.bgSpeed * 0.6;
  for (const e of newEvents(f.state.fx, scene.seen, now)) {
    if (onFx?.(e) === false) continue;
    if (e.x === undefined) continue;
    burst(scene, e.x, e.y, e.k === 'smash' ? 0xf25c6e : e.c ? hex(e.c) : 0xffd84d, e.k === 'win' ? 16 : 10);
  }
  animate(scene, f, dt);
  scene.letters.forEach((w) => w.list.forEach((img, i) => { img.y = Math.sin(now / 140 + i * 0.8) * 1.4; img.angle = Math.sin(now / 190 + i) * 6; }));
  return dt;
}

// ---------------------------------------------------------------- people
const K = 0.62;                                         // creature art pixels -> blob texels (a body is about 13 texels wide, like the old blob)
/**
 * A character: a creature (lib/creature.js) seeded from the player's name, with moods, a walk cycle, a ground shadow, an optional
 * hat and jelly. opts: layer, big (size factor), hat (name, null for none, undefined for the player's own), look (seed, default the
 * name), shape and plain (see design()), bob (0 = still). Kept under the name `blob` because every game already calls it that.
 */
export function blob(scene, p, x, y, { layer = scene.stuff, big = 1, hat, key = p.id, look = p.name, shape, plain } = {}) {
  const c = scene.add.container(x, y), d = design(look, p.color, { shape, plain });
  const shadow = scene.add.image(0, (GROUND - d.cy) * K, shadowTexture(scene)).setScale(K).setAlpha(0.28);
  const body = scene.add.image(0, 0, creatureTexture(scene, d), 'normal0').setOrigin(0.5, d.cy / CH).setScale(K);
  c.add([shadow, body]);
  Object.assign(c, { body, shadow, design: d, hat: null, hatName: null, hatY: (d.top - d.cy) * K + 1.2 - (d.horns ? 2.5 : 0), pid: key, color: p.color, face: 'normal', fr: 0, walk: 0, dir: 1, lx: x, ly: y, sp: 0,
    baseY: y, sv: 0, sd: 0, big, mark: p.mark || 0, nextBlink: 1500 + (hash(String(key)) % 2500), blinkUntil: 0, lean: 0, bob: 1 });
  const hatName = hat === undefined ? (d.horns || d.antenna ? null : HAT_KEYS[hash(p.name) % HAT_KEYS.length]) : hat;
  if (hatName) setHat(scene, c, hatName);
  c.setScale(T * big);
  layer.add(c); scene.blobs.set(key, c); return c;
}
/** Put a hat on (or swap it): a name from HATS in pixel.js, e.g. 'crown' for a winner. */
export function setHat(scene, b, name) {
  if (!b.hat) { b.hat = scene.add.image(0, b.hatY, hatTexture(scene, name)).setOrigin(0.5, 1).setScale(K * 1.15); b.add(b.hat); } else b.hat.setTexture(hatTexture(scene, name));
  b.hatName = name; return b;
}
const showFrame = (b) => { const f = b.face + b.fr; if (f !== b.shown) { b.shown = f; b.body.setFrame(f); } };
export const setFace = (scene, b, face) => { if (b.face !== face) { b.face = face; showFrame(b); } };
export const poke = (b, amount) => { b.sd = clamp(b.sd + amount, -6, 6); };       // jelly: kick the spring (capped, or repeated kicks flatten the blob)
/** Spring squash, idle bob, blinking, walking when it moves, facing where it goes: for every blob in scene.blobs. */
function animate(scene, f, dt) {
  let i = 0;
  for (const b of scene.blobs.values()) {
    b.sd += (-110 * b.sv - 9 * b.sd) * dt; b.sv = clamp(b.sv + b.sd * dt, -0.45, 0.45);
    const t = f.now / 1000 + i * 1.3;
    b.setScale(T * b.big * (1 + b.sv * 0.5 + Math.sin(t * 3) * 0.015), T * b.big * (1 - b.sv * 0.5 + Math.cos(t * 3) * 0.02));
    if (b.bob) { b.y = b.baseY + Math.sin(t * 2.4) * 0.3; b.angle = Math.sin(t * 1.7) * 2 + b.lean; } else b.angle = b.lean;
    // walking: from how far it really moved since the last frame (mm/s), so every game gets it for free
    const dx = b.x - b.lx, dy = (b.bob ? b.baseY : b.y) - b.ly; b.lx = b.x; b.ly = b.bob ? b.baseY : b.y;
    if (dt > 0) b.sp += (Math.min(200, Math.hypot(dx, dy) / dt) - b.sp) * Math.min(1, dt * 10);
    if (Math.abs(dx) > 0.03 && Math.abs(dx) / Math.max(dt, 0.001) > 3) { const dir = dx > 0 ? 1 : -1; if (dir !== b.dir) { b.dir = dir; b.body.setFlipX(dir < 0); } }
    if (b.sp > 4) { b.walk += dt * clamp(b.sp / (9 * b.big), 1.4, 5); b.fr = 2 + (Math.floor(b.walk * 4) % 4); } else b.fr = Math.floor(t * 1.7) % 2;
    if (b.hat) b.hat.y = b.hatY + (b.fr === 1 ? 0.5 : 0) + Math.sin(t * 5) * 0.15;
    if (b.face === 'normal' || b.face === 'blink') {
      if (f.now > b.nextBlink) { b.blinkUntil = f.now + 120; b.nextBlink = f.now + 1800 + Math.random() * 2600; }
      b.face = f.now < b.blinkUntil ? 'blink' : 'normal';
    }
    showFrame(b);
    i++;
  }
}

// ---------------------------------------------------------------- noise
/** A word that pops out, floats up wobbling and fades. */
export function shout(scene, x, y, str, color = '#ffd84d', size = 5) {
  const t = word(scene, scene.world, x, y, str, size, color).setScale(0).setAngle((Math.random() - 0.5) * 24);
  scene.tweens.add({ targets: t, scale: 1, duration: 140, ease: 'Back.easeOut' });
  scene.tweens.add({ targets: t, y: y - 9, alpha: 0, angle: t.angle + (Math.random() - 0.5) * 20, duration: 650, delay: 260, onComplete: () => t.destroy() });
}
/** A burst of little squares (plain sprites + tweens: independent of particle-emitter API churn). */
export function burst(scene, x, y, color, n = 10, speed = 28, up = 8) {
  for (let i = 0; i < n; i++) {
    const p = scene.add.image(x, y, 'px').setScale(T * 1.3).setTint(color); scene.world.add(p);
    const a = Math.random() * Math.PI * 2, v = speed * (0.4 + Math.random() * 0.8);
    scene.tweens.add({ targets: p, x: x + Math.cos(a) * v, y: [{ value: y + Math.sin(a) * v - up, duration: 220, ease: 'Quad.easeOut' }, { value: y + Math.sin(a) * v + 14, duration: 300, ease: 'Quad.easeIn' }], angle: 180, alpha: 0, duration: 520, onComplete: () => p.destroy() });
  }
}

// ---------------------------------------------------------------- chrome (UI camera, phone-upright, mm)
/** Coloured name pill at the top-left of this phone. Returns { set(label, color), hide() }. */
export function pill(scene) {
  const g = scene.add.graphics(), name = word(scene, null, 5, 5, ' ', 3.6, '#ffffff').setOrigin(0);
  scene.ui.add([g, name]);
  return {
    set(label, color) { name.setText(label).setVisible(true); g.clear(); const w = name.textWidth + 4; g.fillStyle(hex(color), 1).fillRoundedRect(2, 1.2, w, 7.6, 2.4).lineStyle(0.8, hex(INK), 1).strokeRoundedRect(2, 1.2, w, 7.6, 2.4); scene.ui.bringToTop(name); },
    hide() { name.setVisible(false); g.clear(); },
  };
}
/** A title card that whooshes in (and out after `hold` ms). Lives in scene.over; remove with scene.over.removeAll(true). */
export function card(scene, v, { title, sub = '', top = '', color = '#9b7bf0', hold = 2000 }) {
  const dw = v.dw, dh = v.dh, ink = hex(INK);
  const shadow = scene.add.rectangle(dw / 2 + 1.5, dh / 2 + 1.8, dw, 24, ink, 0.5), band = scene.add.rectangle(dw / 2, dh / 2, dw, 24, hex(color)).setStrokeStyle(1, ink);
  scene.over.add([shadow, band]);
  const parts = [shadow, band];
  if (top) parts.push(word(scene, scene.over, dw / 2, dh / 2 - 11.5, top, 3.6, '#ffd84d'));
  if (sub) parts.push(word(scene, scene.over, dw / 2, dh / 2 + 8, sub, 4.4, CREAM));
  const tw = word(scene, scene.over, dw / 2, dh / 2 - 2, title, Math.min(10, (dw * 0.8) / (title.length * 0.62)), '#ffffff'); scene.letters.push(tw); parts.push(tw);
  parts.forEach((o, i) => { const x = o.x; o.x = x + dw * 1.2; o.angle = 6; scene.tweens.add({ targets: o, x, angle: 0, duration: 420, delay: i * 25, ease: 'Back.easeOut' }); });
  if (hold) scene.tweens.add({ targets: parts, x: `-=${dw * 1.2}`, duration: 260, delay: hold, ease: 'Quad.easeIn' });
  return parts;
}
