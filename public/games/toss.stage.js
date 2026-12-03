// Toss on Phaser: every ball is a bouncy blob. Position is closed-form from the server clock, so no per-frame traffic.
import { initKit, tickKit, word, blob, setFace, poke, shout, burst, hex, pick, clamp, T } from '../lib/kit.js';
import { ballAt } from './toss.js';

const WORLD = { kind: 'check', a: '#4cc9f0', b: '#3bb5dc', speed: 0.006 };
export const stage = { background: '#4cc9f0', create, update };

function create(scene, f) {
  initKit(scene, f, WORLD);
  scene.hint = word(scene, scene.ui, 0, 0, 'flick a ball across the table!', 4.4, '#ffffff');
  scene.walls = scene.add.graphics(); scene.world.add(scene.walls); scene.wallKey = '';
}

function update(scene, f) {
  const s = f.state, W = f.world, v = f.surface.view; if (!v) return;
  const wk = `${Math.round(W.w)}x${Math.round(W.h)}`;
  if (wk !== scene.wallKey) { scene.wallKey = wk; scene.walls.clear().lineStyle(1.6, 0x1a1c2c, 1).strokeRect(0.8, 0.8, W.w - 1.6, W.h - 1.6); }
  tickKit(scene, f);
  const alive = new Set();
  for (const b of s.balls) {
    alive.add(b.id);
    const p = ballAt(b, W, f.now), age = (f.now - b.t0) / b.life;
    let o = scene.blobs.get(b.id);
    if (!o) {                                                                           // thrown: pop in with a puff and a shout
      o = blob(scene, { id: b.id, name: String(b.id), color: b.color }, p.x, p.y, { big: 1.4, key: b.id }); o.bob = 0; o.px = p.x; o.py = p.y; o.spin = (Math.random() - 0.5) * 0.5;
      o.setScale(0); scene.tweens.add({ targets: o, scale: T * 1.4, duration: 180, ease: 'Back.easeOut' }); burst(scene, p.x, p.y, hex(b.color), 6, 18);
      if (Math.random() < 0.35) shout(scene, p.x, p.y - 10, pick(['WHEE!', 'YEET!', 'FLING!']), '#ffffff', 4);
    }
    if ((p.x - o.px) * (o.px - (o.ppx ?? o.px)) < 0 || (p.y - o.py) * (o.py - (o.ppy ?? o.py)) < 0) { if (f.now - (o.lastBonk || 0) > 300) { o.lastBonk = f.now; poke(o, 3); burst(scene, p.x, p.y, 0xffffff, 3, 10, 2); } }      // direction flipped: it bounced
    o.ppx = o.px; o.ppy = o.py; o.px = p.x; o.py = p.y;
    o.x = p.x; o.y = p.y; o.lean = ((f.now - b.t0) * o.spin) % 360;
    setFace(scene, o, age > 0.85 ? 'dead' : f.now - b.t0 < 500 ? 'shock' : 'happy');
    o.setAlpha(age > 0.8 ? Math.max(0, 1 - (age - 0.8) / 0.2) : 1);
  }
  for (const [id, o] of scene.blobs) if (!alive.has(id)) { scene.blobs.delete(id); scene.tweens.add({ targets: o, scale: 0, duration: 120, onComplete: () => o.destroy() }); }
  scene.hint.setPosition(v.dw / 2, 8).setAlpha(s.balls.length ? clamp(1 - s.balls.length / 3, 0, 1) : 1);
}
