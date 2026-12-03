// Curling on Phaser: stones are grumpy blobs wearing their thrower's colour; the house is a loud target.
import { sampleBodies } from '../lib/snapshots.js';
import { newEvents } from '../lib/juice.js';
import { initKit, tickKit, word, blob, setFace, poke, burst, pill, card, hex } from '../lib/kit.js';
import { INK } from '../lib/pixel.js';

const WORLD = { kind: 'check', a: '#bde0fe', b: '#a9d2f7', speed: 0.002 };
export const stage = { background: '#bde0fe', create, update };

function create(scene, f) {
  initKit(scene, f, WORLD);
  Object.assign(scene, { house: scene.add.graphics(), aim: scene.add.graphics(), houseKey: '', seenHits: {}, bannerKey: '' });
  scene.world.addAt(scene.house, 1); scene.world.add(scene.aim);
  scene.pill = pill(scene); scene.top = word(scene, scene.ui, 0, 0, ' ', 3.8, '#ffffff'); scene.rows = [];
}

function drawHouse(scene, g) {
  const h = scene.house.clear();
  [[1, 0x4361ee], [0.67, 0xffffff], [0.34, 0xee4266], [0.12, 0xffffff]].forEach(([k, c]) => h.fillStyle(c, 1).fillCircle(g.hx, g.hy, g.houseR * k));
  h.lineStyle(1, hex(INK), 0.6).strokeCircle(g.hx, g.hy, g.houseR);
  h.lineStyle(0.6, hex(INK), 0.35).beginPath().moveTo(0, g.hy).lineTo(g.hx * 2, g.hy).moveTo(g.hx, 0).lineTo(g.hx, g.hy * 2).strokePath();
  h.lineStyle(1.6, 0xee4266, 1).beginPath().moveTo(g.hog, 0).lineTo(g.hog, g.hy * 2).strokePath();
  h.fillStyle(hex(INK), 1).fillCircle(g.hack, g.hy, 1.8);
}

function update(scene, f) {
  const s = f.state, W = f.world, v = f.surface.view, g = s.geo; if (!v) return;
  const hk = `${Math.round(W.w)}x${Math.round(W.h)}|${g.hx}|${g.hy}`;
  if (hk !== scene.houseKey) { scene.houseKey = hk; drawHouse(scene, g); }
  const pos = sampleBodies(f.history, f.now - f.delay), color = (id) => s.players.find((p) => p.id === id)?.color || '#999999';
  tickKit(scene, f);
  const alive = new Set();
  for (const st of s.stones) {
    const b = pos.get(st.id); if (!b) continue;
    alive.add(st.id);
    let o = scene.blobs.get(st.id);
    if (!o) { o = blob(scene, { id: st.id, name: st.owner, color: color(st.owner) }, b.x, b.y, { big: (g.sr * 2.1) / 12.8 }); o.bob = 0; }
    const sp = Math.hypot(b.vx ?? 0, b.vy ?? 0);
    o.x = b.x; o.y = b.y; o.lean = (b.a * 180) / Math.PI;
    setFace(scene, o, sp > 25 ? 'shock' : sp > 3 ? 'strain' : 'normal');
  }
  for (const [id, o] of scene.blobs) if (!alive.has(id)) { scene.blobs.delete(id); o.destroy(); }
  for (const h of newEvents(s.hits, scene.seenHits, f.now, 600)) { burst(scene, h.x, h.y, 0xffffff, 6, 16, 2); for (const o of scene.blobs.values()) if (Math.hypot(o.x - h.x, o.y - h.y) < g.sr * 3) poke(o, 4); }
  // slingshot aim: dotted band that turns from green to red with power
  const A = scene.aim.clear();
  if (s.aim && s.phase === 'aim') {
    const a = s.aim, dx = a.x0 - a.x1, dy = a.y0 - a.y1, len = Math.hypot(dx, dy), pw = Math.min(1, len / s.D), col = pw < 0.5 ? 0x2ee6a8 : pw < 0.8 ? 0xffe66d : 0xee4266;
    A.lineStyle(0.8, hex(INK), 0.8).beginPath().moveTo(a.x0, a.y0).lineTo(a.x1, a.y1).strokePath();
    if (len > 6) { const ex = g.hack + (dx / len) * (30 + pw * 90), ey = g.hy + (dy / len) * (30 + pw * 90); for (let k = 0; k <= 10; k++) A.fillStyle(col, 1).fillCircle(g.hack + (ex - g.hack) * (k / 10), g.hy + (ey - g.hy) * (k / 10), 1.1 + pw * 0.6); }
  }
  // HUD
  const turn = s.players.find((p) => p.id === s.turn);
  if (turn) scene.pill.set(`${turn.name}${turn.id === f.me ? ' (YOU!)' : ''}  ${s.stonesLeft} left`, turn.color); else scene.pill.hide();
  scene.top.setPosition(v.dw / 2, 14).setText(`END ${s.end}/${s.ends}`);
  scene.rows.forEach((r) => r.destroy()); scene.rows = [];
  s.players.forEach((p, i) => scene.rows.push(word(scene, scene.ui, v.dw - 4, v.dh - 6 - i * 5.4, `${p.name} ${p.score}`, 3.8, p.color).setOrigin(1)));
  const bk = s.banner || '';
  if (bk !== scene.bannerKey) { scene.bannerKey = bk; scene.over.removeAll(true); scene.letters = []; if (bk) card(scene, v, { title: bk, color: '#7b5cff', hold: 1800 }); }
  if (s.turn !== scene.lastTurn) { scene.lastTurn = s.turn; for (const o of scene.blobs.values()) poke(o, 1); }
}
