export { stage } from './toss.stage.js';           // Phaser renderer; draw() below is the Canvas 2D fallback
export const hint = 'Flick to throw a ball';
const R = 9;
const reflect = (p, L) => { const m = ((p % (2 * L)) + 2 * L) % (2 * L); return m <= L ? m : 2 * L - m; };

/** Closed-form bouncing: position at server time `now`, no per-frame state needed. */
export function ballAt(b, W, now) {
  const dt = Math.max(0, (now - b.t0) / 1000);
  return {
    x: R + reflect(b.x - R + b.vx * dt, W.w - 2 * R),
    y: R + reflect(b.y - R + b.vy * dt, W.h - 2 * R),
  };
}

export function draw(ctx, f) {
  const { state: s, world: W, now, surface } = f;
  // faint grid so you can see the world is continuous
  ctx.strokeStyle = '#ffffff10'; ctx.lineWidth = 0.4;
  for (let x = 0; x < W.w; x += 20) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, W.h); ctx.stroke(); }
  for (let y = 0; y < W.h; y += 20) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W.w, y); ctx.stroke(); }
  ctx.strokeStyle = '#ffffff40'; ctx.lineWidth = 1; ctx.strokeRect(0.5, 0.5, W.w - 1, W.h - 1);
  for (const b of s.balls) {
    const p = ballAt(b, W, now);
    if (surface && !surface.visible(p.x, p.y, R + 6)) continue;
    const age = (now - b.t0) / b.life, fade = age > 0.8 ? 1 - (age - 0.8) / 0.2 : 1;
    ctx.globalAlpha = Math.max(0, fade);
    const g = ctx.createRadialGradient(p.x - 3, p.y - 3, 1, p.x, p.y, R);
    g.addColorStop(0, '#fff'); g.addColorStop(0.3, b.color); g.addColorStop(1, '#000a');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, 7); ctx.fill();
    ctx.globalAlpha = 1;
  }
}

// Swipe -> throw. u,v are normalised world coords; vx,vy world mm/s.
export function pointer(e) {
  if (e.type !== 'up') return null;
  return { u: e.u, v: e.v, vx: e.vx, vy: e.vy };
}
