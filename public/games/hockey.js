import { withSquash } from '../lib/juice.js';
import { sampleBodies } from '../lib/snapshots.js';
export { stage } from './hockey.stage.js';           // Phaser renderer; draw() below is the Canvas 2D fallback
export const hint = 'Move your paddle with your finger';
export const moveInterval = 16; // send finger moves at ~60 Hz

export function draw(ctx, f) {
  const { state: s, world: W, now, me, surface, touches } = f, { R, pr } = s;
  const pos = sampleBodies(f.history, now - f.delay);
  // ice + markings
  ctx.fillStyle = '#e9f3fb'; ctx.fillRect(-5, -5, W.w + 10, W.h + 10);
  ctx.strokeStyle = '#f25c6e'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(W.w / 2, 0); ctx.lineTo(W.w / 2, W.h); ctx.stroke();
  ctx.strokeStyle = '#2b6cb0'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.arc(W.w / 2, W.h / 2, Math.min(W.h * 0.2, 20), 0, 7); ctx.stroke();
  const gy0 = (W.h - s.rink.goalH) / 2;
  for (const [x, dir] of [[0, 1], [W.w, -1]]) {                    // goal mouths + creases
    ctx.fillStyle = '#d6454544'; ctx.fillRect(dir > 0 ? 0 : W.w - 3, gy0, 3, s.rink.goalH);
    ctx.strokeStyle = '#2b6cb055'; ctx.lineWidth = 0.7; ctx.beginPath(); ctx.arc(x, W.h / 2, s.rink.goalH * 0.75, dir > 0 ? -Math.PI / 2 : Math.PI / 2, dir > 0 ? Math.PI / 2 : -Math.PI / 2 + 2 * Math.PI); ctx.stroke();
  }
  ctx.strokeStyle = '#2e1f3e'; ctx.lineWidth = 1.6; ctx.strokeRect(0, 0, W.w, W.h);

  // local prediction: my own paddle is drawn at my finger (clamped like the server does), not where the server last saw it
  const v = surface?.view, mine = touches && touches[0];
  const predicted = (id) => {
    if (id !== me || !mine || !v) return null;
    return { x: clamp(mine.x, Math.max(R, v.x + R), Math.min(W.w - R, v.x + v.w - R)), y: clamp(mine.y, Math.max(R, v.y + R), Math.min(W.h - R, v.y + v.h - R)) };
  };
  for (const pl of s.players) {
    const b = predicted(pl.id) || pos.get(pl.id); if (!b) continue;
    if (surface && !surface.visible(b.x, b.y, R + 2)) continue;
    ctx.fillStyle = '#0003'; ctx.beginPath(); ctx.arc(b.x + 0.8, b.y + 1.2, R, 0, 7); ctx.fill();
    ctx.fillStyle = pl.color; ctx.beginPath(); ctx.arc(b.x, b.y, R, 0, 7); ctx.fill();
    ctx.fillStyle = '#0003'; ctx.beginPath(); ctx.arc(b.x, b.y, R * 0.55, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff6'; ctx.beginPath(); ctx.arc(b.x - R * 0.3, b.y - R * 0.3, R * 0.25, 0, 7); ctx.fill();
    if (pl.id === me) { ctx.strokeStyle = '#2e1f3e'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.arc(b.x, b.y, R + 1.5, 0, 7); ctx.stroke(); }
  }
  const pk = pos.get('puck');
  if (pk && (!surface || surface.visible(pk.x, pk.y, pr + 2))) {
    withSquash(ctx, pk.x, pk.y, pk.vx ?? 0, pk.vy ?? 0, () => {         // the puck stretches when it flies
      ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(0, 0, pr, 0, 7); ctx.fill();
      ctx.strokeStyle = '#ffd84d'; ctx.lineWidth = 0.7; ctx.stroke();
    }, { k: 0.0005, max: 0.45 });
  }
  for (const h of s.hits) { const a = (now - h.t) / 500; if (a < 0 || a > 1) continue; ctx.strokeStyle = `rgba(30,40,60,${1 - a})`; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.arc(h.x, h.y, 2 + a * 9, 0, 7); ctx.stroke(); }

  // scoreboard fixed to each phone's top, big banners in world space (spanning phones)
  surface?.screen(ctx, ({ w }) => {                      // upright for whoever holds this phone, however it is turned
    ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.font = 'bold 6px system-ui'; ctx.fillStyle = '#2e1f3e';
    ctx.fillText(`${s.score[0]}  –  ${s.score[1]}`, w / 2, 2);
  });
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const left = (s.startAt - now) / 1000, fs = Math.min(W.h * 0.5, 40);
  if (left > 0) { ctx.fillStyle = '#2e1f3e'; ctx.font = `800 ${fs}px system-ui`; ctx.fillText(Math.ceil(left), W.w / 2, W.h / 2); }
  else if (left > -0.7) { ctx.fillStyle = '#f25c6e'; ctx.font = `800 ${fs * 0.6}px system-ui`; ctx.fillText('FACE-OFF!', W.w / 2, W.h / 2); }
  if (s.phase === 'goal' || s.phase === 'done') {
    const t = Math.min(W.h * 0.2, 18);
    ctx.fillStyle = '#000b'; ctx.fillRect(0, W.h / 2 - t, W.w, t * 2);
    ctx.fillStyle = '#ffd84d'; ctx.font = `800 ${t}px system-ui`;
    ctx.fillText(s.phase === 'done' ? `🏆 ${s.winner === 0 ? 'Left' : 'Right'} side wins!` : '🚨 GOAL!', W.w / 2, W.h / 2);
  }
}

// finger position (normalised world coords); lifting the finger parks the paddle
export function pointer(e) { return e.type === 'up' ? { up: 1 } : { u: clamp(e.u, 0, 1), v: clamp(e.v, 0, 1) }; }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
