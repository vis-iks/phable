// Table hockey on Phaser, Sokpop-style: two loud halves, paddles are blobs that panic when the puck is near, the puck squashes as it flies.
import { sampleBodies } from '../lib/snapshots.js';
import { initKit, tickKit, word, blob, setFace, poke, shout, burst, pill, card, hex, pick, clamp, T, SHOUT } from '../lib/kit.js';
import { INK, pixelTexture } from '../lib/pixel.js';

const WORLD = { kind: 'stripes', a: '#ff9ec7', b: '#ff8fbc', speed: 0.004 };
export const stage = { background: '#ff9ec7', create, update };
const PUCK = ['..oooo..', '.oyyyyo.', 'oyoooyyo', 'oyoooyyo', '.oyyyyo.', '..oooo..'];

function create(scene, f) {
  initKit(scene, f, WORLD);
  pixelTexture(scene, 'puck', PUCK, { o: INK, y: '#ffd23f' });
  Object.assign(scene, { rink: scene.add.graphics(), rinkKey: '', phaseKey: null, lastGoal: 0 });
  scene.world.addAt(scene.rink, 1);
  scene.puck = scene.add.image(0, 0, 'puck').setScale(T * 1.5); scene.world.add(scene.puck);
  scene.score = word(scene, scene.ui, 0, 6, ' ', 7, '#ffffff'); scene.count = word(scene, scene.ui, 0, 0, ' ', 16, '#ffffff');
  scene.pill = pill(scene);
}

function drawRink(scene, s, W) {
  const g = scene.rink.clear(), gy0 = (W.h - s.rink.goalH) / 2;
  g.fillStyle(0x7ae7c7, 1).fillRect(W.w / 2, 0, W.w / 2, W.h);                          // right half is mint, left is pink (the loud background)
  g.lineStyle(1.6, 0xffffff, 1).beginPath().moveTo(W.w / 2, 0).lineTo(W.w / 2, W.h).strokePath();
  g.lineStyle(1.2, 0xffffff, 1).strokeCircle(W.w / 2, W.h / 2, Math.min(W.h * 0.2, 20));
  for (const [x, dir] of [[0, 1], [W.w, -1]]) {
    g.fillStyle(0xee4266, 1).fillRect(dir > 0 ? 0 : W.w - 3, gy0, 3, s.rink.goalH);
    g.lineStyle(1, 0xffffff, 0.8).strokeCircle(x, W.h / 2, s.rink.goalH * 0.75);
  }
  g.lineStyle(2, hex(INK), 1).strokeRect(0, 0, W.w, W.h);
}

function update(scene, f) {
  const s = f.state, W = f.world, v = f.surface.view; if (!v) return;
  const { R, pr } = s, pos = sampleBodies(f.history, f.now - f.delay), key = `${Math.round(W.w)}x${Math.round(W.h)}|${s.players.map((p) => p.id).join()}`;
  if (key !== scene.rinkKey) {
    scene.rinkKey = key; drawRink(scene, s, W); scene.stuff.removeAll(true); scene.blobs.clear();
    s.players.forEach((p) => { const b = blob(scene, p, W.w / 2, W.h / 2, { big: (R * 2) / 12.8 }); b.bob = 0; });
  }
  tickKit(scene, f);
  const pk = pos.get('puck'), me = v, mine = f.touches?.[0];
  if (pk) {
    scene.puck.setPosition(pk.x, pk.y).setVisible(true);
    const sp = Math.hypot(pk.vx ?? 0, pk.vy ?? 0), st = Math.min(0.45, sp * 0.0005);
    scene.puck.setScale(T * (pr / 3) * (1 + st), T * (pr / 3) * (1 - st * 0.7)).setRotation(Math.atan2(pk.vy ?? 0, pk.vx ?? 0));
  }
  for (const pl of s.players) {
    const b = scene.blobs.get(pl.id); if (!b) continue;
    let p = pos.get(pl.id);
    if (pl.id === f.me && mine) p = { x: clamp(mine.x, Math.max(R, me.x + R), Math.min(W.w - R, me.x + me.w - R)), y: clamp(mine.y, Math.max(R, me.y + R), Math.min(W.h - R, me.y + me.h - R)) };     // predicted: at my finger
    if (!p) continue;
    const moved = Math.hypot(p.x - b.x, p.y - b.y);
    b.x = p.x; b.y = p.y; b.lean = clamp((p.x - W.w / 2) * 0, -1, 1);
    const near = pk && Math.hypot(pk.x - p.x, pk.y - p.y) < R + pr + 10;
    if (near && b.face !== 'shock') { poke(b, 3); }
    setFace(scene, b, s.phase === 'goal' ? ((p.x < W.w / 2 ? 0 : 1) === s.goalBy ? 'happy' : 'dead') : near ? 'shock' : moved > 1.2 ? 'strain' : 'normal');
  }
  for (const h of s.hits) if (h.t > scene.lastHit && f.now - h.t < 400) { poke(scene.blobs.values().next().value ?? { sd: 0 }, 0); burst(scene, h.x, h.y, 0xffffff, 5, 12, 2); if (Math.random() < 0.25) shout(scene, h.x, h.y - 6, pick(SHOUT.hit), '#ffffff', 3.4); }
  scene.lastHit = Math.max(scene.lastHit ?? 0, ...s.hits.map((h) => h.t), 0);
  // per-phone HUD
  scene.score.setPosition(v.dw / 2, 6).setText(`${s.score[0]}  -  ${s.score[1]}`);
  const left = (s.startAt - f.now) / 1000, c = scene.count.setPosition(v.dw / 2, v.dh / 2);
  if (left > 0) c.setText(String(Math.ceil(left))).setVisible(true).setScale(1 + (left % 1) * 0.5);
  else if (left > -0.7) c.setText('FACE-OFF!').setVisible(true).setColor('#ffe66d').setScale(1);
  else c.setVisible(false);
  scene.pill.hide();
  if (s.phase !== scene.phaseKey) {
    scene.phaseKey = s.phase; scene.over.removeAll(true); scene.letters = [];
    if (s.phase === 'goal') { card(scene, v, { title: pick(SHOUT.goal), sub: `${s.score[0]} - ${s.score[1]}`, color: s.goalBy ? '#2ee6a8' : '#ff6f91', hold: 1300 }); burst(scene, pk?.x ?? W.w / 2, pk?.y ?? W.h / 2, 0xffe66d, 20, 50); }
    else if (s.phase === 'done') card(scene, v, { title: `${s.winner === 0 ? 'LEFT' : 'RIGHT'} WINS!`, sub: `${s.score[0]} - ${s.score[1]}`, color: s.winner ? '#2ee6a8' : '#ff6f91', hold: 0 });
  }
}
