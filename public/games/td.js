import { makePath, pathAt } from '../shared/path.js';
import { TOWERS, towerStats, ENEMIES, enemyDist } from '../shared/td-model.js';

export { stage } from './td.stage.js';
export const hint = 'Tap to build · tap a tower to upgrade';
export const KEYS = Object.keys(TOWERS);
const COLORS = { g: '#ffe066', b: '#ff8a3d', f: '#7fd8ff' };
let selected = 'g';           // this phone's tower choice (the server remembers it per player, and every build tap repeats it)
let padMode = false;          // true while this device is a controller for a big screen (no view of the world)
let view = null;              // this phone's own view rect in world mm (phones mode)
export const PICK_H = (d) => Math.min(16, d.h * 0.2);        // picker strip height; `d` = this phone's own screen size in mm

export function draw(ctx, f) {
  const { state: s, world: W, now, surface } = f, path = makePath(s.path);
  padMode = false; view = surface?.view || null;
  ctx.fillStyle = '#1d2a1f'; ctx.fillRect(0, 0, W.w, W.h);
  ctx.strokeStyle = '#ffffff0a'; ctx.lineWidth = 0.4;
  for (let x = 0; x < W.w; x += 15) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, W.h); ctx.stroke(); }
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = '#6b5a3c'; ctx.lineWidth = 13; trace(ctx, s.path); ctx.stroke();
  ctx.strokeStyle = '#8a7650'; ctx.lineWidth = 10; trace(ctx, s.path); ctx.stroke();
  const end = s.path[s.path.length - 1], start = s.path[0];
  ctx.font = '12px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff'; ctx.fillText('🏰', end[0], end[1]); ctx.fillText('🕳️', start[0], start[1]);

  // pings: build / upgrade feedback, visible on every phone
  for (const p of s.pings) {
    const a = (now - p.t) / 700; if (a < 0 || a > 1) continue;
    ctx.strokeStyle = p.ok ? `rgba(120,255,160,${1 - a})` : `rgba(255,90,90,${1 - a})`; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(p.x, p.y, 4 + a * 10, 0, 7); ctx.stroke();
    if (!p.ok) { ctx.beginPath(); ctx.moveTo(p.x - 3, p.y - 3); ctx.lineTo(p.x + 3, p.y + 3); ctx.moveTo(p.x + 3, p.y - 3); ctx.lineTo(p.x - 3, p.y + 3); ctx.stroke(); }
  }
  // towers
  for (const t of s.towers) {
    const r = towerStats(t.k, t.lv).range;
    if (surface && !surface.visible(t.x, t.y, r)) continue;
    if (s.shots.some((h) => h.x0 === t.x && h.y0 === t.y && now - h.t0 < 250)) { ctx.strokeStyle = '#ffffff22'; ctx.lineWidth = 0.5; ctx.beginPath(); ctx.arc(t.x, t.y, r, 0, 7); ctx.stroke(); }
    ctx.fillStyle = '#2b3345'; ctx.beginPath(); ctx.arc(t.x, t.y, 5.4, 0, 7); ctx.fill();
    ctx.strokeStyle = t.o; ctx.lineWidth = 1.1; ctx.beginPath(); ctx.arc(t.x, t.y, 5.4, 0, 7); ctx.stroke();
    ctx.fillStyle = COLORS[t.k] || '#fff';
    if (t.k === 'b') ctx.fillRect(t.x - 2.6, t.y - 2.6, 5.2, 5.2);
    else if (t.k === 'f') { ctx.beginPath(); ctx.moveTo(t.x, t.y - 3.4); ctx.lineTo(t.x + 3, t.y + 2.4); ctx.lineTo(t.x - 3, t.y + 2.4); ctx.fill(); }
    else { ctx.beginPath(); ctx.arc(t.x, t.y, 2.8, 0, 7); ctx.fill(); }
    ctx.fillStyle = '#fff'; for (let i = 0; i < t.lv; i++) { ctx.beginPath(); ctx.arc(t.x + (i - (t.lv - 1) / 2) * 2.6, t.y + 7, 0.9, 0, 7); ctx.fill(); }
  }
  // enemies: closed-form position from (tb, base, spd). Same result on every phone, zero per-frame traffic.
  for (const e of s.enemies) {
    if (e.tb > now) continue;
    const E = ENEMIES[e.kind] || ENEMIES.grunt, p = pathAt(path, enemyDist(e, now));
    if (surface && !surface.visible(p.x, p.y, 10)) continue;
    ctx.fillStyle = E.color; ctx.beginPath(); ctx.arc(p.x, p.y, E.r, 0, 7); ctx.fill();
    if (e.slowUntil && now < e.slowUntil) { ctx.strokeStyle = '#7fd8ff'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.arc(p.x, p.y, E.r + 1.2, 0, 7); ctx.stroke(); }
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(p.x + Math.cos(p.a) * E.r * 0.35, p.y + Math.sin(p.a) * E.r * 0.35, E.r * 0.26, 0, 7); ctx.fill();
    const bw = Math.max(6, E.r * 2.4), by = p.y - E.r - 3;
    ctx.fillStyle = '#0008'; ctx.fillRect(p.x - bw / 2, by, bw, 1.4);
    ctx.fillStyle = '#5ee27a'; ctx.fillRect(p.x - bw / 2, by, bw * Math.max(0, e.hp / e.max), 1.4);
  }
  // shots: tracer to the predicted impact point, then a short burst (splash radius for blast / frost)
  for (const h of s.shots) {
    const col = COLORS[h.k] || '#ffe066', k = (now - h.t0) / Math.max(1, h.t1 - h.t0);
    if (k >= 0 && k <= 1) {
      const x = h.x0 + (h.x1 - h.x0) * k, y = h.y0 + (h.y1 - h.y0) * k, k0 = Math.max(0, k - 0.25);
      ctx.strokeStyle = col; ctx.lineWidth = h.k === 'b' ? 1.6 : 0.9;
      ctx.beginPath(); ctx.moveTo(h.x0 + (h.x1 - h.x0) * k0, h.y0 + (h.y1 - h.y0) * k0); ctx.lineTo(x, y); ctx.stroke();
    } else if (k > 1 && k < 1.5 && h.k !== 'g') {
      const a = (k - 1) * 2; ctx.strokeStyle = col + Math.round((1 - a) * 255).toString(16).padStart(2, '0'); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(h.x1, h.y1, 4 + a * (h.k === 'b' ? 12 : 9), 0, 7); ctx.stroke();
    }
  }
  surface?.screen(ctx, (dev) => {                                      // HUD + picker fixed to this phone's own screen, upright
    ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.font = 'bold 4.4px system-ui'; ctx.fillStyle = '#fff';
    ctx.fillText(`💰${s.gold}  ❤${s.lives}  🌊${Math.max(1, s.wave)}/${s.waves}`, 3, 3);
    const wait = (s.waveAt - now) / 1000;
    if (s.phase === 'prep' && wait > 0) { ctx.fillStyle = '#ffd60a'; ctx.fillText(`Wave ${s.wave + 1} in ${Math.ceil(wait)}s: build!`, 3, 9); }
    picker(ctx, 0, dev.h - PICK_H(dev), dev.w, PICK_H(dev), s.gold);
  });
  if (s.phase === 'won' || s.phase === 'lost') {
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; const fs = Math.min(W.h * 0.12, 16);
    ctx.fillStyle = '#000b'; ctx.fillRect(0, W.h / 2 - fs * 1.4, W.w, fs * 2.8);
    ctx.fillStyle = s.phase === 'won' ? '#ffd60a' : '#ff6b6b'; ctx.font = `800 ${fs}px system-ui`;
    ctx.fillText(s.phase === 'won' ? '🏆 Table defended!' : '💀 Overrun!', W.w / 2, W.h / 2 - fs * 0.45);
    ctx.fillStyle = '#fff'; ctx.font = `600 ${fs * 0.42}px system-ui`;
    const best = s.best ? ` · best ${s.best.cleared}/${s.waves}${s.newBest ? ' ⭐ NEW' : ''}` : '';
    ctx.fillText(`${s.cleared}/${s.waves} waves · ${s.kills} kills${best}`, W.w / 2, W.h / 2 + fs * 0.7);
  }
}

/** Three buttons: gun / blast / frost, with cost. Dimmed when you cannot afford them. */
function picker(ctx, x, y, w, h, gold) {
  const bw = w / KEYS.length;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  KEYS.forEach((k, i) => {
    const T = TOWERS[k], on = k === selected, bx = x + i * bw;
    ctx.fillStyle = on ? '#ffffff30' : '#00000066'; ctx.fillRect(bx + 0.8, y + 0.8, bw - 1.6, h - 1.6);
    if (on) { ctx.strokeStyle = COLORS[k]; ctx.lineWidth = 0.9; ctx.strokeRect(bx + 0.8, y + 0.8, bw - 1.6, h - 1.6); }
    ctx.globalAlpha = gold >= T.cost ? 1 : 0.4;
    ctx.fillStyle = '#fff'; ctx.font = `${h * 0.42}px serif`; ctx.fillText(T.icon, bx + bw / 2, y + h * 0.36);
    ctx.font = `bold ${h * 0.24}px system-ui`; ctx.fillText(`${T.cost}`, bx + bw / 2, y + h * 0.78);
    ctx.globalAlpha = 1;
  });
}

/** Controller phone for a big screen (screen mode): picker along the bottom, trackpad above it. */
export function drawController(ctx, { state: s, w, h, color }) {
  padMode = true; view = null;
  ctx.fillStyle = color + '33'; ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.font = 'bold 22px system-ui'; ctx.textBaseline = 'middle';
  ctx.fillText(`💰${s.gold}  ❤${s.lives}  🌊${Math.max(1, s.wave)}/${s.waves}`, w / 2, 40);
  ctx.font = '15px system-ui'; ctx.fillStyle = '#fffa';
  ctx.fillText('Tap here to place a tower on the big screen', w / 2, h * 0.4);
  ctx.fillText('tap the same spot again to upgrade', w / 2, h * 0.4 + 24);
  picker(ctx, 0, h * 0.78, w, h * 0.22, s.gold);
}

function trace(ctx, pts) { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); }
const clamp01 = (v) => Math.max(0, Math.min(1, v));

export function pointer(e) {
  if (e.type !== 'down') return null;
  if (padMode) {                                                     // phone = pad: bottom 22% is the picker
    if (e.v >= 0.78) { selected = KEYS[Math.min(KEYS.length - 1, Math.floor(clamp01(e.u) * KEYS.length))]; return { k: selected }; }
  } else if (view) {                                                 // picker strip is in the phone's own (upright) screen coordinates
    const dev = { w: view.dw, h: view.dh };
    if (e.ly >= dev.h - PICK_H(dev)) {
      selected = KEYS[Math.min(KEYS.length - 1, Math.floor(clamp01(e.lx / dev.w) * KEYS.length))];
      return { k: selected };
    }
  }
  return { u: clamp01(e.u), v: clamp01(e.v), k: selected };
}

// The Phaser stage calls this each frame so pointer() knows this phone's own screen size (canvas draw() does it inline).
export function syncTd(f) { padMode = false; view = f.surface?.view || null; }
export const selectedTower = () => selected;
