import { sampleBodies } from '../lib/snapshots.js';
export { stage } from './curling.stage.js';           // Phaser renderer; draw() below is the Canvas 2D fallback
export const hint = 'Pull back anywhere and release to throw';

export function draw(ctx, f) {
  const { state: s, world: W, now, me, surface } = f, g = s.geo;
  const pos = sampleBodies(f.history, now - f.delay);
  const color = (id) => s.players.find((p) => p.id === id)?.color || '#999';
  // ice
  ctx.fillStyle = '#dcebf6'; ctx.fillRect(0, 0, W.w, W.h);
  ctx.strokeStyle = '#b6cfe2'; ctx.lineWidth = 0.4;
  for (let x = 0; x < W.w; x += 15) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, W.h); ctx.stroke(); }
  // house
  [[1, '#2b6cb0'], [0.67, '#f4f8fb'], [0.34, '#f25c6e'], [0.12, '#f4f8fb']].forEach(([k, c]) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(g.hx, g.hy, g.houseR * k, 0, 7); ctx.fill(); });
  ctx.strokeStyle = '#2b3d54aa'; ctx.lineWidth = 0.6;
  ctx.beginPath(); ctx.moveTo(0, g.hy); ctx.lineTo(W.w, g.hy); ctx.moveTo(g.hx, 0); ctx.lineTo(g.hx, W.h); ctx.stroke();
  ctx.strokeStyle = '#f25c6e'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(g.hog, 0); ctx.lineTo(g.hog, W.h); ctx.stroke();
  // hack + curl toggle
  ctx.fillStyle = '#2b3d54'; ctx.beginPath(); ctx.arc(g.hack, g.hy, 1.8, 0, 7); ctx.fill();
  const ic = g.icon, myTurn = s.turn === me;
  ctx.fillStyle = myTurn ? '#ffd84d' : '#9fb4c8'; ctx.beginPath(); ctx.arc(ic.x, ic.y, ic.r, 0, 7); ctx.fill();
  ctx.fillStyle = '#2e1f3e'; ctx.font = `bold ${ic.r * 1.4}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(s.spin > 0 ? '↻' : '↺', ic.x, ic.y + 0.5);

  // slingshot aim (everyone sees it, across all phones)
  if (s.aim && s.phase === 'aim') {
    const a = s.aim, dx = a.x0 - a.x1, dy = a.y0 - a.y1, len = Math.hypot(dx, dy), pw = Math.min(1, len / s.D);
    ctx.strokeStyle = '#2e1f3e'; ctx.lineWidth = 0.8; ctx.setLineDash([2, 2]);
    ctx.beginPath(); ctx.moveTo(a.x0, a.y0); ctx.lineTo(a.x1, a.y1); ctx.stroke(); ctx.setLineDash([]);
    if (len > 6) {
      const ex = g.hack + (dx / len) * (30 + pw * 90), ey = g.hy + (dy / len) * (30 + pw * 90);
      ctx.strokeStyle = `hsl(${120 - pw * 120},80%,40%)`; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(g.hack, g.hy); ctx.lineTo(ex, ey); ctx.stroke();
    }
  }
  // stones
  for (const st of s.stones) {
    const b = pos.get(st.id); if (!b) continue;
    if (surface && !surface.visible(b.x, b.y, g.sr + 3)) continue;
    ctx.fillStyle = '#0003'; ctx.beginPath(); ctx.arc(b.x + 0.8, b.y + 1.2, g.sr, 0, 7); ctx.fill();
    ctx.fillStyle = '#7d8696'; ctx.beginPath(); ctx.arc(b.x, b.y, g.sr, 0, 7); ctx.fill();
    ctx.strokeStyle = '#4a5260'; ctx.lineWidth = 0.7; ctx.stroke();
    ctx.fillStyle = color(st.owner); ctx.beginPath(); ctx.arc(b.x, b.y, g.sr * 0.55, 0, 7); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.moveTo(b.x - Math.cos(b.a) * g.sr * 0.55, b.y - Math.sin(b.a) * g.sr * 0.55); ctx.lineTo(b.x + Math.cos(b.a) * g.sr * 0.55, b.y + Math.sin(b.a) * g.sr * 0.55); ctx.stroke();
  }
  // per-phone HUD (fixed to this phone's own view)
  surface?.screen(ctx, ({ w, h }) => {
    const t = s.players.find((p) => p.id === s.turn);
    ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.font = 'bold 4.2px system-ui'; ctx.lineJoin = 'round';
    const label = (txt, x, y, c) => { ctx.strokeStyle = '#2e1f3e'; ctx.lineWidth = 1.4; ctx.strokeText(txt, x, y); ctx.fillStyle = c; ctx.fillText(txt, x, y); };
    label(`End ${s.end}/${s.ends}`, 3, 3, '#fff');
    if (t) label(`● ${t.name}${t.id === me ? ' (you!)' : ''}  · ${s.stonesLeft} left`, 3, 9, t.color);
    ctx.textAlign = 'right';
    s.players.forEach((p, i) => label(`${p.name} ${p.score}`, w - 3, h - 7 - i * 5.2, p.color));
  });
  if (s.banner) {
    const fs = Math.min(W.h * 0.12, 16);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#000b'; ctx.fillRect(0, W.h / 2 - fs, W.w, fs * 2);
    ctx.fillStyle = '#ffd84d'; ctx.font = `800 ${fs}px system-ui`; ctx.fillText(s.banner, W.w / 2, W.h / 2);
  }
  for (const h of s.hits) { const a = (now - h.t) / 600; if (a < 0 || a > 1) continue; ctx.strokeStyle = `rgba(30,40,60,${1 - a})`; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(h.x, h.y, 2 + a * 10, 0, 7); ctx.stroke(); }
}

// ph = down | move | up; u,v are normalised world coordinates
export function pointer(e) { return { ph: e.type, u: clamp(e.u), v: clamp(e.v) }; }
const clamp = (v) => Math.max(0, Math.min(1, v));
