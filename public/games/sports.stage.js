// Sports Day on Phaser 4, Sokpop-style: loud flat colours, blobs with feelings and silly hats, jelly squash on every tap, shouted
// onomatopoeia, bouncing letters. Pixel sprites are generated in code (no asset files). All game state still comes from the server;
// this file only draws and animates it. Everything animated from `f.now` is the same on every phone.
import { initKit, tickKit, setWorld, word, blob, setFace, poke, shout, burst, pill, card, hex, pick, T, SHOUT } from '../lib/kit.js';
import { tentacleArm } from '../lib/tentacle-view.js';
import { bombTexture, flagTexture, ropeTexture, faceTexture, hatTexture, INK } from '../lib/pixel.js';

const TITLES = { tug: 'TUG OF WAR!', reflex: 'REFLEX!!', whack: 'WHACK-A-BLOB' };
const HOW = { tug: 'tap tap tap tap tap!!', reflex: 'wait for GREEN. no cheating!', whack: 'hit the blobs. not the bombs.' };
// each minigame gets its own loud world
const WORLD = {
  tug: { kind: 'stripes', a: '#ff6f91', b: '#ff8fa8', speed: 0.012 },
  reflex: { kind: 'check', a: '#7b5cff', b: '#6a4de0', speed: 0.006 },
  whack: { kind: 'dots', a: '#ffb627', b: '#ff9f1c', speed: 0.01 },
  done: { kind: 'stripes', a: '#2ee6a8', b: '#3ddc84', speed: 0.015 },
};

export const stage = { background: '#7b5cff', create, update };

function create(scene, f) {
  [bombTexture, flagTexture, ropeTexture].forEach((fn) => fn(scene));
  initKit(scene, f, WORLD.reflex);
  Object.assign(scene, { key: null, phaseKey: null, targets: new Map() });
  scene.pill = pill(scene);
  scene.hud = { prompt: word(scene, scene.ui, 0, 0, ' ', 12, '#ffe66d'), bar: scene.add.graphics() };
  scene.ui.add(scene.hud.bar); scene.ui.bringToTop(scene.hud.prompt);
}

// ---------------------------------------------------------------- rounds
const setBackground = (scene, kind) => setWorld(scene, WORLD[kind] || WORLD.reflex);

function rebuild(scene, s, f) {
  scene.arms?.forEach((a) => a.destroy()); scene.arms = [];
  scene.stuff.removeAll(true); scene.blobs.clear(); scene.targets.clear();
  const W = f.world, n = s.players.length;
  setBackground(scene, s.game);
  if (s.game === 'tug') {
    scene.rope = scene.add.tileSprite(0, W.h / 2, W.w / T, 2, 'rope').setOrigin(0, 0.5).setScale(T * 1.6, T * 1.6); scene.stuff.add(scene.rope);
    scene.mark = scene.add.image(W.w / 2, W.h / 2 - 2, 'flag').setScale(T * 1.8).setOrigin(0.5, 1); scene.stuff.add(scene.mark);
    const A = s.players.filter((p) => s.teams?.[p.id] === 0), B = s.players.filter((p) => s.teams?.[p.id] === 1);
    A.forEach((p, i) => { const b = blob(scene, p, W.w * (0.36 - 0.07 * i), W.h / 2 + (i % 2 ? 11 : -11)); b.side = -1; });
    B.forEach((p, i) => { const b = blob(scene, p, W.w * (0.64 + 0.07 * i), W.h / 2 + (i % 2 ? 11 : -11)); b.side = 1; });
    for (const b of scene.blobs.values()) b.arm = tentacleArm(scene, { x: b.x, y: b.y, color: b.color, length: 30, width: 7, eyes: 1, amp: 1.6 }), scene.arms.push(b.arm);      // each blob reaches for the rope knot
  } else if (s.game === 'reflex') {
    s.players.forEach((p, i) => blob(scene, p, (W.w * (i + 1)) / (n + 1), W.h * 0.68));
  } else if (s.game === 'whack') {
    s.players.forEach((p, i) => blob(scene, p, (W.w * (i + 1)) / (n + 1), W.h * 0.9, { big: 0.8 }));
  }
  for (const b of scene.blobs.values()) b.mark = s.players.find((p) => p.id === b.pid)?.mark || 0;
}

function update(scene, f) {
  const s = f.state, W = f.world, v = f.surface.view; if (!v) return;
  const key = `${s.game}#${s.round}#${s.players.length}#${s.teams ? "teams" : "-"}#${Math.round(W.w)}x${Math.round(W.h)}`;
  if (key !== scene.key) { scene.key = key; if (s.game === 'done') setBackground(scene, 'done'); else rebuild(scene, s, f); }
  const pkey = `${s.phase}|${key}|${v.dw}x${v.dh}`;
  if (pkey !== scene.phaseKey) { scene.phaseKey = pkey; overlay(scene, s, f, v); }

  tickKit(scene, f);
  if (s.game === 'tug' && scene.rope) tug(scene, s, f);
  else if (s.game === 'reflex') reflex(scene, s, f);
  else if (s.game === 'whack') whack(scene, s, f);
  hud(scene, s, f, v);
}

function tug(scene, s, f) {
  const W = f.world, x = W.w / 2 + (s.rope || 0) * W.w * 0.42, play = s.phase === 'play';
  scene.mark.x += (x - scene.mark.x) * 0.25; scene.mark.angle = Math.sin(f.now / 90) * 4;
  scene.rope.tilePositionX += (s.rope || 0) * 0.4;
  const dt = Math.min(0.05, Math.max(0.001, (f.now - (scene.armT || f.now)) / 1000)); scene.armT = f.now;
  for (const [id, b] of scene.blobs) {
    const pl = s.players.find((p) => p.id === id), taps = pl?.mark || 0;
    b.arm?.update(dt, { x: b.x - b.side * 4, y: b.y + 1 }, { x: scene.mark.x, y: W.h / 2 });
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
function bounceText(scene, layer, cx, y, str, size, color) {
  const w = word(scene, layer, cx, y, str, size, color); scene.letters.push(w); return [w];
}

/** Per-phone upright UI: a coloured name pill, the TAP! prompt, the tug bar. */
function hud(scene, s, f, v) {
  const me = s.players.find((p) => p.id === f.me), { hud } = scene, dw = v.dw, dh = v.dh, play = s.phase === 'play';
  const label = `${me?.name ?? ''}  ★${me?.score ?? 0}${s.game === 'tug' && s.teams ? `  TEAM ${s.teams[f.me] ? 'B' : 'A'}` : ''}`;
  if (s.phase !== 'done' && me) scene.pill.set(label, me.color); else scene.pill.hide();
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
    card(scene, v, { title: TITLES[s.game] || '', sub: HOW[s.game] || '', top: `ROUND ${s.round}/${s.rounds}`, color: (WORLD[s.game] || WORLD.reflex).a, hold: 2050 });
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
    word(scene, group, 0, -dh * 0.3, s.result?.note || '', Math.min(6.2, (dw * 0.8) / (((s.result?.note || 'x').length) * 0.62)), '#ee4266');
    const step = Math.min(7, (dh * 0.5) / Math.max(1, rows.length));
    rows.forEach((p, i) => {
      const y = -dh * 0.14 + i * step;
      const chip = scene.add.rectangle(-dw * 0.3, y, 4, 4, hex(p.color)).setStrokeStyle(0.7, hex(INK)); group.add(chip);
      const name = word(scene, group, -dw * 0.24, y, p.name, Math.min(5, step * 0.75), '#1a1c2c').setOrigin(0);
      const sc = word(scene, group, dw * 0.3, y, `${p.score - (p.gain || 0)}`, Math.min(5, step * 0.75), p.gain ? '#1a8f4a' : '#1a1c2c').setOrigin(1);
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
    const tag = word(scene, scene.stuff, px, base - h - 18, `${p.name} ${p.score}`, 3.8); tag.alpha = 0;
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
