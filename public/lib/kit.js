// Stage kit: the Sokpop-style toolbox shared by every Phaser game (see docs/PHASER.md).
//   text      word()            all letters come from ONE glyph atlas (many Text objects overflow Phaser's 16-textures-per-batch limit)
//   people    blob(), setFace, poke, animate     blobs with moods, silly hats, jelly squash, blinking
//   noise     shout(), burst()                    onomatopoeia and confetti, plain sprites + tweens
//   places    initKit(), tickKit(), setWorld()    loud flat backgrounds that scroll with server time (same on every phone)
//   chrome    pill(), card()                      the coloured name pill and the slide-in title card
import { newEvents } from './juice.js';
import { faceTexture, hatTexture, HAT_KEYS, patternTexture, squareTexture, INK } from './pixel.js';

export const CREAM = '#fff7d6';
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
function glyphs(scene) {
  const res = Math.min(12, Math.max(2, Math.ceil(scene.pxZoom || 4))), key = 'glyphs' + res;
  if (scene.textures.exists(key)) return { key, res };
  const px = BASE * res, pad = Math.ceil(px / 4), cw = Math.ceil(px * 0.62) + pad * 2, ch = Math.ceil(px * 1.3) + pad * 2, cols = 16;
  const cv = document.createElement('canvas'); cv.width = cols * cw; cv.height = Math.ceil([...CHARS].length / cols) * ch;
  const g = cv.getContext('2d'); g.font = `bold ${px}px monospace`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineJoin = 'round'; g.lineWidth = Math.max(2, px / 4.5); g.strokeStyle = INK; g.fillStyle = '#ffffff';
  [...CHARS].forEach((c, i) => { const x = (i % cols) * cw + cw / 2, y = Math.floor(i / cols) * ch + ch / 2; g.strokeText(c, x, y); g.fillText(c, x, y); });
  const tex = scene.textures.addCanvas(key, cv);
  [...CHARS].forEach((c, i) => tex.add(c, 0, (i % cols) * cw, Math.floor(i / cols) * ch, cw, ch));
  tex.setFilter(window.Phaser.Textures.FilterMode.LINEAR);          // smooth, so rotated/wobbling letters do not shred
  return { key, res };
}
/** A word: a container of letter sprites. setText, setColor, setOrigin(0|0.5|1), textWidth. Unknown characters show as "?". */
export function word(scene, layer, x, y, str, size, color = CREAM) {
  const c = scene.add.container(x, y), adv = size * 0.62;
  Object.assign(c, { str: null, tint: hex(color), ox: 0.5 });
  const lay = () => {
    const { key, res } = glyphs(scene), n = [...c.str].length, x0 = -n * adv * c.ox + adv / 2;
    c.removeAll(true);
    [...c.str].forEach((ch, i) => { if (ch === ' ') return; c.add(scene.add.image(x0 + i * adv, 0, key, CHARS.includes(ch) ? ch : '?').setScale(size / BASE / res).setTint(c.tint)); });
    c.textWidth = n * adv;
  };
  c.setText = (t) => { t = String(t); if (t !== c.str) { c.str = t; lay(); } return c; };
  c.setColor = (col) => { c.tint = hex(col); c.list.forEach((i) => i.setTint(c.tint)); return c; };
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
    burst(scene, e.x, e.y, e.k === 'smash' ? 0xff4d4d : e.c ? hex(e.c) : 0xffe66d, e.k === 'win' ? 16 : 10);
  }
  animate(scene, f, dt);
  scene.letters.forEach((w) => w.list.forEach((img, i) => { img.y = Math.sin(now / 140 + i * 0.8) * 1.4; img.angle = Math.sin(now / 190 + i) * 6; }));
  return dt;
}

// ---------------------------------------------------------------- people
/** A blob with a face, a hat and jelly. opts: layer, big (size factor), hat (name or null), bob (0 = still). */
export function blob(scene, p, x, y, { layer = scene.stuff, big = 1, hat, key = p.id } = {}) {
  const c = scene.add.container(x, y);
  const body = scene.add.image(0, 0, faceTexture(scene, p.color, 'normal'));
  const hatName = hat === undefined ? HAT_KEYS[hash(p.name) % HAT_KEYS.length] : hat;
  c.add(body);
  let hatImg = null;
  if (hatName) { hatImg = scene.add.image(0, -5.5, hatTexture(scene, hatName)).setOrigin(0.5, 1); c.add(hatImg); }
  Object.assign(c, { body, hat: hatImg, hatName, pid: key, color: p.color, face: 'normal', baseY: y, sv: 0, sd: 0, big, mark: p.mark || 0, nextBlink: 1500 + (hash(String(key)) % 2500), blinkUntil: 0, lean: 0, bob: 1 });
  c.setScale(T * big);
  layer.add(c); scene.blobs.set(key, c); return c;
}
export const setFace = (scene, b, face) => { if (b.face !== face) { b.face = face; b.body.setTexture(faceTexture(scene, b.color, face)); } };
export const poke = (b, amount) => { b.sd = clamp(b.sd + amount, -6, 6); };       // jelly: kick the spring (capped, or repeated kicks flatten the blob)
/** Spring squash, idle bob, blinking: for every blob in scene.blobs. */
function animate(scene, f, dt) {
  let i = 0;
  for (const b of scene.blobs.values()) {
    b.sd += (-110 * b.sv - 9 * b.sd) * dt; b.sv = clamp(b.sv + b.sd * dt, -0.45, 0.45);
    const t = f.now / 1000 + i * 1.3;
    b.setScale(T * b.big * (1 + b.sv * 0.5 + Math.sin(t * 3) * 0.015), T * b.big * (1 - b.sv * 0.5 + Math.cos(t * 3) * 0.02));
    if (b.bob) { b.y = b.baseY + Math.sin(t * 2.4) * 0.6; b.angle = Math.sin(t * 1.7) * 2 + b.lean; } else b.angle = b.lean;
    if (b.hat) b.hat.y = -5.5 + Math.sin(t * 5) * 0.25;
    if (b.face === 'normal' || b.face === 'blink') {
      if (f.now > b.nextBlink) { b.blinkUntil = f.now + 120; b.nextBlink = f.now + 1800 + Math.random() * 2600; }
      setFace(scene, b, f.now < b.blinkUntil ? 'blink' : 'normal');
    }
    i++;
  }
}

// ---------------------------------------------------------------- noise
/** A word that pops out, floats up wobbling and fades. */
export function shout(scene, x, y, str, color = '#ffe66d', size = 5) {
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
export function card(scene, v, { title, sub = '', top = '', color = '#7b5cff', hold = 2000 }) {
  const dw = v.dw, dh = v.dh, ink = hex(INK);
  const shadow = scene.add.rectangle(dw / 2 + 1.5, dh / 2 + 1.8, dw, 24, ink, 0.5), band = scene.add.rectangle(dw / 2, dh / 2, dw, 24, hex(color)).setStrokeStyle(1, ink);
  scene.over.add([shadow, band]);
  const parts = [shadow, band];
  if (top) parts.push(word(scene, scene.over, dw / 2, dh / 2 - 11.5, top, 3.6, '#ffe66d'));
  if (sub) parts.push(word(scene, scene.over, dw / 2, dh / 2 + 8, sub, 4.4, CREAM));
  const tw = word(scene, scene.over, dw / 2, dh / 2 - 2, title, Math.min(10, (dw * 0.8) / (title.length * 0.62)), '#ffffff'); scene.letters.push(tw); parts.push(tw);
  parts.forEach((o, i) => { const x = o.x; o.x = x + dw * 1.2; o.angle = 6; scene.tweens.add({ targets: o, x, angle: 0, duration: 420, delay: i * 25, ease: 'Back.easeOut' }); });
  if (hold) scene.tweens.add({ targets: parts, x: `-=${dw * 1.2}`, duration: 260, delay: hold, ease: 'Quad.easeIn' });
  return parts;
}
