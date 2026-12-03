// Bumper Arena on Phaser: wobbly blobs shove each other off a floor floating in a lava world.
import { sampleBodies } from '../lib/snapshots.js';
import { newEvents } from '../lib/juice.js';
import { initKit, tickKit, word, blob, setFace, poke, shout, burst, pill, card, hex, pick, SHOUT } from '../lib/kit.js';
import { INK, hatTexture } from '../lib/pixel.js';
import { predictMine } from './bumper.js';

const WORLD = { kind: 'stripes', a: '#ff5d3a', b: '#e8452a', speed: 0.004 };
export const stage = { background: '#ff5d3a', create, update };

function create(scene, f) {
  initKit(scene, f, WORLD);
  Object.assign(scene, { floor: scene.add.graphics(), lives: scene.add.graphics(), arenaKey: '', seenFx: {}, phaseKey: '', tags: new Map() });
  scene.world.addAt(scene.floor, 1); scene.world.add(scene.lives);
  scene.pill = pill(scene);
  scene.count = word(scene, scene.ui, 0, 0, ' ', 22, '#ffffff');
}

function drawFloor(scene, s) {
  const A = s.arena, g = scene.floor.clear();
  g.fillStyle(hex(INK), 0.5).fillRoundedRect(A.x + 1.5, A.y + 2, A.w, A.h, 6);
  g.fillStyle(0x3b4a8c, 1).fillRoundedRect(A.x, A.y, A.w, A.h, 6);
  for (let x = A.x, i = 0; x < A.x + A.w; x += 20, i++) for (let y = A.y, j = 0; y < A.y + A.h; y += 20, j++) if ((i + j) % 2) g.fillStyle(0x34417d, 1).fillRect(x, y, Math.min(20, A.x + A.w - x), Math.min(20, A.y + A.h - y));
  g.lineStyle(1.6, hex(INK), 1).strokeRoundedRect(A.x, A.y, A.w, A.h, 6);
  for (const p of s.statics) { g.fillStyle(hex(INK), 0.5).fillCircle(p.x + 1, p.y + 1.4, p.r); g.fillStyle(0xc8cfe6, 1).fillCircle(p.x, p.y, p.r).fillStyle(0xffffff, 1).fillCircle(p.x - p.r * 0.3, p.y - p.r * 0.3, p.r * 0.35).lineStyle(0.8, hex(INK), 1).strokeCircle(p.x, p.y, p.r); }
}

function update(scene, f) {
  const s = f.state, v = f.surface.view; if (!v || !s.arena) return;
  const ak = `${s.arena.x},${s.arena.y},${s.arena.w},${s.arena.h},${s.statics.length}`;
  if (ak !== scene.arenaKey) { scene.arenaKey = ak; drawFloor(scene, s); }
  tickKit(scene, f);
  const pos = sampleBodies(f.history, f.now - f.delay), mine = predictMine(f, s), R = s.R, L = scene.lives.clear();
  const alive = new Set();
  for (const pl of s.players) {
    const b = (pl.id === f.me && mine) || pos.get(pl.id); if (!b) continue;
    alive.add(pl.id);
    let o = scene.blobs.get(pl.id);
    if (!o) { o = blob(scene, pl, b.x, b.y, { big: (R * 2.2) / 12.8 }); o.bob = 0; o.tag = word(scene, scene.stuff, 0, 0, pl.name + (pl.id === f.me ? ' *' : ''), 3.4, '#ffffff'); }
    const vx = b.vx ?? 0, vy = b.vy ?? 0, sp = Math.hypot(vx, vy);
    o.x = b.x; o.y = b.y; o.lean = Math.max(-18, Math.min(18, vx * 0.05));
    setFace(scene, o, s.phase === 'done' ? (pl.id === s.winner ? 'happy' : 'dead') : sp > 120 ? 'shock' : sp > 20 ? 'strain' : 'normal');
    o.tag.setPosition(b.x, b.y - R - 3.5);
    for (let i = 0; i < pl.lives; i++) L.fillStyle(hex(pl.color), 1).fillCircle(b.x + (i - (pl.lives - 1) / 2) * 3.4, b.y + R + 3.5, 1.2).lineStyle(0.4, hex(INK), 1).strokeCircle(b.x + (i - (pl.lives - 1) / 2) * 3.4, b.y + R + 3.5, 1.2);
  }
  for (const [id, o] of scene.blobs) if (!alive.has(id)) { o.tag?.destroy(); scene.blobs.delete(id); o.destroy(); }
  for (const h of newEvents(s.hits, scene.seenHits ||= {}, f.now, 600)) { burst(scene, h.x, h.y, 0xffffff, 4, 18, 2); for (const o of scene.blobs.values()) if (Math.hypot(o.x - h.x, o.y - h.y) < R * 2) poke(o, 2 + h.s * 4); }
  for (const e of newEvents(s.fx, scene.seenFx, f.now)) if (e.k === 'splat') { burst(scene, e.x, e.y, hex(e.c || '#ffffff'), 14, 40, 6); shout(scene, e.x, e.y - 8, pick(SHOUT.splat), '#ffe66d', 5); }
  const me = s.players.find((p) => p.id === f.me);
  if (me && s.phase !== 'done') scene.pill.set(`${me.name} *`, me.color); else scene.pill.hide();
  const left = (s.startAt - f.now) / 1000, c = scene.count;
  c.setPosition(v.dw / 2, v.dh / 2);
  if (left > 0) c.setText(String(Math.ceil(left))).setVisible(true).setScale(1 + (left % 1) * 0.5).setAngle(Math.sin(f.now / 90) * 6);
  else if (left > -0.7) c.setText('GO!').setVisible(true).setColor('#ffe66d').setScale(1.3);
  else c.setVisible(false);
  if (s.phase !== scene.phaseKey) {
    scene.phaseKey = s.phase; scene.over.removeAll(true); scene.letters = [];
    if (s.phase === 'done') {
      const w = s.players.find((p) => p.id === s.winner), wb = scene.blobs.get(s.winner);
      if (wb) wb.hat?.setTexture(hatTexture(scene, 'crown'));
      card(scene, v, { title: w ? `${w.name} WINS!` : 'DRAW!', color: '#ee4266', hold: 0 });
    }
  }
}
