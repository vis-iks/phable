// The parts of a mount that are alive: trunks and long tails. They are not in the sprite sheet. Each is a Dangle (a hanging chain with physics) drawn every
// frame as hard pixels on a small canvas that lies exactly over the mount sprite. They swing and stream back when the animal runs, and they have moods of
// their own: a trunk sniffs the grass, salutes, scratches behind an ear, points ahead in the charge and trumpets straight up when the lances hit.
// Looks only: every phone runs its own, the duel does not read any of it.
import { Dangle } from '../lib/dangle.js';
import { MW, MH, MG } from './joust.art.js';

const pick = (list) => list[Math.floor(Math.random() * list.length)], rnd = Math.round;
/** A part from its spec ({kind, x, y, len, w0, w1, colour, rim, tuft} in mount canvas pixels, animal facing right). */
function part(s) {
  const trunk = s.kind === 'trunk', d = new Dangle({ segments: Math.max(3, rnd(s.len / 2.2)), length: s.len, stiff: trunk ? 0.4 : 0.2, drag: trunk ? 0.94 : 0.9, gravity: trunk ? 300 : 220 });
  d.reset(s.x, s.y); return { ...s, d, mood: null, until: 0, next: 600 + Math.random() * 2500 };
}
/** The live layer of one mount: a canvas texture the size of a mount frame and the parts on it. */
export function makeLive(scene, key) {
  const tex = scene.textures.exists(key) ? scene.textures.get(key) : scene.textures.createCanvas(key, MW, MH);
  return { key, tex, parts: [], speed: 0, shockT: -1e9, sig: '' };
}
/** Give the layer the parts of this animal (from mountLive in the art). Does nothing if they are the same as before. */
export function setParts(L, specs, sig) { if (sig === L.sig) return; L.sig = sig; L.parts = specs.map(part); }

/** Where a part wants its tip right now, and how hard: [x, y, pull] or null to just hang. */
function wish(p, c, L) {
  const t = c.now, s = Math.sin, shocked = t - L.shockT < 900;
  if (p.kind === 'trunk') {
    if (shocked) return [p.x + 2 + s(t / 40) * 1.5, p.y - p.len, 1];                                  // trumpet
    if (c.cheer) return [p.x + 4 + s(t / 110) * 3, p.y - p.len * 0.8, 1];                              // wave
    if (c.running) return [p.x + p.len * 0.85, p.y - p.len * 0.15 + s(t / 70) * 1.2, 0.45];            // point it at the enemy like a second lance
    if (p.mood === 'sniff') return [p.x + 4 + s(t / 85) * 2, MG - 1, 0.75];
    if (p.mood === 'salute') return [p.x + 5, p.y - p.len * 0.75 + s(t / 120) * 1.5, 1];
    if (p.mood === 'scratch') return [p.x - p.len * 0.8, p.y - p.len * 0.45 + s(t / 60) * 1.3, 1];
    return null;
  }
  if (shocked) return [p.x - p.len, p.y - 2, 1];                                                      // a tail stands straight out in a fright
  if (c.cheer) return [p.x - p.len * 0.5 + s(t / 60) * 3, p.y - p.len * 0.7, 0.9];
  if (p.mood === 'flag') return [p.x - p.len * 0.4, p.y - p.len * 0.8, 0.9];
  return null;
}
/** Advance the parts. c: { now (ms), dt (s), speed (art pixels per second, forward), running, bob (pixels up), shock (true in the frame of the hit), cheer }. */
export function stepLive(L, c) {
  if (!L.parts.length) return;
  if (c.shock) L.shockT = c.now;
  const dt = Math.min(0.05, c.dt || 0.016), acc = (c.speed - L.speed) / dt; L.speed = c.speed;
  for (const p of L.parts) {
    if (!c.running && c.now > p.next) {                                                               // a new mood now and then
      p.mood = pick(p.kind === 'trunk' ? ['sniff', 'salute', 'scratch', 'swing', 'swing'] : ['swish', 'swish', 'flag']); p.until = c.now + 1100 + Math.random() * 1300; p.next = p.until + 1200 + Math.random() * 3200;
      if (p.mood === 'swing' || p.mood === 'swish') p.d.kick((Math.random() < 0.5 ? -1 : 1) * (p.kind === 'trunk' ? 0.9 : 1.4), -0.3);
    }
    if (c.now > p.until || c.running) p.mood = null;
    const w = wish(p, c, L), wind = { x: -c.speed * 5 - Math.max(-900, Math.min(900, acc)) * 0.6, y: c.running ? Math.sin(c.now / 55 + p.x) * 220 : 0 };
    p.d.step(dt, { x: p.x, y: p.y - (c.bob || 0) }, { wind, floor: MG - 1, target: w ? { x: w[0], y: w[1] - (c.bob || 0) } : null, pull: w ? w[2] : 0 });
  }
}
/** Paint the parts as hard pixels: squares along each chain, a rim of the animal's own dark shade first, then the colour, then a tuft. */
export function drawLive(L) {
  const g = L.tex.context; g.clearRect(0, 0, MW, MH);
  if (!L.parts.length) { L.tex.refresh(); return; }
  for (const pass of [0, 1]) for (const p of L.parts) {
    const P = p.d.pts, n = P.length - 1; g.fillStyle = pass ? p.colour : p.rim;
    for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) {
      const t = (i + k / 4) / n, x = P[i].x + (P[i + 1].x - P[i].x) * (k / 4), y = P[i].y + (P[i + 1].y - P[i].y) * (k / 4), w = Math.max(1, rnd(p.w0 + (p.w1 - p.w0) * t));
      if (pass) g.fillRect(rnd(x - w / 2), rnd(y - w / 2), w, w); else if (t > 0.15) g.fillRect(rnd(x - w / 2) - 1, rnd(y - w / 2) - 1, w + 2, w + 2);
    }
    const e = P[n], w = Math.max(1, rnd(p.w1)) + (p.tuft ? 2 : 0);
    if (pass) { g.fillStyle = p.tuft || p.colour; g.fillRect(rnd(e.x - w / 2), rnd(e.y - w / 2), w, w); } else g.fillRect(rnd(e.x - w / 2) - 1, rnd(e.y - w / 2) - 1, w + 2, w + 2);
  }
  L.tex.refresh();
}
