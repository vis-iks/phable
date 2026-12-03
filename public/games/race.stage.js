// Horse Race on Phaser, Sokpop-style: every "horse" is a hatted blob that hops along a loud striped lane, kicking up dust.
import { initKit, tickKit, word, blob, setFace, poke, shout, burst, pill, hex, pick, T, SHOUT, CREAM } from '../lib/kit.js';
import { INK, hatTexture } from '../lib/pixel.js';

const WORLD = { kind: 'dots', a: '#ffb627', b: '#ff9f1c', speed: 0.008 };
const LANES = [0x7b5cff, 0x6a4de0, 0x2ee6a8, 0x23d397];

export const stage = { background: '#ffb627', create, update };

function create(scene, f) {
  initKit(scene, f, WORLD);
  Object.assign(scene, { key: null, phaseKey: null, lanes: scene.add.graphics(), count: null });
  scene.world.addAt(scene.lanes, 1);
  scene.pill = pill(scene);
  scene.count = word(scene, scene.ui, 0, 0, ' ', 22, '#ffffff'); scene.ui.bringToTop(scene.count);
}

function layout(f) {
  const W = f.world, n = f.state.horses.length || 1, laneH = W.h / n, m = Math.min(12, W.w * 0.04), size = Math.min(laneH * 0.8, 60);
  return { W, n, laneH, x0: m, x1: W.w - m, size, big: Math.min(2.2, (size / 12.8) * 0.9) };
}

function rebuild(scene, f, L) {
  const s = f.state;
  scene.stuff.removeAll(true); scene.blobs.clear(); scene.lanes.clear();
  s.horses.forEach((h, i) => scene.lanes.fillStyle(LANES[i % 4], 0.9).fillRect(0, i * L.laneH, L.W.w, L.laneH));
  scene.lanes.lineStyle(0.8, hex(INK), 0.7);
  s.horses.forEach((h, i) => { scene.lanes.beginPath(); scene.lanes.moveTo(0, i * L.laneH); scene.lanes.lineTo(L.W.w, i * L.laneH); scene.lanes.strokePath(); });
  for (let k = 0; k < 8; k++) scene.lanes.fillStyle(k % 2 ? 0xffffff : hex(INK), 1).fillRect(L.x1 + 2, (L.W.h / 8) * k, 4, L.W.h / 8);       // checkered finish
  s.horses.forEach((h, i) => { const b = blob(scene, h, L.x0, i * L.laneH + L.laneH / 2, { big: L.big }); b.baseY = i * L.laneH + L.laneH / 2; b.nextHop = 0; b.tag = word(scene, scene.stuff, 0, 0, h.name + (h.id === f.me ? ' ★' : ''), 3.4, '#ffffff'); });
}

function update(scene, f) {
  const s = f.state, v = f.surface.view; if (!v) return;
  const L = layout(f), key = `${s.horses.map((h) => h.id).join()}|${Math.round(L.W.w)}x${Math.round(L.W.h)}`;
  if (key !== scene.key) { scene.key = key; rebuild(scene, f, L); }
  tickKit(scene, f);
  const racing = s.phase === 'racing', age = Math.max(0, (f.now - f.stateAt) / 1000);
  s.horses.forEach((h, i) => {
    const b = scene.blobs.get(h.id); if (!b) return;
    const x = Math.min(1, h.x + h.v * age * (racing ? 1 : 0));
    b.x = L.x0 + x * (L.x1 - L.x0 - L.size * 0.5) + L.size * 0.5;
    b.lean = racing ? 7 : 0;                                                          // leaning into the run
    if (racing && h.v > 0.01 && f.now > b.nextHop) {                                   // hop rhythm follows speed; every hop kicks the jelly and some dust
      poke(b, 1.5 + h.v * 8); b.nextHop = f.now + Math.max(120, 420 - h.v * 3000);
      burst(scene, b.x - L.size * 0.35, b.baseY + L.size * 0.3, 0xf4d6a0, 2, 8, 2);
    }
    setFace(scene, b, s.phase === 'done' ? (h.id === s.winner ? 'happy' : 'dead') : racing && h.v > 0.01 ? 'strain' : 'normal');
    b.tag.setPosition(b.x, b.baseY - L.size * 0.62);
  });
  const left = (s.startAt - f.now) / 1000, me = s.horses.find((h) => h.id === f.me);
  if (me && s.phase !== 'done') scene.pill.set(`${me.name} ★`, me.color); else scene.pill.hide();
  const c = scene.count, dw = v.dw, dh = v.dh;
  c.setPosition(dw / 2, dh / 2);
  if (left > 0) { c.setText(String(Math.ceil(left))).setVisible(true).setScale(1 + (left % 1) * 0.5).setAngle(Math.sin(f.now / 90) * 6); }
  else if (left > -0.8) { c.setText('GO!').setVisible(true).setScale(1.3 + Math.sin(f.now / 60) * 0.1).setColor('#ffe66d'); }
  else c.setVisible(false);
  if (s.phase !== scene.phaseKey) {
    scene.phaseKey = s.phase; scene.over.removeAll(true); scene.letters = []; scene.time.removeAllEvents();
    if (s.phase === 'done') win(scene, s, f, v, L);
  }
  if (racing && !scene.shoutedGo && left < -0.1) { scene.shoutedGo = true; for (const b of scene.blobs.values()) poke(b, 4); }
  if (!racing) scene.shoutedGo = false;
}

function win(scene, s, f, v, L) {
  const w = s.horses.find((h) => h.id === s.winner), dw = v.dw;
  const band = scene.add.rectangle(dw / 2, 9, dw, 15, 0xffe66d).setStrokeStyle(1, hex(INK)); scene.over.add(band);
  const t = word(scene, scene.over, dw / 2, 9, `${w ? w.name : '?'} WINS!`, Math.min(7, (dw * 0.9) / 11), '#ee4266'); scene.letters.push(t);
  [band, t].forEach((o, i) => { o.y -= 18; scene.tweens.add({ targets: o, y: o.y + 18, duration: 420, delay: 150 + i * 60, ease: 'Bounce.easeOut' }); });
  const wb = scene.blobs.get(s.winner);
  if (wb) { wb.hat?.setTexture(hatTexture(scene, 'crown')); scene.tweens.add({ targets: wb, baseY: wb.baseY - 8, duration: 230, yoyo: true, repeat: -1, ease: 'Quad.easeOut' }); }
  scene.time.addEvent({ delay: 140, loop: true, callback: () => {
    const c = scene.add.image(Math.random() * L.W.w, -2, 'px').setScale(T * 1.6).setTint(pick([0xffe66d, 0xff6f91, 0x2ee6a8, 0x7b5cff, 0xffffff])); scene.stuff.add(c);
    scene.tweens.add({ targets: c, y: L.W.h + 4, angle: 360, duration: 1500 + Math.random() * 800, onComplete: () => c.destroy() });
  } });
  shout(scene, wb ? wb.x : L.W.w / 2, wb ? wb.y - 14 : L.W.h / 2, pick(SHOUT.yay), CREAM, 6);
}
