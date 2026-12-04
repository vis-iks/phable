import { sampleBodies } from '../lib/snapshots.js';
import { predict } from '../shared/bumper-model.js';
import { withSquash, googlyEyes, burst, drawParticles, newEvents, paper } from '../lib/juice.js';
const parts = [], seen = {};
export { stage } from './bumper.stage.js';
export const hint = 'Touch to steer & lunge';

export function draw(ctx, f) {
  const { state: s, now, me, surface } = f;
  const pos = sampleBodies(f.history, now - f.delay);     // same server instant on every phone
  const mine = predictMine(f, s);                         // my own bumper: authoritative snapshot + my unacknowledged inputs
  const A = s.arena;
  // lava outside the arena, arena floor inside
  ctx.fillStyle = '#2a0f14'; ctx.fillRect(-1000, -1000, 4000, 4000);
  ctx.fillStyle = '#1b2233'; roundRect(ctx, A.x, A.y, A.w, A.h, 6); ctx.fill();
  ctx.strokeStyle = '#ff4d5e'; ctx.lineWidth = 1.2; roundRect(ctx, A.x, A.y, A.w, A.h, 6); ctx.stroke();
  ctx.strokeStyle = '#ffffff0d'; ctx.lineWidth = 0.4;
  for (let x = A.x; x < A.x + A.w; x += 20) { ctx.beginPath(); ctx.moveTo(x, A.y); ctx.lineTo(x, A.y + A.h); ctx.stroke(); }
  for (let y = A.y; y < A.y + A.h; y += 20) { ctx.beginPath(); ctx.moveTo(A.x, y); ctx.lineTo(A.x + A.w, y); ctx.stroke(); }

  // pegs
  for (const p of s.statics) {
    const g = ctx.createRadialGradient(p.x - p.r * 0.3, p.y - p.r * 0.3, 1, p.x, p.y, p.r);
    g.addColorStop(0, '#9aa4bd'); g.addColorStop(1, '#3b4560');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
  }
  // hit sparks (timestamped on the server => appear together on every phone)
  for (const h of s.hits) {
    const age = (now - h.t) / 600; if (age < 0 || age > 1) continue;
    ctx.strokeStyle = `rgba(255,255,255,${1 - age})`; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(h.x, h.y, 3 + age * (8 + h.s * 14), 0, 7); ctx.stroke();
  }
  // bumpers
  const R = s.R;
  for (const pl of s.players) {
    const b = (pl.id === me && mine) || pos.get(pl.id); if (!b) continue;
    if (surface && !surface.visible(b.x, b.y, R * 2)) continue;
    ctx.fillStyle = '#0006'; ctx.beginPath(); ctx.arc(b.x + 1.2, b.y + 1.8, R, 0, 7); ctx.fill();
    const vx = b.vx ?? 0, vy = b.vy ?? 0;
    withSquash(ctx, b.x, b.y, vx, vy, () => {                   // squash & stretch along the direction of travel
      const g = ctx.createRadialGradient(-R * 0.35, -R * 0.35, 1, 0, 0, R);
      g.addColorStop(0, '#fff'); g.addColorStop(0.25, pl.color); g.addColorStop(1, shade(pl.color));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, R, 0, 7); ctx.fill();
      ctx.strokeStyle = '#2e1f3e'; ctx.lineWidth = 0.7; ctx.stroke();
    }, { k: 0.0006, max: 0.35 });
    googlyEyes(ctx, b.x, b.y - R * 0.1, R, { vx, vy, t: now, seed: pl.id.length + pl.name.length });
    if (pl.id === me) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(b.x, b.y, R + 2, 0, 7); ctx.stroke(); }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.font = `bold ${R * 0.5}px system-ui`;
    ctx.fillText(pl.name, b.x, b.y - R - 3);
    for (let i = 0; i < pl.lives; i++) { ctx.fillStyle = pl.color; ctx.beginPath(); ctx.arc(b.x + (i - (pl.lives - 1) / 2) * 3.4, b.y + R + 3.5, 1.2, 0, 7); ctx.fill(); }
  }
  for (const e of newEvents(s.fx, seen, now)) if (e.k === 'splat') burst(parts, e.x, e.y, e.c || '#fff', 16, { speed: 90, now: e.t });
  drawParticles(ctx, parts, now);
  paper(ctx, f.world.w, f.world.h, 0.05);
  // HUD in the arena's centre-top: scores, countdown, winner
  const W = f.world, cx = W.w / 2, cy = W.h / 2;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const left = (s.startAt - now) / 1000, fs = Math.min(W.w, W.h) * 0.3;
  if (left > 0) { ctx.fillStyle = '#fff'; ctx.font = `800 ${fs}px system-ui`; ctx.fillText(Math.ceil(left), cx, cy); }
  else if (left > -0.7) { ctx.fillStyle = '#ffd84d'; ctx.font = `800 ${fs * 0.5}px system-ui`; ctx.fillText('GO!', cx, cy); }
  if (s.phase === 'done') {
    const w = s.players.find((p) => p.id === s.winner), t = Math.min(W.w, W.h) * 0.11;
    ctx.fillStyle = '#000b'; ctx.fillRect(0, cy - t * 1.1, W.w, t * 2.2);
    ctx.fillStyle = '#ffd84d'; ctx.font = `800 ${t}px system-ui`; ctx.fillText(w ? `🏆 ${w.name} wins!` : 'Draw!', cx, cy);
  }
}

// Touch = target point (u,v are normalised world coords); a fresh touch is a lunge.
export function pointer(e) {
  if (e.type === 'up') return { up: 1 };
  return { u: clamp01(e.u), v: clamp01(e.v), down: e.type === 'down' ? 1 : 0 };
}

const clamp01 = (v) => Math.max(0, Math.min(1, v));
function roundRect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
function shade(hex) { const n = parseInt(hex.slice(1), 16); const f = (v) => Math.round(v * 0.35); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; }

// ---- client-side prediction of my own bumper --------------------------------------------------
// Rendering my bumper from interpolated snapshots would show it ~RTT/2 + interpolation delay in the past.
// Instead: take the newest snapshot, replay my not-yet-acknowledged inputs on top (shared movement law), and
// low-pass the visual error so corrections (e.g. a collision the prediction could not know about) glide.
let vis = null;
export function predictMine(f, s) {
  const last = f.history[f.history.length - 1], me = f.me;
  if (!last || s.phase !== 'racing' || !f.client) { vis = null; return null; }
  const b = last.state.bodies.find((r) => r[0] === me);
  if (!b) { vis = null; return null; }
  const p = predict({ x: b[1], y: b[2], vx: b[4], vy: b[5], t: last.t }, f.client.inputLog, f.client.ack, f.now, f.world, { statics: s.statics, R: s.R });
  if (!vis || Math.hypot(p.x - vis.x, p.y - vis.y) > 14) vis = { x: p.x, y: p.y };       // big error: snap
  else { vis.x += (p.x - vis.x) * 0.45; vis.y += (p.y - vis.y) * 0.45; }
  return { x: vis.x, y: vis.y };
}
