// Sports Day on Phaser 4: 16-bit look (pixel sprites generated in code, no asset files), tween "cutscenes" for round intros,
// results and the champion podium. All game state still comes from the server; this file only draws and animates it.
import { newEvents } from '../lib/juice.js';
import { blobTexture, bombTexture, grassTexture, ropeTexture, flagTexture, squareTexture, INK } from '../lib/pixel.js';

const T = 0.8;                                   // mm per texel: a 16-texel blob is 12.8 mm wide
const TITLES = { tug: 'TUG OF WAR', reflex: 'REFLEX', whack: 'WHACK-A-BLOB' };
const HOW = { tug: 'Tap fast to pull!', reflex: 'Wait for GREEN!', whack: 'Hit blobs, not bombs!' };
const PAL = { wait: 0xb13e53, go: 0x38b764, idle: 0x262b44, ink: 0x1a1c2c, gold: 0xffcd75 };

export const stage = { background: '#262b44', create, update };

const hex = (c) => parseInt(c.slice(1, 7), 16);
function text(scene, layer, x, y, str, size, color = '#f4f4f4') {
  const t = scene.add.text(x, y, str, { fontFamily: 'monospace', fontStyle: 'bold', fontSize: size + 'px', color, stroke: INK, strokeThickness: Math.max(1, size / 5) });
  t.setOrigin(0.5).setResolution(2); layer.add(t); return t;
}

function create(scene, f) {
  const W = f.world;
  grassTexture(scene); ropeTexture(scene); flagTexture(scene); bombTexture(scene); squareTexture(scene);
  scene.bg = scene.add.tileSprite(0, 0, W.w / T, W.h / T, 'grass').setOrigin(0).setScale(T);
  scene.flash = scene.add.rectangle(0, 0, W.w, W.h, PAL.idle).setOrigin(0).setVisible(false);
  scene.world.add([scene.bg, scene.flash]);
  scene.stuff = scene.add.container(0, 0); scene.world.add(scene.stuff);          // per-round objects, rebuilt on every round
  scene.over = scene.add.container(0, 0); scene.ui.add(scene.over);              // per-phase overlays (banner, results), rebuilt on every phase
  scene.seen = {}; scene.key = null; scene.phaseKey = null; scene.blobs = new Map(); scene.targets = new Map();
  scene.hud = { name: text(scene, scene.ui, 3, 4, '', 4).setOrigin(0, 0.5), prompt: text(scene, scene.ui, 0, 0, '', 11), bar: scene.add.graphics() };
  scene.ui.add(scene.hud.bar);
}

/** A burst of little squares: particles done with plain sprites + tweens, which keeps us independent of emitter API churn. */
function burst(scene, x, y, color, n = 10, speed = 28) {
  for (let i = 0; i < n; i++) {
    const p = scene.add.image(x, y, 'px').setScale(T * 1.2).setTint(color); scene.world.add(p);
    const a = Math.random() * Math.PI * 2, v = speed * (0.4 + Math.random() * 0.8);
    scene.tweens.add({ targets: p, x: x + Math.cos(a) * v, y: [{ value: y + Math.sin(a) * v - 8, duration: 220, ease: 'Quad.easeOut' }, { value: y + Math.sin(a) * v + 14, duration: 300, ease: 'Quad.easeIn' }], alpha: 0, duration: 520, onComplete: () => p.destroy() });
  }
}

function blob(scene, p, x, y) {
  const img = scene.add.image(x, y, blobTexture(scene, p.color)).setScale(T); scene.stuff.add(img);
  img.baseY = y; img.pid = p.id; scene.blobs.set(p.id, img); return img;
}

function rebuild(scene, s, f) {
  scene.stuff.removeAll(true); scene.blobs.clear(); scene.targets.clear();
  const W = f.world, n = s.players.length;
  scene.flash.setVisible(false);
  if (s.game === 'tug') {
    scene.rope = scene.add.tileSprite(0, W.h / 2, W.w / T, 2, 'rope').setOrigin(0, 0.5).setScale(T * 1.5, T * 1.5); scene.stuff.add(scene.rope);
    scene.mark = scene.add.image(W.w / 2, W.h / 2 - 2, 'flag').setScale(T * 1.6).setOrigin(0.5, 1); scene.stuff.add(scene.mark);
    const A = s.players.filter((p) => s.teams?.[p.id] === 0), B = s.players.filter((p) => s.teams?.[p.id] === 1);
    A.forEach((p, i) => blob(scene, p, W.w * (0.36 - 0.07 * i), W.h / 2 + (i % 2 ? 11 : -11)));
    B.forEach((p, i) => blob(scene, p, W.w * (0.64 + 0.07 * i), W.h / 2 + (i % 2 ? 11 : -11)));
  } else if (s.game === 'reflex') {
    s.players.forEach((p, i) => blob(scene, p, (W.w * (i + 1)) / (n + 1), W.h * 0.68));
  } else if (s.game === 'whack') {
    s.players.forEach((p, i) => blob(scene, p, (W.w * (i + 1)) / (n + 1), W.h * 0.93).setScale(T * 0.7));
  }
}

function update(scene, f) {
  const s = f.state, now = f.now, W = f.world, v = f.surface.view; if (!v) return;
  if (scene.bg.width !== Math.round(W.w / T)) { scene.bg.setSize(Math.round(W.w / T), Math.round(W.h / T)); scene.flash.setSize(W.w, W.h); }      // the table can be re-laid out mid-game
  const key = `${s.game}#${s.round}#${s.players.length}#${Math.round(W.w)}x${Math.round(W.h)}`;
  if (key !== scene.key && s.game !== 'done') { scene.key = key; rebuild(scene, s, f); }
  const pkey = `${s.phase}|${key}|${v.dw}x${v.dh}`;
  if (pkey !== scene.phaseKey) { scene.phaseKey = pkey; overlay(scene, s, f, v); }

  for (const e of newEvents(s.fx, scene.seen, now)) {
    if (e.x === undefined) continue;
    burst(scene, e.x, e.y, e.k === 'smash' ? 0x566c86 : e.c ? hex(e.c) : PAL.gold, e.k === 'win' ? 16 : 10);
  }
  // idle life: every blob bobs a little, out of step with the others
  let i = 0;
  for (const b of scene.blobs.values()) { b.y = b.baseY + Math.sin(now / 220 + i * 1.7) * 0.5; b.scaleY = T * (1 + Math.sin(now / 220 + i * 1.7 + 1.5) * 0.03); i++; }

  if (s.game === 'tug' && scene.rope) tug(scene, s, f);
  else if (s.game === 'reflex') reflex(scene, s, f);
  else if (s.game === 'whack') whack(scene, s, f);
  hud(scene, s, f, v);
}

function tug(scene, s, f) {
  const W = f.world, x = W.w / 2 + (s.rope || 0) * W.w * 0.42;
  scene.mark.x += (x - scene.mark.x) * 0.25;
  scene.rope.tilePositionX += (s.rope || 0) * 0.4;
  const pull = s.phase === 'play';
  for (const [id, b] of scene.blobs) {
    const side = s.teams?.[id] ? 1 : -1;
    b.angle = pull ? side * -6 + Math.sin(f.now / 70 + b.baseY) * 3 : 0;               // leaning back and straining
  }
}

function reflex(scene, s, f) {
  const live = s.phase === 'play', ready = live && f.now >= s.goAt;
  scene.flash.setVisible(live).setFillStyle(ready ? PAL.go : PAL.wait, 0.55);
  for (const [id, b] of scene.blobs) {
    const early = s.early?.includes(id), r = s.react?.[id];
    b.setAlpha(early ? 0.45 : 1);
    if (r !== undefined && !b.jumped) { b.jumped = true; scene.tweens.add({ targets: b, y: b.baseY - 8, duration: 140, yoyo: true, ease: 'Quad.easeOut' }); }
    if (early && !b.shook) { b.shook = true; scene.tweens.add({ targets: b, x: b.x + 1.5, duration: 40, yoyo: true, repeat: 5 }); }
  }
}

function whack(scene, s, f) {
  const live = new Set((s.targets || []).map((t) => t.id));
  for (const t of s.targets || []) {
    if (scene.targets.has(t.id)) continue;
    const img = scene.add.image(t.x, t.y, t.bomb ? 'bomb' : blobTexture(scene, '#ffcd75')).setScale(0); scene.stuff.add(img);
    scene.tweens.add({ targets: img, scale: T * 1.3, duration: 160, ease: 'Back.easeOut' });
    img.t = t; scene.targets.set(t.id, img);
  }
  for (const [id, img] of scene.targets) {
    if (live.has(id)) { const left = 1 - (f.now - img.t.t0) / 2100; if (left < 0.25) img.setAlpha(Math.sin(f.now / 50) > 0 ? 1 : 0.4); continue; }
    scene.targets.delete(id);
    scene.tweens.add({ targets: img, scale: 0, angle: 90, duration: 140, onComplete: () => img.destroy() });
  }
}

/** Per-phone upright UI: name/score, "TAP!" prompt, tug bar. */
function hud(scene, s, f, v) {
  const me = s.players.find((p) => p.id === f.me), { hud } = scene, dw = v.dw, dh = v.dh;
  hud.name.setText(`${me?.name ?? ''} ★${me?.score ?? 0}${s.game === 'tug' && s.teams ? ` TEAM ${s.teams[f.me] ? 'B' : 'A'}` : ''}`);
  hud.name.setVisible(s.phase !== 'done');
  const go = s.phase === 'play';
  hud.prompt.setPosition(dw / 2, dh / 2).setVisible(go && s.game !== 'whack');
  hud.prompt.setText(s.game === 'reflex' && f.now < s.goAt ? 'WAIT…' : 'TAP!');
  hud.prompt.setScale(1 + (Math.sin(f.now / 90) > 0 ? 0.08 : 0));
  hud.bar.clear();
  if (s.game === 'tug' && go) {
    hud.bar.fillStyle(PAL.ink, 0.6).fillRect(3, dh - 7, dw - 6, 3);
    hud.bar.fillStyle(PAL.gold, 1).fillRect(3 + (dw - 6) * (0.5 + (s.rope || 0) / 2) - 1.5, dh - 8.5, 3, 6);
  }
}

/** The "cutscenes": built once when the phase changes, animated by tweens, torn down on the next change. */
function overlay(scene, s, f, v) {
  scene.over.removeAll(true);
  const dw = v.dw, dh = v.dh, W = f.world;
  if (s.phase === 'intro') {
    const band = scene.add.rectangle(dw / 2, dh / 2, dw, 22, PAL.ink, 0.85), stripe = scene.add.rectangle(dw / 2, dh / 2 - 11, dw, 1.5, PAL.gold);
    const title = text(scene, scene.over, dw / 2, dh / 2 - 3, `${s.round}/${s.rounds}  ${TITLES[s.game] || ''}`, 9, '#ffcd75'), how = text(scene, scene.over, dw / 2, dh / 2 + 6, HOW[s.game] || '', 5);
    scene.over.add([band, stripe]); scene.over.sendToBack(stripe); scene.over.sendToBack(band);
    const items = [band, stripe, title, how];
    items.forEach((o, i) => { const x = o.x; o.x = x + dw; scene.tweens.add({ targets: o, x, duration: 380, delay: i * 70, ease: 'Back.easeOut' }); });
    scene.tweens.add({ targets: [band, stripe, title, how], x: `-=${dw}`, duration: 260, delay: 2100, ease: 'Quad.easeIn' });     // wipe out before the game starts
    let k = 0; for (const b of scene.blobs.values()) { scene.tweens.add({ targets: b, y: b.baseY - 6, duration: 160, yoyo: true, repeat: 2, delay: 300 + k * 90, ease: 'Quad.easeOut' }); k++; }
  } else if (s.phase === 'done') {
    const band = scene.add.rectangle(dw / 2, 9, dw, 14, PAL.ink, 0.85).setStrokeStyle(0.6, PAL.gold); scene.over.add(band);
    const head = text(scene, scene.over, dw / 2, 9, '🏆 ' + (s.result?.note || ''), Math.min(7, dw / 20), '#ffcd75');
    [band, head].forEach((o, i) => { o.y -= 16; scene.tweens.add({ targets: o, y: o.y + 16, duration: 380, delay: 200 + i * 80, ease: 'Back.easeOut' }); });
    podium(scene, s, f, W);
  } else if (s.phase === 'result') {
    const rows = [...s.players].sort((a, b) => b.score - a.score);
    const panel = scene.add.rectangle(dw / 2, dh / 2, dw * 0.86, dh * 0.8, PAL.ink, 0.88).setStrokeStyle(1, PAL.gold); scene.over.add(panel);
    const head = text(scene, scene.over, dw / 2, dh * 0.2, s.result?.note || '', Math.min(7, dw / 22), '#ffcd75');
    const step = Math.min(7, (dh * 0.5) / Math.max(1, rows.length));
    rows.forEach((p, i) => {
      const y = dh * 0.34 + i * step;
      const dot = scene.add.rectangle(dw * 0.24, y, 3.5, 3.5, hex(p.color)).setStrokeStyle(0.6, PAL.ink);
      const name = text(scene, scene.over, dw * 0.3, y, p.name, Math.min(5, step * 0.8)).setOrigin(0, 0.5);
      const sc = text(scene, scene.over, dw * 0.76, y, `${p.score}${p.gain ? ' +' + p.gain : ''}`, Math.min(5, step * 0.8), p.gain ? '#a7f070' : '#f4f4f4').setOrigin(1, 0.5);
      scene.over.add(dot);
      [dot, name, sc].forEach((o) => { o.alpha = 0; scene.tweens.add({ targets: o, alpha: 1, duration: 220, delay: 250 + i * 110 }); });
    });
    panel.scaleY = 0.05; head.alpha = 0;
    scene.tweens.add({ targets: panel, scaleY: 1, duration: 260, ease: 'Back.easeOut' }); scene.tweens.add({ targets: head, alpha: 1, duration: 200, delay: 200 });
    burst(scene, W.w / 2, W.h / 2, PAL.gold, 18, 40);
  }
}

/** Champion cutscene: podium blocks rise in order, the winner leaps, confetti pops. Blocks are spread over the whole table, so every phone gets one. */
function podium(scene, s, f, W) {
  const ranked = [...s.players].sort((a, b) => b.score - a.score), n = ranked.length, base = W.h * 0.88;
  s.players.forEach((p, slot) => {
    const rank = ranked.indexOf(p), h = 4 + (n - rank) * 4, px = (W.w * (slot + 1)) / (n + 1), win = s.winners?.includes(p.id);
    const block = scene.add.rectangle(px, base, 16, h, win ? PAL.gold : 0x566c86).setOrigin(0.5, 1).setStrokeStyle(0.6, PAL.ink); block.scaleY = 0;
    scene.stuff.add(block);
    scene.tweens.add({ targets: block, scaleY: 1, duration: 320, delay: 400 + (n - rank) * 260, ease: 'Back.easeOut' });
    const b = blob(scene, p, px, base - h - 6); b.alpha = 0;
    const tag = text(scene, scene.stuff, px, base - h - 17, `${p.name}  ${p.score}`, 3.6); tag.alpha = 0;
    scene.tweens.add({ targets: [b, tag], alpha: 1, duration: 120, delay: 700 + (n - rank) * 260 });
    if (win) {
      scene.tweens.add({ targets: b, y: b.baseY - 9, duration: 220, yoyo: true, repeat: -1, delay: 1400, ease: 'Quad.easeOut', hold: 80 });
      scene.time.addEvent({ delay: 380, loop: true, callback: () => burst(scene, px, base - h - 8, [PAL.gold, 0xef7d57, 0x73eff7][Math.floor(Math.random() * 3)], 8, 34) });
    }
  });
}
