import { makePath, pathAt } from '../shared/path.js';
export const hint = 'Tap to build (50) · tap a tower to upgrade';
const range = (lv) => 34 + lv * 8;

export function draw(ctx, f) {
  const { state: s, world: W, now, surface } = f, path = makePath(s.path);
  ctx.fillStyle = '#1d2a1f'; ctx.fillRect(0, 0, W.w, W.h);
  ctx.strokeStyle = '#ffffff0a'; ctx.lineWidth = 0.4;
  for (let x = 0; x < W.w; x += 15) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, W.h); ctx.stroke(); }
  // path
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = '#6b5a3c'; ctx.lineWidth = 13; trace(ctx, s.path); ctx.stroke();
  ctx.strokeStyle = '#8a7650'; ctx.lineWidth = 10; trace(ctx, s.path); ctx.stroke();
  const end = s.path[s.path.length - 1], start = s.path[0];
  ctx.font = '12px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff'; ctx.fillText('🏰', end[0], end[1]);
  ctx.fillText('🕳️', start[0] + 0, start[1]);

  // pings: build / upgrade feedback, visible on every phone
  for (const p of s.pings) {
    const a = (now - p.t) / 700; if (a < 0 || a > 1) continue;
    ctx.strokeStyle = p.ok ? `rgba(120,255,160,${1 - a})` : `rgba(255,90,90,${1 - a})`; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(p.x, p.y, 4 + a * 10, 0, 7); ctx.stroke();
    if (!p.ok) { ctx.beginPath(); ctx.moveTo(p.x - 3, p.y - 3); ctx.lineTo(p.x + 3, p.y + 3); ctx.moveTo(p.x + 3, p.y - 3); ctx.lineTo(p.x - 3, p.y + 3); ctx.stroke(); }
  }
  // towers
  for (const t of s.towers) {
    if (surface && !surface.visible(t.x, t.y, range(t.lv))) continue;
    const recent = s.shots.some((h) => h.x0 === t.x && h.y0 === t.y && now - h.t0 < 250);
    if (recent) { ctx.strokeStyle = '#ffffff22'; ctx.lineWidth = 0.5; ctx.beginPath(); ctx.arc(t.x, t.y, range(t.lv), 0, 7); ctx.stroke(); }
    ctx.fillStyle = '#2b3345'; ctx.beginPath(); ctx.arc(t.x, t.y, 5.2, 0, 7); ctx.fill();
    ctx.fillStyle = t.o; ctx.beginPath(); ctx.arc(t.x, t.y, 4, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; for (let i = 0; i < t.lv; i++) { ctx.beginPath(); ctx.arc(t.x + (i - (t.lv - 1) / 2) * 2.6, t.y, 0.9, 0, 7); ctx.fill(); }
  }
  // enemies: closed-form position from (t0, speed). Same result on every phone, zero traffic.
  for (const e of s.enemies) {
    if (e.t0 > now) continue;
    const p = pathAt(path, ((now - e.t0) / 1000) * e.spd);
    if (surface && !surface.visible(p.x, p.y, 8)) continue;
    ctx.fillStyle = '#e5484d'; ctx.beginPath(); ctx.arc(p.x, p.y, 3.4, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(p.x + Math.cos(p.a) * 1.2, p.y + Math.sin(p.a) * 1.2, 0.9, 0, 7); ctx.fill();
    ctx.fillStyle = '#0008'; ctx.fillRect(p.x - 4, p.y - 6.5, 8, 1.4);
    ctx.fillStyle = '#5ee27a'; ctx.fillRect(p.x - 4, p.y - 6.5, 8 * Math.max(0, e.hp / e.max), 1.4);
  }
  // shots (tracer from tower to the predicted impact point)
  for (const h of s.shots) {
    const k = (now - h.t0) / Math.max(1, h.t1 - h.t0); if (k < 0 || k > 1) continue;
    const x = h.x0 + (h.x1 - h.x0) * k, y = h.y0 + (h.y1 - h.y0) * k, k0 = Math.max(0, k - 0.25);
    ctx.strokeStyle = '#ffe066'; ctx.lineWidth = 0.9;
    ctx.beginPath(); ctx.moveTo(h.x0 + (h.x1 - h.x0) * k0, h.y0 + (h.y1 - h.y0) * k0); ctx.lineTo(x, y); ctx.stroke();
  }
  // HUD fixed to this phone's own screen
  const v = surface?.view;
  if (v) {
    ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.font = 'bold 4.4px system-ui'; ctx.fillStyle = '#fff';
    ctx.fillText(`💰${s.gold}  ❤${s.lives}  🌊${Math.max(1, s.wave)}/${s.waves}`, v.x + 3, v.y + 3);
    const wait = (s.waveAt - now) / 1000;
    if (s.phase === 'prep' && wait > 0) { ctx.fillStyle = '#ffd60a'; ctx.fillText(`Wave ${s.wave + 1} in ${Math.ceil(wait)}s — build!`, v.x + 3, v.y + 9); }
  }
  if (s.phase === 'won' || s.phase === 'lost') {
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; const fs = Math.min(W.h * 0.12, 16);
    ctx.fillStyle = '#000b'; ctx.fillRect(0, W.h / 2 - fs, W.w, fs * 2);
    ctx.fillStyle = s.phase === 'won' ? '#ffd60a' : '#ff6b6b'; ctx.font = `800 ${fs}px system-ui`;
    ctx.fillText(s.phase === 'won' ? '🏆 Table defended!' : '💀 Overrun!', W.w / 2, W.h / 2);
  }
}
function trace(ctx, pts) { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); }

export function pointer(e) { return e.type === 'down' ? { u: Math.max(0, Math.min(1, e.u)), v: Math.max(0, Math.min(1, e.v)) } : null; }
