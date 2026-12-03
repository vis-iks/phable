// Sports Day client: big, loud, paper-and-ink. Every microgame is "tap"; whack uses where you tap.
import { inkRect, inkCircle, googlyEyes, burst, drawParticles, newEvents, paper } from '../lib/juice.js';

const parts = [], seen = {}, INK = '#1a2330';
export { stage } from './sports.stage.js';           // Phaser renderer; draw() below is the Canvas 2D fallback
export const hint = 'Tap!';
export const moveInterval = 1e9;                      // taps only; no drags

const TITLES = { tug: 'TUG OF WAR', reflex: 'REFLEX', whack: 'WHACK-A-BLOB' };
const HOW = { tug: 'Tap as fast as you can to pull!', reflex: 'Wait for GREEN. Too early = out!', whack: 'Tap the blobs. Not the bombs!' };

export function draw(ctx, f) {
  const { state: s, now, surface } = f, W = f.world;
  ctx.fillStyle = '#f3ead7'; ctx.fillRect(-1000, -1000, 4000, 4000);
  const go = s.phase === 'play';
  if (s.game === 'tug') tug(ctx, s, now, W);
  else if (s.game === 'reflex') reflex(ctx, s, now, W);
  else if (s.game === 'whack') whack(ctx, s, now, W, go);
  for (const e of newEvents(s.fx, seen, now)) {
    if (e.k === 'coin') burst(parts, e.x ?? W.w / 2, e.y ?? W.h / 2, e.c || '#ffd60a', 12, { speed: 80, now: e.t });
    else if (e.k === 'smash') burst(parts, e.x ?? W.w / 2, e.y ?? W.h / 2, '#333', 16, { speed: 100, now: e.t });
  }
  drawParticles(ctx, parts, now);
  paper(ctx, W.w, W.h, 0.05);
  surface?.screen(ctx, (d) => {
    overlay(ctx, s, d);
    if (s.game === 'tug' && go) { ctx.fillStyle = '#0002'; ctx.fillRect(3, d.h - 7, d.w - 6, 3); ctx.fillStyle = '#ffd60a'; ctx.fillRect(3 + (d.w - 6) * (0.5 + (s.rope || 0) / 2) - 1.5, d.h - 8, 3, 5); }
    ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.font = 'bold 4px system-ui'; ctx.fillStyle = INK;
    const me = s.players.find((p) => p.id === f.me); ctx.fillText(`${me?.name ?? ''}  ★${me?.score ?? 0}${s.game === 'tug' && s.teams ? `  team ${s.teams[f.me] ? 'B' : 'A'}` : ''}`, 3, 3);
    if (go && s.game !== 'whack') { ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `800 ${Math.min(d.h * 0.3, 16)}px system-ui`; ctx.fillStyle = INK; ctx.fillText(s.game === 'reflex' && now < s.goAt ? 'wait…' : 'TAP!', d.w / 2, d.h / 2); }
  });
}

function overlay(ctx, s, W) {
  const fs = Math.min(W.h * 0.14, 9);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (s.phase === 'intro') {
    ctx.fillStyle = '#fffd'; ctx.fillRect(0, W.h / 2 - fs * 1.6, W.w, fs * 3.2);
    ctx.fillStyle = INK; ctx.font = `800 ${fs}px system-ui`; ctx.fillText(`${s.round}/${s.rounds}  ${TITLES[s.game] || ''}`, W.w / 2, W.h / 2 - fs * 0.4);
    ctx.font = `600 ${fs * 0.42}px system-ui`; ctx.fillText(HOW[s.game] || '', W.w / 2, W.h / 2 + fs * 0.8);
  } else if (s.phase === 'result' || s.phase === 'done') {
    ctx.fillStyle = '#fffe'; ctx.fillRect(0, W.h * 0.12, W.w, W.h * 0.76);
    ctx.fillStyle = INK; ctx.font = `800 ${fs}px system-ui`; ctx.fillText(s.result?.note || '', W.w / 2, W.h * 0.12 + fs * 1.1);
    const rows = [...s.players].sort((a, b) => b.score - a.score), step = Math.min(fs * 0.85, (W.h * 0.76 - fs * 2.4) / Math.max(1, rows.length));
    rows.forEach((p, i) => {
      const y = W.h * 0.12 + fs * 2.4 + i * step;
      ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(W.w / 2 - fs * 3, y, step * 0.32, 0, 7); ctx.fill();
      ctx.fillStyle = INK; ctx.font = `700 ${step * 0.55}px system-ui`; ctx.textAlign = 'left';
      ctx.fillText(`${s.phase === 'done' && s.winners?.includes(p.id) ? '🏆 ' : ''}${p.name}`, W.w / 2 - fs * 2.2, y);
      ctx.textAlign = 'right'; ctx.fillText(`${p.score}${p.gain ? `  +${p.gain}` : ''}`, W.w / 2 + fs * 3.5, y); ctx.textAlign = 'center';
    });
  }
}

function tug(ctx, s, now, W) {
  const cy = W.h / 2, x = W.w / 2 + (s.rope || 0) * (W.w * 0.42);
  ctx.fillStyle = '#8fb7e833'; ctx.fillRect(0, 0, W.w / 2, W.h); ctx.fillStyle = '#ff6b6b33'; ctx.fillRect(W.w / 2, 0, W.w / 2, W.h);
  ctx.strokeStyle = INK; ctx.lineWidth = 0.8; ctx.setLineDash([2, 2]); ctx.beginPath(); ctx.moveTo(W.w / 2, 0); ctx.lineTo(W.w / 2, W.h); ctx.stroke(); ctx.setLineDash([]);
  ctx.strokeStyle = '#a0733a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0, cy); for (let i = 1; i <= 24; i++) ctx.lineTo((W.w * i) / 24, cy + Math.sin(i * 1.3 + now / 120) * 0.9); ctx.stroke();
  inkRect(ctx, x - 4, cy - 9, 8, 18, now, { fill: '#ffd60a', seed: 1, wob: 0.3 });
  const A = s.players.filter((p) => s.teams?.[p.id] === 0), B = s.players.filter((p) => s.teams?.[p.id] === 1);
  [[A, 0], [B, 1]].forEach(([list, side]) => list.forEach((p, i) => {
    const px = side ? W.w * (0.62 + 0.07 * i) : W.w * (0.38 - 0.07 * i), py = cy + (i % 2 ? 14 : -14) + Math.sin(now / 90 + i) * (s.phase === 'play' ? 1.5 : 0.3);
    inkCircle(ctx, px, py, 5, now, { fill: p.color, seed: i + side * 7 });
    googlyEyes(ctx, px, py - 0.5, 5, { vx: side ? -30 : 30, t: now, seed: i });
  }));
}

function reflex(ctx, s, now, W) {
  const live = s.phase === 'play', ready = live && now >= s.goAt;
  ctx.fillStyle = !live ? '#f3ead7' : ready ? '#7bdc8f' : '#e86a5a'; ctx.fillRect(0, 0, W.w, W.h);
  ctx.fillStyle = INK; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (s.react && ready) {
    ctx.font = '700 6px system-ui';
    s.players.forEach((p, i) => { const r = s.react[p.id]; if (r !== undefined) { ctx.fillStyle = p.color; ctx.fillText(`${p.name} ${r} ms`, W.w / 2, W.h * 0.78 + i * 7); } });
  }
  if (s.early?.length) { ctx.font = '700 6px system-ui'; ctx.fillStyle = INK; ctx.fillText('too early: ' + s.early.map((id) => s.players.find((p) => p.id === id)?.name).join(', '), W.w / 2, W.h * 0.2); }
}

function whack(ctx, s, now, W, go) {
  for (const t of s.targets || []) {
    const age = Math.min(1, (now - t.t0) / 180), left = 1 - (now - t.t0) / 2100, r = 6.5 * (0.4 + 0.6 * age) * (left < 0.2 ? left / 0.2 + 0.2 : 1);
    if (t.bomb) { inkCircle(ctx, t.x, t.y, r, now, { fill: '#2b2f3a', seed: t.id }); ctx.fillStyle = '#ff6b6b'; ctx.font = `${r}px serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('💣', t.x, t.y); }
    else { inkCircle(ctx, t.x, t.y, r, now, { fill: '#ffd166', seed: t.id }); googlyEyes(ctx, t.x, t.y, r, { t: now, seed: t.id }); }
  }
  if (go) { ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.font = '700 5px system-ui'; ctx.fillStyle = INK; ctx.fillText(s.players.map((p) => `${p.name} ${p.mark}`).join('   '), W.w / 2, 2); }
}

export function pointer(e) {
  if (e.type !== 'down') return null;
  return { u: Math.max(0, Math.min(1, e.u)), v: Math.max(0, Math.min(1, e.v)), tap: 1 };
}
export function drawController(ctx, { state: s, w, h, color }) {
  ctx.fillStyle = s.phase === 'play' && s.game === 'reflex' && s.goAt && Date.now() ? color + '55' : color + '33'; ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.font = 'bold 36px system-ui';
  ctx.fillText(s.phase === 'play' ? 'TAP!' : (TITLES[s.game] || 'Sports Day'), w / 2, h / 2);
  ctx.font = '16px system-ui'; ctx.fillText(HOW[s.game] || '', w / 2, h / 2 + 44);
}
