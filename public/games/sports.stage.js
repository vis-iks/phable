// Sports Day on Phaser 4, Sokpop-style: loud flat colours, blobs with feelings and silly hats, jelly squash on every tap, shouted
// onomatopoeia, bouncing letters. Pixel sprites are generated in code (no asset files). All game state still comes from the server;
// this file only draws and animates it. Everything animated from `f.now` is the same on every phone.
import { newEvents } from '../lib/juice.js';
import { faceTexture, hatTexture, HAT_KEYS, patternTexture, bombTexture, squareTexture, flagTexture, ropeTexture, INK } from '../lib/pixel.js';

const T = 0.8;                                   // mm per texel: a 16-texel blob is 12.8 mm wide
const TITLES = { tug: 'TUG OF WAR!', reflex: 'REFLEX!!', whack: 'WHACK-A-BLOB' };
const HOW = { tug: 'tap tap tap tap tap!!', reflex: 'wait for GREEN. no cheating!', whack: 'hit the blobs. not the bombs.' };
const CREAM = '#fff7d6';
// each minigame gets its own loud world
const WORLD = {
  tug: { kind: 'stripes', a: '#ff6f91', b: '#ff8fa8', speed: 0.012 },
  reflex: { kind: 'check', a: '#7b5cff', b: '#6a4de0', speed: 0.006 },
  whack: { kind: 'dots', a: '#ffb627', b: '#ff9f1c', speed: 0.01 },
  done: { kind: 'stripes', a: '#2ee6a8', b: '#3ddc84', speed: 0.015 },
};
const SHOUT = { tug: ['HNNG!', 'YANK!', 'HUP!', 'GRRR', 'PULL!', 'OOF'], oops: ['WHOOPS', 'OOPS!', 'NOO', 'D\'OH'], yay: ['YIPPEE', 'YEAH!', 'WOO!', 'NICE'], boom: ['BOOM!', 'OH NO', 'KABLAM'] };

export const stage = { background: '#7b5cff', create, update };

const hash = (str) => { let h = 7; for (const c of str) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };
const pick = (list) => list[Math.floor(Math.random() * list.length)];

const hex = (c) => parseInt(c.slice(1, 7), 16);

// ---------------------------------------------------------------- text
// All text is built from ONE glyph atlas texture. Many separate Text objects (one canvas texture each) overflow Phaser's 16-textures-per-batch
// limit and glyphs come out chopped; sprites sharing one atlas batch fine, and every letter can bounce on its own.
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
/** A word: a container of letter sprites. Methods mimic Text: setText, setColor, setOrigin(0|0.5|1), plus textWidth. */
function word(scene, layer, x, y, str, size, color = CREAM) {
  const c = scene.add.container(x, y), adv = size * 0.62;
  Object.assign(c, { str: null, tint: hex(color), ox: 0.5 });
  const lay = () => {
    const { key, res } = glyphs(scene), n = [...c.str].length, x0 = -n * adv * c.ox + adv / 2;
    c.removeAll(true);
    [...c.str].forEach((ch, i) => { if (ch === ' ') return; const img = scene.add.image(x0 + i * adv, 0, key, CHARS.includes(ch) ? ch : '?').setScale(size / BASE / res).setTint(c.tint); c.add(img); });
    c.textWidth = n * adv;
  };
  c.setText = (t) => { if (t !== c.str) { c.str = t; lay(); } return c; };
  c.setColor = (col) => { c.tint = hex(col); c.list.forEach((i) => i.setTint(c.tint)); return c; };
  c.setOrigin = (ox) => { c.ox = ox; if (c.str !== null) lay(); return c; };
  c.setText(str); layer.add(c); return c;
}
const text = word;

function create(scene, f) {
  const W = f.world;
  [bombTexture, squareTexture, flagTexture, ropeTexture].forEach((fn) => fn(scene));
  scene.bg = scene.add.tileSprite(0, 0, W.w / T, W.h / T, patternTexture(scene, 'stripes', '#7b5cff', '#6a4de0')).setOrigin(0).setScale(T);
  scene.world.add(scene.bg);
  scene.stuff = scene.add.container(0, 0); scene.world.add(scene.stuff);          // per-round objects, rebuilt every round
  scene.over = scene.add.container(0, 0); scene.ui.add(scene.over);              // per-phase overlays (title card, results), rebuilt every phase
  scene.seen = {}; scene.key = null; scene.phaseKey = null; scene.blobs = new Map(); scene.targets = new Map(); scene.letters = [];
  scene.lastNow = 0;
  scene.hud = { pill: scene.add.graphics(), name: text(scene, scene.ui, 5, 5, ' ', 3.6, '#ffffff').setOrigin(0), prompt: text(scene, scene.ui, 0, 0, ' ', 12, '#ffe66d'), bar: scene.add.graphics() };
  scene.ui.add([scene.hud.pill, scene.hud.bar]); scene.ui.bringToTop(scene.hud.name); scene.ui.bringToTop(scene.hud.prompt);
}

// ---------------------------------------------------------------- characters
/** A blob with a face, a hat and jelly: a container of body + hat, springy scale, blinking. */
function blob(scene, p, x, y, big = 1) {
  const c = scene.add.container(x, y);
  const body = scene.add.image(0, 0, faceTexture(scene, p.color, 'normal')), hatName = HAT_KEYS[hash(p.name) % HAT_KEYS.length];
  const hat = scene.add.image(0, -5.5, hatTexture(scene, hatName)).setOrigin(0.5, 1);
  c.add([body, hat]);
  Object.assign(c, { body, hat, hatName, pid: p.id, color: p.color, face: 'normal', baseY: y, sv: 0, sd: 0, big, mark: p.mark || 0, nextBlink: 1500 + (hash(p.id) % 2500), blinkUntil: 0, lean: 0 });
  c.setScale(T * big);
  scene.stuff.add(c); scene.blobs.set(p.id, c); return c;
}
const setFace = (scene, b, face) => { if (b.face !== face) { b.face = face; b.body.setTexture(faceTexture(scene, b.color, face)); } };
const poke = (b, amount) => { b.sd += amount; };                                   // jelly: kick the spring

/** Per-frame life: spring squash, idle bob, blinking. */
function animate(scene, f, dt) {
  let i = 0;
  for (const b of scene.blobs.values()) {
    b.sd += (-110 * b.sv - 9 * b.sd) * dt; b.sv += b.sd * dt;
    const t = f.now / 1000 + i * 1.3;
    b.setScale(T * b.big * (1 + b.sv * 0.5 + Math.sin(t * 3) * 0.015), T * b.big * (1 - b.sv * 0.5 + Math.cos(t * 3) * 0.02));
    b.y = b.baseY + Math.sin(t * 2.4) * 0.6;
    b.angle = Math.sin(t * 1.7) * 2 + b.lean;
    b.hat.y = -5.5 + Math.sin(t * 5) * 0.25;
    if (b.face === 'normal' || b.face === 'blink') {
      if (f.now > b.nextBlink) { b.blinkUntil = f.now + 120; b.nextBlink = f.now + 1800 + Math.random() * 2600; }
      setFace(scene, b, f.now < b.blinkUntil ? 'blink' : 'normal');
    }
    i++;
  }
}

/** A word that pops out, floats up wobbling and fades. */
function shout(scene, x, y, word, color = '#ffe66d', size = 5) {
  const t = text(scene, scene.world, x, y, word, size, color).setScale(0).setAngle((Math.random() - 0.5) * 24);
  scene.tweens.add({ targets: t, scale: 1, duration: 140, ease: 'Back.easeOut' });
  scene.tweens.add({ targets: t, y: y - 9, alpha: 0, angle: t.angle + (Math.random() - 0.5) * 20, duration: 650, delay: 260, onComplete: () => t.destroy() });
}

/** A burst of little squares (plain sprites + tweens: independent of particle-emitter API churn). */
function burst(scene, x, y, color, n = 10, speed = 28, up = 8) {
  for (let i = 0; i < n; i++) {
    const p = scene.add.image(x, y, 'px').setScale(T * 1.3).setTint(color); scene.world.add(p);
    const a = Math.random() * Math.PI * 2, v = speed * (0.4 + Math.random() * 0.8);
    scene.tweens.add({ targets: p, x: x + Math.cos(a) * v, y: [{ value: y + Math.sin(a) * v - up, duration: 220, ease: 'Quad.easeOut' }, { value: y + Math.sin(a) * v + 14, duration: 300, ease: 'Quad.easeIn' }], angle: 180, alpha: 0, duration: 520, onComplete: () => p.destroy() });
  }
}

// ---------------------------------------------------------------- rounds
function setBackground(scene, kind) {
  const w = WORLD[kind] || WORLD.reflex;
  scene.bg.setTexture(patternTexture(scene, w.kind, w.a, w.b)); scene.bgSpeed = w.speed;
  scene.cameras.main.setBackgroundColor(w.a);
}

function rebuild(scene, s, f) {
  scene.stuff.removeAll(true); scene.blobs.clear(); scene.targets.clear();
  const W = f.world, n = s.players.length;
  setBackground(scene, s.game);
  if (s.game === 'tug') {
    scene.rope = scene.add.tileSprite(0, W.h / 2, W.w / T, 2, 'rope').setOrigin(0, 0.5).setScale(T * 1.6, T * 1.6); scene.stuff.add(scene.rope);
    scene.mark = scene.add.image(W.w / 2, W.h / 2 - 2, 'flag').setScale(T * 1.8).setOrigin(0.5, 1); scene.stuff.add(scene.mark);
    const A = s.players.filter((p) => s.teams?.[p.id] === 0), B = s.players.filter((p) => s.teams?.[p.id] === 1);
    A.forEach((p, i) => { const b = blob(scene, p, W.w * (0.36 - 0.07 * i), W.h / 2 + (i % 2 ? 11 : -11)); b.side = -1; });
    B.forEach((p, i) => { const b = blob(scene, p, W.w * (0.64 + 0.07 * i), W.h / 2 + (i % 2 ? 11 : -11)); b.side = 1; });
  } else if (s.game === 'reflex') {
    s.players.forEach((p, i) => blob(scene, p, (W.w * (i + 1)) / (n + 1), W.h * 0.68));
  } else if (s.game === 'whack') {
    s.players.forEach((p, i) => blob(scene, p, (W.w * (i + 1)) / (n + 1), W.h * 0.9, 0.8));
  }
  for (const b of scene.blobs.values()) b.mark = s.players.find((p) => p.id === b.pid)?.mark || 0;
}

function update(scene, f) {
  const s = f.state, now = f.now, W = f.world, v = f.surface.view; if (!v) return;
  const dt = Math.max(0, Math.min(0.05, (now - scene.lastNow) / 1000)); scene.lastNow = now;
  if (scene.bg.width !== Math.round(W.w / T)) scene.bg.setSize(Math.round(W.w / T), Math.round(W.h / T));      // the table can be re-laid out mid-game
  const key = `${s.game}#${s.round}#${s.players.length}#${Math.round(W.w)}x${Math.round(W.h)}`;
  if (key !== scene.key) { scene.key = key; if (s.game === 'done') setBackground(scene, 'done'); else rebuild(scene, s, f); }
  const pkey = `${s.phase}|${key}|${v.dw}x${v.dh}`;
  if (pkey !== scene.phaseKey) { scene.phaseKey = pkey; overlay(scene, s, f, v); }
  scene.bg.tilePositionX = now * (scene.bgSpeed || 0.01); scene.bg.tilePositionY = now * (scene.bgSpeed || 0.01) * 0.6;   // same on every phone: a function of server time

  for (const e of newEvents(s.fx, scene.seen, now)) {
    if (e.x === undefined) continue;
    burst(scene, e.x, e.y, e.k === 'smash' ? hex('#ff4d4d') : e.c ? hex(e.c) : 0xffe66d, e.k === 'win' ? 16 : 10);
  }
  if (s.game === 'tug' && scene.rope) tug(scene, s, f);
  else if (s.game === 'reflex') reflex(scene, s, f);
  else if (s.game === 'whack') whack(scene, s, f);
  animate(scene, f, dt);
  letters(scene, f);
  hud(scene, s, f, v);
}

function tug(scene, s, f) {
  const W = f.world, x = W.w / 2 + (s.rope || 0) * W.w * 0.42, play = s.phase === 'play';
  scene.mark.x += (x - scene.mark.x) * 0.25; scene.mark.angle = Math.sin(f.now / 90) * 4;
  scene.rope.tilePositionX += (s.rope || 0) * 0.4;
  for (const [id, b] of scene.blobs) {
    const pl = s.players.find((p) => p.id === id), taps = pl?.mark || 0;
    b.lean = play ? -b.side * 9 + Math.sin(f.now / 60 + b.baseY) * 3 : 0;               // leaning back, straining
    if (play) setFace(scene, b, 'strain');
    if (taps > b.mark) {                                                                // someone tapped: jelly kick, dust, and sometimes a grunt
      poke(b, 3); b.mark = taps;
      burst(scene, b.x - b.side * 6, b.y + 6, 0xd9a066, 3, 10, 3);
      if (taps % 6 === 0) shout(scene, b.x, b.y - 12, pick(SHOUT.tug), '#ffffff', 4.2);
    }
    if (s.phase === 'result') { const win = (s.rope > 0.02 ? 1 : s.rope < -0.02 ? -1 : 0) === b.side; setFace(scene, b, win ? 'happy' : 'dead'); b.lean = win ? 0 : b.side * 20; }
  }
}

function reflex(scene, s, f) {
  const play = s.phase === 'play', ready = play && f.now >= s.goAt;
  setBackground(scene, 'reflex');
  if (play) scene.cameras.main.setBackgroundColor(ready ? '#2ee6a8' : '#7b5cff');
  if (play) scene.bg.setTint(ready ? 0x9dffd6 : 0xffffff); else scene.bg.clearTint();
  for (const [id, b] of scene.blobs) {
    const early = s.early?.includes(id), r = s.react?.[id];
    if (early) { if (b.face !== 'dead') { setFace(scene, b, 'dead'); shout(scene, b.x, b.y - 13, pick(SHOUT.oops), '#ff6f91'); poke(b, -4); } }
    else if (r !== undefined) { if (b.face !== 'happy') { setFace(scene, b, 'happy'); poke(b, 4); shout(scene, b.x, b.y - 13, `${r}ms`, '#ffe66d', 4.4); } }
    else if (ready) { if (b.face !== 'shock') { setFace(scene, b, 'shock'); poke(b, 2.5); } }
    else if (b.face !== 'blink') setFace(scene, b, 'normal');
  }
  if (ready && !scene.goPop) { scene.goPop = true; shout(scene, f.world.w / 2, f.world.h * 0.3, 'NOW!!', '#ffffff', 11); }
  if (!ready) scene.goPop = false;
}

function whack(scene, s, f) {
  const live = new Set((s.targets || []).map((t) => t.id));
  for (const t of s.targets || []) {
    if (scene.targets.has(t.id)) continue;
    const img = scene.add.image(t.x, t.y, t.bomb ? 'bomb' : faceTexture(scene, '#ffe66d', 'shock')).setScale(0); scene.stuff.add(img);
    scene.tweens.add({ targets: img, scale: T * 1.4, angle: { from: -25, to: 0 }, duration: 200, ease: 'Back.easeOut' });
    img.t = t; scene.targets.set(t.id, img);
  }
  for (const [id, img] of scene.targets) {
    if (live.has(id)) { const left = 1 - (f.now - img.t.t0) / 2100; img.angle = Math.sin(f.now / (left < 0.3 ? 30 : 110)) * (left < 0.3 ? 12 : 5); if (img.t.bomb && Math.random() < 0.3) burst(scene, img.x + 1.5, img.y - 5, 0xffd23f, 1, 6, 4); continue; }
    scene.targets.delete(id);
    scene.tweens.add({ targets: img, scale: 0, angle: 200, y: img.y - 4, duration: 170, onComplete: () => img.destroy() });
  }
  for (const [id, b] of scene.blobs) {
    const pl = s.players.find((p) => p.id === id), m = pl?.mark || 0;
    if (m > b.mark) { poke(b, 4); setFace(scene, b, 'happy'); b.faceUntil = f.now + 400; if (m % 3 === 0) shout(scene, b.x, b.y - 10, pick(SHOUT.yay), '#ffffff', 4); }
    else if (m < b.mark) { poke(b, -5); setFace(scene, b, 'dead'); b.faceUntil = f.now + 700; shout(scene, b.x, b.y - 10, pick(SHOUT.boom), '#ff4d4d', 5); }
    b.mark = m;
    if (b.faceUntil && f.now > b.faceUntil) { b.faceUntil = 0; setFace(scene, b, 'normal'); }
  }
}

// ---------------------------------------------------------------- UI and cutscenes
/** Bouncing letters of the title card: every letter its own wobble. */
function letters(scene, f) {
  scene.letters.forEach((w) => w.list.forEach((img, i) => { img.y = Math.sin(f.now / 140 + i * 0.8) * 1.4; img.angle = Math.sin(f.now / 190 + i) * 6; }));
}
function bounceText(scene, layer, cx, y, str, size, color) {
  const w = text(scene, layer, cx, y, str, size, color); scene.letters.push(w); return [w];
}

/** Per-phone upright UI: a coloured name pill, the TAP! prompt, the tug bar. */
function hud(scene, s, f, v) {
  const me = s.players.find((p) => p.id === f.me), { hud } = scene, dw = v.dw, dh = v.dh, play = s.phase === 'play';
  const label = `${me?.name ?? ''}  ★${me?.score ?? 0}${s.game === 'tug' && s.teams ? `  TEAM ${s.teams[f.me] ? 'B' : 'A'}` : ''}`;
  hud.name.setText(label).setVisible(s.phase !== 'done');
  hud.pill.clear();
  if (s.phase !== 'done' && me) { const w = hud.name.textWidth + 4; hud.pill.fillStyle(hex(me.color), 1).fillRoundedRect(2, 1.2, w, 7.6, 2.4).lineStyle(0.8, hex(INK), 1).strokeRoundedRect(2, 1.2, w, 7.6, 2.4); }
  hud.prompt.setPosition(dw / 2, dh / 2).setVisible(play && s.game !== 'whack');
  hud.prompt.setText(s.game === 'reflex' && f.now < s.goAt ? 'wait…' : 'TAP!!');
  hud.prompt.setScale(1 + Math.abs(Math.sin(f.now / 110)) * 0.18).setAngle(Math.sin(f.now / 140) * 5);
  hud.prompt.setColor(Math.floor(f.now / 160) % 2 ? '#ffe66d' : '#ffffff');
  hud.bar.clear();
  if (s.game === 'tug' && play) {
    hud.bar.fillStyle(hex(INK), 0.7).fillRoundedRect(3, dh - 7, dw - 6, 3.4, 1.6);
    hud.bar.fillStyle(0xffe66d, 1).fillCircle(3 + (dw - 6) * (0.5 + (s.rope || 0) / 2), dh - 5.3, 2.6).lineStyle(0.7, hex(INK), 1).strokeCircle(3 + (dw - 6) * (0.5 + (s.rope || 0) / 2), dh - 5.3, 2.6);
  }
}

/** The "cutscenes": built once per phase change, animated by tweens, torn down on the next change. */
function overlay(scene, s, f, v) {
  scene.over.removeAll(true); scene.letters = [];
  scene.time.removeAllEvents();                                  // loops from an earlier build of this phase (podium shouts, confetti)
  if (s.phase === 'done') { scene.stuff.removeAll(true); scene.blobs.clear(); }
  const dw = v.dw, dh = v.dh, W = f.world;
  if (s.phase === 'intro') {
    const wk = WORLD[s.game] || WORLD.reflex;
    const shadow = scene.add.rectangle(dw / 2 + 1.5, dh / 2 + 1.8, dw, 24, hex(INK), 0.5), band = scene.add.rectangle(dw / 2, dh / 2, dw, 24, hex(wk.a)).setStrokeStyle(1, hex(INK));
    const sub = text(scene, scene.over, dw / 2, dh / 2 + 8, HOW[s.game] || '', 4.4, CREAM), num = text(scene, scene.over, dw / 2, dh / 2 - 11.5, `ROUND ${s.round}/${s.rounds}`, 3.6, '#ffe66d');
    scene.over.add([shadow, band]); scene.over.sendToBack(band); scene.over.sendToBack(shadow);
    const title = bounceText(scene, scene.over, dw / 2, dh / 2 - 2, TITLES[s.game] || '', Math.min(10, (dw * 0.8) / ((TITLES[s.game] || 'x').length * 0.62)), '#ffffff');
    const parts = [shadow, band, sub, num, ...title];
    parts.forEach((o, i) => { const x = o.x; o.x = x + dw * 1.2; o.angle = 6; scene.tweens.add({ targets: o, x, angle: 0, duration: 420, delay: i * 25, ease: 'Back.easeOut' }); });
    scene.tweens.add({ targets: parts, x: `-=${dw * 1.2}`, duration: 260, delay: 2050, ease: 'Quad.easeIn' });     // whoosh out before the game starts
    let k = 0; for (const b of scene.blobs.values()) { scene.tweens.add({ targets: b, baseY: b.baseY - 6, duration: 160, yoyo: true, repeat: 2, delay: 400 + k * 90, ease: 'Quad.easeOut' }); poke(b, 3); k++; }
  } else if (s.phase === 'done') {
    const band = scene.add.rectangle(dw / 2, 9, dw, 15, 0xffe66d).setStrokeStyle(1, hex(INK)); scene.over.add(band);
    const head = bounceText(scene, scene.over, dw / 2, 9, s.result?.note || '', Math.min(7, (dw * 0.92) / (((s.result?.note || 'x').length) * 0.62)), '#ee4266');
    [band, ...head].forEach((o, i) => { o.y -= 18; scene.tweens.add({ targets: o, y: o.y + 18, duration: 420, delay: 200 + i * 18, ease: 'Bounce.easeOut' }); });
    podium(scene, s, f, W);
  } else if (s.phase === 'result') {
    const rows = [...s.players].sort((a, b) => b.score - a.score);
    const group = scene.add.container(dw / 2, dh / 2); scene.over.add(group);
    const shadow = scene.add.rectangle(2, 2.4, dw * 0.88, dh * 0.82, hex(INK), 0.5), panel = scene.add.rectangle(0, 0, dw * 0.88, dh * 0.82, 0xfff7d6).setStrokeStyle(1.2, hex(INK));
    group.add([shadow, panel]);
    text(scene, group, 0, -dh * 0.3, s.result?.note || '', Math.min(6.2, (dw * 0.8) / (((s.result?.note || 'x').length) * 0.62)), '#ee4266');
    const step = Math.min(7, (dh * 0.5) / Math.max(1, rows.length));
    rows.forEach((p, i) => {
      const y = -dh * 0.14 + i * step;
      const chip = scene.add.rectangle(-dw * 0.3, y, 4, 4, hex(p.color)).setStrokeStyle(0.7, hex(INK)); group.add(chip);
      const name = text(scene, group, -dw * 0.24, y, p.name, Math.min(5, step * 0.75), '#1a1c2c').setOrigin(0);
      const sc = text(scene, group, dw * 0.3, y, `${p.score - (p.gain || 0)}`, Math.min(5, step * 0.75), p.gain ? '#1a8f4a' : '#1a1c2c').setOrigin(1);
      [chip, name, sc].forEach((o) => { o.alpha = 0; scene.tweens.add({ targets: o, alpha: 1, duration: 200, delay: 250 + i * 110 }); });
      if (p.gain) scene.tweens.addCounter({ from: p.score - p.gain, to: p.score, duration: 500, delay: 700 + i * 110, onUpdate: (tw) => sc.setText(`${Math.round(tw.getValue())}  +${p.gain}`) });
    });
    group.setScale(0).setAngle(-8);
    scene.tweens.add({ targets: group, scale: 1, angle: -1.5, duration: 380, ease: 'Back.easeOut' });
    burst(scene, W.w / 2, W.h / 2, 0xffe66d, 18, 40);
  }
}

/** Champion cutscene: podium blocks bounce up in order, the winner gets a crown and leaps, confetti rains. Blocks spread over the whole table, so every phone gets one. */
function podium(scene, s, f, W) {
  const ranked = [...s.players].sort((a, b) => b.score - a.score), n = ranked.length, base = W.h * 0.88;
  s.players.forEach((p, slot) => {
    const rank = ranked.indexOf(p), h = 4 + (n - rank) * 4, px = (W.w * (slot + 1)) / (n + 1), win = s.winners?.includes(p.id);
    const block = scene.add.rectangle(px, base, 16, h, win ? 0xffe66d : 0xff6f91).setOrigin(0.5, 1).setStrokeStyle(0.8, hex(INK)); block.scaleY = 0;
    scene.stuff.add(block);
    scene.tweens.add({ targets: block, scaleY: 1, duration: 420, delay: 400 + (n - rank) * 260, ease: 'Bounce.easeOut' });
    const b = blob(scene, p, px, base - h - 6); b.alpha = 0; setFace(scene, b, win ? 'happy' : 'shock');
    if (win) { b.hat.setTexture(hatTexture(scene, 'crown')); b.hatName = 'crown'; }
    const tag = text(scene, scene.stuff, px, base - h - 18, `${p.name} ${p.score}`, 3.8); tag.alpha = 0;
    scene.tweens.add({ targets: [b, tag], alpha: 1, duration: 120, delay: 700 + (n - rank) * 260 });
    if (win) {
      scene.tweens.add({ targets: b, baseY: b.baseY - 10, duration: 230, yoyo: true, repeat: -1, delay: 1400, ease: 'Quad.easeOut', onYoyo: () => poke(b, 3) });
      scene.time.addEvent({ delay: 420, loop: true, callback: () => shout(scene, px + (Math.random() - 0.5) * 16, base - h - 22, pick(SHOUT.yay), '#ffffff', 4.4) });
    }
  });
  scene.time.addEvent({ delay: 110, loop: true, callback: () => {                       // confetti rain
    const c = scene.add.image(Math.random() * W.w, -2, 'px').setScale(T * 1.6).setTint(pick([0xffe66d, 0xff6f91, 0x2ee6a8, 0x7b5cff, 0xffffff]));
    scene.stuff.add(c); scene.tweens.add({ targets: c, y: W.h + 4, x: c.x + (Math.random() - 0.5) * 20, angle: 360 * (Math.random() > 0.5 ? 1 : -1), duration: 1600 + Math.random() * 900, onComplete: () => c.destroy() });
  } });
}
