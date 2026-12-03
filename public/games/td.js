import { PICKS, ENEMIES } from '../shared/td-model.js';
import { Router, CELL, cellCenter } from '../shared/td-grid.js';

export { stage } from './td.stage.js';
export { stage3d } from './td.stage3d.js';
export const hint = 'Tap to build · tap a tower to upgrade';
export const KEYS = Object.keys(PICKS);
const COLORS = { g: '#ffe066', b: '#ff8a3d', f: '#7fd8ff', x: '#ff6f91' };
let selected = 'g';           // this phone's tower choice (the server remembers it per player, and every build tap repeats it)
let padMode = false;          // true while this device is a controller for a big screen (no view of the world)
let view = null;              // this phone's own view rect in world mm (phones mode)
export const PICK_H = (d) => Math.min(16, d.h * 0.2);        // picker strip height; `d` = this phone's own screen size in mm

let rt = null, rtKey = '';
/** The same router the server uses, from the state's grid and towers: enemy positions are computed, never sent. */
export function getRouter(s) {
  const k = `${s.grid.cols}x${s.grid.rows}`;
  if (!rt || k !== rtKey) { rt = new Router(s.grid); rtKey = k; }
  rt.set(s.towers);
  return rt;
}

export function draw(ctx, f) {
  const { state: s, world: W, now, surface } = f, g = s.grid, R = getRouter(s);
  padMode = false; view = surface?.view || null;
  ctx.fillStyle = '#1d2a1f'; ctx.fillRect(0, 0, W.w, W.h);
  ctx.strokeStyle = '#ffffff0d'; ctx.lineWidth = 0.3;
  for (let x = 0; x <= g.cols; x++) { ctx.beginPath(); ctx.moveTo(x * g.cell, 0); ctx.lineTo(x * g.cell, g.rows * g.cell); ctx.stroke(); }
  for (let y = 0; y <= g.rows; y++) { ctx.beginPath(); ctx.moveTo(0, y * g.cell); ctx.lineTo(g.cols * g.cell, y * g.cell); ctx.stroke(); }
  const guide = R.guide();                                                  // the way they will walk, dotted
  if (guide) { ctx.fillStyle = '#ffd60a88'; guide.forEach(([x, y], i) => { if (i % 2 === 0) { ctx.beginPath(); ctx.arc(x, y, 1, 0, 7); ctx.fill(); } }); }
  ctx.font = '12px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff';
  const [ex, ey] = cellCenter(g, g.ex, g.ey), [sx, sy] = cellCenter(g, g.sx, g.sy);
  ctx.fillText('🏰', ex, ey); ctx.fillText('🕳️', sx, sy);
  for (const p of s.pings) {
    const a = (now - p.t) / 700; if (a < 0 || a > 1) continue;
    ctx.strokeStyle = p.ok ? `rgba(120,255,160,${1 - a})` : `rgba(255,90,90,${1 - a})`; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(p.x, p.y, 4 + a * 10, 0, 7); ctx.stroke();
  }
  for (const t of s.towers) {
    if (surface && !surface.visible(t.x, t.y, 14)) continue;
    ctx.fillStyle = '#2b3345'; ctx.fillRect(t.x - CELL, t.y - CELL, CELL * 2, CELL * 2);
    ctx.strokeStyle = t.o; ctx.lineWidth = 1.1; ctx.strokeRect(t.x - CELL, t.y - CELL, CELL * 2, CELL * 2);
    ctx.fillStyle = COLORS[t.k] || '#fff';
    if (t.k === 'b') ctx.fillRect(t.x - 3, t.y - 3, 6, 6);
    else if (t.k === 'f') { ctx.beginPath(); ctx.moveTo(t.x, t.y - 4); ctx.lineTo(t.x + 3.5, t.y + 3); ctx.lineTo(t.x - 3.5, t.y + 3); ctx.fill(); }
    else { ctx.beginPath(); ctx.arc(t.x, t.y, 3.2, 0, 7); ctx.fill(); }
    ctx.fillStyle = '#fff'; for (let i = 0; i < t.lv; i++) { ctx.beginPath(); ctx.arc(t.x + (i - (t.lv - 1) / 2) * 2.6, t.y + CELL - 1.5, 0.9, 0, 7); ctx.fill(); }
  }
  for (const e of s.enemies) {
    if (e.tb > now) continue;
    const E = ENEMIES[e.kind] || ENEMIES.grunt, p = R.pos(e, now);
    if (surface && !surface.visible(p.x, p.y, 10)) continue;
    ctx.fillStyle = E.color; ctx.beginPath(); ctx.arc(p.x, p.y, E.r, 0, 7); ctx.fill();
    if (e.slowUntil && now < e.slowUntil) { ctx.strokeStyle = '#7fd8ff'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.arc(p.x, p.y, E.r + 1.2, 0, 7); ctx.stroke(); }
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(p.x + Math.cos(p.a) * E.r * 0.35, p.y + Math.sin(p.a) * E.r * 0.35, E.r * 0.26, 0, 7); ctx.fill();
    const bw = Math.max(6, E.r * 2.4), by = p.y - E.r - 3;
    ctx.fillStyle = '#0008'; ctx.fillRect(p.x - bw / 2, by, bw, 1.4);
    ctx.fillStyle = '#5ee27a'; ctx.fillRect(p.x - bw / 2, by, bw * Math.max(0, e.hp / e.max), 1.4);
  }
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
  hud(ctx, f);
}

/** Upright per-phone UI in own-screen mm: scoreboard, countdown, the picker, and the won/lost banner. Used by the Canvas fallback and the 3D stage. */
export function hud(ctx, f) {
  const { state: s, now, surface } = f, INK = '#1a1c2c';
  const text = (str, x, y, size, color, align = 'left') => {                      // handmade: ink outline under bold mono
    ctx.font = `bold ${size}px ui-monospace, Menlo, Consolas, monospace`; ctx.textAlign = align; ctx.textBaseline = 'top';
    ctx.lineJoin = 'round'; ctx.lineWidth = size * 0.28; ctx.strokeStyle = INK; ctx.strokeText(str, x, y); ctx.fillStyle = color; ctx.fillText(str, x, y);
  };
  surface?.screen(ctx, (dev) => {
    text(`GOLD ${s.gold}  LIVES ${s.lives}  WAVE ${Math.max(1, s.wave)}/${s.waves}`, 3, 3, 4.4, '#fff7d6');
    const wait = (s.waveAt - now) / 1000;
    if (s.phase === 'prep' && wait > 0) text(`Wave ${s.wave + 1} in ${Math.ceil(wait)}s: build the maze!`, 3, 9.5, 4, '#ffe66d');
    picker(ctx, 0, dev.h - PICK_H(dev), dev.w, PICK_H(dev), s.gold);
    if (s.phase === 'won' || s.phase === 'lost') {
      const fs = Math.min(dev.h * 0.16, 14), y = dev.h / 2 - fs * 1.5;
      ctx.fillStyle = s.phase === 'won' ? '#2ee6a8' : '#ee4266'; ctx.fillRect(0, y, dev.w, fs * 3); ctx.strokeStyle = INK; ctx.lineWidth = 0.8; ctx.strokeRect(0, y, dev.w, fs * 3);
      text(s.phase === 'won' ? 'TABLE DEFENDED!' : 'OVERRUN!', dev.w / 2, y + fs * 0.35, fs, '#ffffff', 'center');
      const best = s.best ? `  best ${s.best.cleared}/${s.waves}${s.newBest ? ' NEW!' : ''}` : '';
      text(`${s.cleared}/${s.waves} waves  ${s.kills} kills${best}`, dev.w / 2, y + fs * 1.75, fs * 0.4, '#fff7d6', 'center');
    }
  });
}

/** Three buttons: gun / blast / frost, with cost. Dimmed when you cannot afford them. */
function picker(ctx, x, y, w, h, gold) {
  const bw = w / KEYS.length;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  KEYS.forEach((k, i) => {
    const T = PICKS[k], on = k === selected, bx = x + i * bw;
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
  ctx.fillText(`GOLD ${s.gold}  LIVES ${s.lives}  WAVE ${Math.max(1, s.wave)}/${s.waves}`, w / 2, 40);
  ctx.font = '15px system-ui'; ctx.fillStyle = '#fffa';
  ctx.fillText('Tap here to place a tower on the big screen', w / 2, h * 0.4);
  ctx.fillText('tap the same tower again to upgrade', w / 2, h * 0.4 + 24);
  picker(ctx, 0, h * 0.78, w, h * 0.22, s.gold);
}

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
