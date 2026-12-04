// "Juice": the goofy layer. Squash and stretch, googly eyes, wobbly ink outlines, particles, screen shake.
// Everything here is a pure function of (position, velocity, time) so every phone draws the same wobble at the same instant.
// No DOM needed except `paper()`, which is skipped outside a browser.

const TAU = Math.PI * 2;
const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

/** Smooth deterministic noise in [-1, 1] (sum of two sines with seed-dependent phase). */
export const wobble = (seed, t, speed = 1) => (Math.sin(t * speed * 3.1 + hash(seed) * TAU) + Math.sin(t * speed * 5.3 + hash(seed + 9) * TAU)) / 2;

/**
 * Screen shake, as a pure function of the server-timestamped events: every phone gets the same offset at the same time,
 * so the whole table shakes together. Strength comes from `hits` (impacts) and `fx` events of kind boom/goal/splat/smash/clash (clash: a shake with no sound of its own).
 */
export function shakeOffset(state, now, maxMm = 2.4) {
  let amp = 0;
  const add = (t, s, life = 260) => { const age = now - t; if (age >= 0 && age < life) amp += s * (1 - age / life) ** 2; };
  for (const h of state?.hits || []) if (h.s > 0.45) add(h.t, h.s * 0.6);
  for (const e of state?.fx || []) if (e.k === 'boom' || e.k === 'goal' || e.k === 'smash' || e.k === 'splat' || e.k === 'clash') add(e.t, e.s * 1.1, 380);
  amp = Math.min(1, amp) * maxMm;
  if (amp < 0.02) return null;
  return { x: Math.sin(now * 0.12) * amp, y: Math.cos(now * 0.17 + 1.3) * amp };
}

/** Squash/stretch along the direction of travel. Volume-preserving: stretch along, squeeze across. */
export function squash(vx, vy, { k = 0.0007, max = 0.4 } = {}) {
  const sp = Math.hypot(vx, vy), s = Math.min(max, sp * k);
  return { angle: sp > 1 ? Math.atan2(vy, vx) : 0, sx: 1 + s, sy: 1 / (1 + s) };
}
/** Draw `fn()` around (x, y) squashed along (vx, vy). `fn` draws centred on (0,0). `extra` = one-off squash (landing, hit), 0..1. */
export function withSquash(ctx, x, y, vx, vy, fn, opts = {}) {
  const q = squash(vx, vy, opts), ex = opts.extra || 0;
  ctx.save(); ctx.translate(x, y); ctx.rotate(q.angle); ctx.scale(q.sx * (1 - ex * 0.3), q.sy * (1 + ex * 0.3)); ctx.rotate(-q.angle);
  fn(); ctx.restore();
}

/** Googly eyes: whites with pupils that lag behind the body's motion and swing like on a spring. */
export function googlyEyes(ctx, x, y, r, { vx = 0, vy = 0, t = 0, seed = 0, look = null } = {}) {
  const sp = Math.hypot(vx, vy), lx = look ? look.x : sp > 1 ? -vx / sp : 0, ly = look ? look.y : sp > 1 ? -vy / sp : 0;   // pupils lag: they slide backwards
  const swing = Math.min(1, sp / 150), er = r * 0.3, gap = r * 0.36;
  for (const dx of [-gap, gap]) {
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x + dx, y, er, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#2e1f3e'; ctx.lineWidth = er * 0.16; ctx.stroke();
    const px = x + dx + (lx * swing + wobble(seed + dx, t, 2) * 0.35) * er * 0.5, py = y + (ly * swing + wobble(seed + 5 + dx, t, 2) * 0.35 + 0.15) * er * 0.5;
    ctx.fillStyle = '#2e1f3e'; ctx.beginPath(); ctx.arc(px, py, er * 0.5, 0, TAU); ctx.fill();
  }
}

/** A hand-inked circle: wobbly outline that "boils" at ~8 fps, like a flipbook. */
export function inkCircle(ctx, x, y, r, t, { fill, stroke = '#2e1f3e', width = 0.9, seed = 0, wob = 0.07 } = {}) {
  const frame = Math.floor(t / 125), n = 14;
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * TAU, rr = r * (1 + (hash(seed * 13 + i * 7 + frame * 3) - 0.5) * 2 * wob);
    const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
    if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
  }
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.lineJoin = 'round'; ctx.stroke(); }
}
/** A hand-inked rectangle (wobbly corners), same boil. */
export function inkRect(ctx, x, y, w, h, t, { fill, stroke = '#2e1f3e', width = 0.9, seed = 0, wob = 0.6 } = {}) {
  const f = Math.floor(t / 125), j = (i) => (hash(seed * 31 + i * 11 + f * 5) - 0.5) * 2 * wob;
  ctx.beginPath(); ctx.moveTo(x + j(0), y + j(1)); ctx.lineTo(x + w + j(2), y + j(3)); ctx.lineTo(x + w + j(4), y + h + j(5)); ctx.lineTo(x + j(6), y + h + j(7)); ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.lineJoin = 'round'; ctx.stroke(); }
}

let grain = null;
/** Faint paper grain over the whole world (cheap: one tiled 64px pattern). No-op without a DOM. */
export function paper(ctx, W, H, alpha = 0.06) {
  if (typeof document === 'undefined') return;
  if (!grain) {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), img = g.createImageData(64, 64);
    for (let i = 0; i < 64 * 64; i++) { const v = 128 + (hash(i) - 0.5) * 160; img.data.set([v, v, v, 255], i * 4); }
    g.putImageData(img, 0, 0); grain = ctx.createPattern(c, 'repeat');
  }
  ctx.save(); ctx.globalAlpha = alpha; ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = grain;
  ctx.scale(0.25, 0.25); ctx.fillRect(0, 0, W * 4, H * 4); ctx.restore();       // 64 px grain = 16 mm tiles of 0.25 mm specks
}

// ---- particles: local to each phone (cosmetic), spawned from the same timestamped events everywhere -------------
export function burst(list, x, y, color, n = 10, { speed = 60, life = 600, size = 1.4, gravity = 120, now = 0 } = {}) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU, v = speed * (0.4 + Math.random() * 0.8);
    list.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - speed * 0.3, c: color, t0: now, life: life * (0.6 + Math.random() * 0.6), size: size * (0.6 + Math.random()), g: gravity });
  }
  if (list.length > 200) list.splice(0, list.length - 200);
}
export function drawParticles(ctx, list, now) {
  for (let i = list.length - 1; i >= 0; i--) {
    const p = list[i], a = (now - p.t0) / p.life;
    if (a >= 1) { list.splice(i, 1); continue; }
    if (a < 0) continue;
    const s = (now - p.t0) / 1000, x = p.x + p.vx * s, y = p.y + p.vy * s + 0.5 * p.g * s * s;
    ctx.globalAlpha = 1 - a * a; ctx.fillStyle = p.c; ctx.beginPath(); ctx.arc(x, y, p.size * (1 - a * 0.5), 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** Events in `list` (state.fx) newer than `seen.t` that are still fresh; advances `seen`. Use once per frame per game. */
export function newEvents(list, seen, now, maxAge = 500) {
  const out = [];
  for (const e of list || []) if (e.t > (seen.t || 0) && now - e.t < maxAge) out.push(e);
  for (const e of list || []) if (e.t > (seen.t || 0)) seen.t = e.t;
  return out;
}
