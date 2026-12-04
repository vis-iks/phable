// Crazy Course client: paper-and-ink look, googly-eyed blobs, a picker strip and run buttons on each phone's own (upright) screen.
import { sampleBodies } from '../lib/snapshots.js';
import { PIECES, CHAR, sawPos, rectOf, snap } from '../shared/course-model.js';
import { withSquash, googlyEyes, inkRect, inkCircle, burst, drawParticles, newEvents, paper } from '../lib/juice.js';

const parts = [], seen = {}, INK = '#2e1f3e', PAPER = '#f6e3c0';
let view = null, padMode = false, mySel = null, ghost = null;
const held = new Map();                                    // pointer id -> 'l' | 'r' | 'j'
export { stage } from './course.stage.js';
export const hint = 'Pick a piece, place it, then run!';
export const moveInterval = 60;

const STRIP = (d) => Math.min(d.h * 0.3, 24);
export const stripH = (w, h) => STRIP({ w, h });
export const heldKeys = () => [...held.values()];
// Pointer logic reads these; the Phaser stage calls syncCourse() each frame (the canvas draw() does the same inline).
export const selected = { get k() { return mySel; }, get ghost() { return ghost; } };
export function syncCourse(f) {
  const s = f.state, W = f.world; view = f.surface?.view || null; padMode = false; S = s; ME = f.me;
  if (ghost && s.phase !== 'place') ghost = null; else if (ghost && ghost.u !== undefined) { ghost.x = snap(ghost.u * W.w); ghost.y = snap(ghost.v * W.h); }
  if (s.phase === 'pick' || s.phase === 'place') { if (!s.offers[f.me]?.includes(mySel)) mySel = null; } else mySel = null;
}

export function draw(ctx, f) {
  const { state: s, now, me, surface } = f, W = f.world;
  view = surface?.view || null; padMode = false; S = s; ME = me; if (ghost && s.phase !== 'place') ghost = null; else if (ghost && ghost.u !== undefined) { ghost.x = snap(ghost.u * W.w); ghost.y = snap(ghost.v * W.h); }
  if (s.phase === 'pick' || s.phase === 'place') { if (!s.offers[me]?.includes(mySel)) mySel = null; } else mySel = null;
  ctx.fillStyle = PAPER; ctx.fillRect(-1000, -1000, 4000, 4000);
  // the base: start and goal platforms, a pit in the middle
  const B = s.base || [];
  B.forEach((r, i) => inkRect(ctx, r.x, r.y, r.w, r.h + 40, now, { fill: i ? '#9bd18b' : '#8fb7e8', seed: i, wob: 0.3 }));
  if (B[1]) {                                                  // goal flag
    const g = B[1], fx0 = g.x + g.w * 0.7, fy = g.y;
    ctx.strokeStyle = INK; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.moveTo(fx0, fy); ctx.lineTo(fx0, fy - 20); ctx.stroke();
    ctx.fillStyle = '#ff6b6b'; ctx.beginPath(); ctx.moveTo(fx0, fy - 20); ctx.lineTo(fx0 + 10 + Math.sin(now / 150) * 1.5, fy - 16); ctx.lineTo(fx0, fy - 12); ctx.fill(); ctx.stroke();
  }
  // pieces (pop in on reveal)
  for (const p of s.pieces) drawPiece(ctx, p, now, s);
  // my own placed-but-hidden piece, shown to me only
  if (s.phase === 'place' && s.ready.includes(me) && ghost) drawPiece(ctx, { ...ghost, t0: now }, now, s, 0.45);
  // blobs
  const pos = sampleBodies(f.history, now - f.delay);
  for (const pl of s.players) {
    const b = pos.get(pl.id); if (!b || pl.status !== 'run') continue;
    const R = CHAR.r;
    ctx.fillStyle = '#0003'; ctx.beginPath(); ctx.ellipse(b.x, b.y + R, R * 0.9, 1, 0, 0, 7); ctx.fill();
    withSquash(ctx, b.x, b.y, b.vx ?? 0, b.vy ?? 0, () => {
      ctx.fillStyle = pl.color; ctx.beginPath(); ctx.arc(0, 0, R, 0, 7); ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 0.7; ctx.stroke();
    }, { k: 0.0007, max: 0.4 });
    googlyEyes(ctx, b.x, b.y - R * 0.1, R, { vx: b.vx ?? 0, vy: b.vy ?? 0, t: now, seed: pl.name.length });
    ctx.fillStyle = INK; ctx.font = 'bold 2.6px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.fillText(pl.name, b.x, b.y - R - 1);
  }
  for (const e of newEvents(s.fx, seen, now)) {
    if (e.k === 'splat' || e.k === 'smash') burst(parts, e.x, e.y, e.c || '#fff', 18, { speed: 100, now: e.t });
    else if (e.k === 'coin') burst(parts, e.x, e.y, '#ffd84d', 12, { speed: 70, now: e.t });
    else if (e.k === 'boing' || e.k === 'jump') burst(parts, e.x, e.y + CHAR.r, '#fff', 5, { speed: 30, now: e.t, life: 300 });
  }
  drawParticles(ctx, parts, now);
  for (const q of s.pings) { const a = (now - q.t) / 700; if (a < 0 || a > 1) continue; ctx.strokeStyle = `rgba(220,50,50,${1 - a})`; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(q.x, q.y, 3 + a * 8, 0, 7); ctx.stroke(); }
  paper(ctx, W.w, W.h, 0.05);
  surface?.screen(ctx, (d) => {
    ctx.textBaseline = 'top'; ctx.textAlign = 'left'; ctx.font = 'bold 3.8px system-ui'; ctx.fillStyle = INK;
    const mine = s.players.find((p) => p.id === me);
    ctx.fillText(`R${s.round}  ★${mine?.score ?? 0}`, 3, 3);
    banner(ctx, s, now, d, me);
    if (s.phase === 'pick' || s.phase === 'place') strip(ctx, d, s, me, now);
    else if (s.phase === 'run') pad(ctx, 0, d.h - STRIP(d) * 1.4, d.w, STRIP(d) * 1.4);
  });
}


function drawPiece(ctx, p, now, s, alpha = 1) {
  const age = Math.min(1, (now - (p.t0 || 0)) / 350), pop = 1 + (1 - age) * 0.5 * (age < 1 ? 1 : 0);
  const owner = s.players.find((q) => q.id === p.owner), col = owner?.color || '#aaa';
  ctx.save(); ctx.globalAlpha = alpha; ctx.translate(p.x, p.y); ctx.scale(pop, pop); ctx.translate(-p.x, -p.y);
  if (p.kind === 'saw') {
    const q = sawPos(p, now);
    ctx.strokeStyle = '#0003'; ctx.setLineDash([1, 1.5]); ctx.beginPath(); ctx.moveTo(p.x - p.amp, p.y); ctx.lineTo(p.x + p.amp, p.y); ctx.stroke(); ctx.setLineDash([]);
    ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(now / 90);
    ctx.fillStyle = '#d9dde6'; ctx.strokeStyle = INK; ctx.lineWidth = 0.8; ctx.beginPath();
    for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2, r = i % 2 ? p.r * 0.8 : p.r; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
  } else {
    const r = rectOf(p);
    if (p.kind === 'spikes') {
      ctx.fillStyle = '#c9ccd6'; ctx.strokeStyle = INK; ctx.lineWidth = 0.7; const n = Math.round(r.w / 4);
      for (let i = 0; i < n; i++) { const x = r.x + (i * r.w) / n; ctx.beginPath(); ctx.moveTo(x, r.y + r.h); ctx.lineTo(x + r.w / n / 2, r.y - 1); ctx.lineTo(x + r.w / n, r.y + r.h); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    } else {
      const fill = p.kind === 'spring' ? '#ffd166' : p.kind === 'belt' ? '#9aa4bd' : '#d7b98a';
      inkRect(ctx, r.x, r.y, r.w, r.h, now, { fill, seed: p.id || 3, wob: 0.25 });
      if (p.kind === 'belt') { ctx.fillStyle = INK; ctx.font = 'bold 4px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(p.dir > 0 ? '▶ ▶ ▶' : '◀ ◀ ◀', p.x, p.y); }
      if (p.kind === 'spring') { ctx.strokeStyle = INK; ctx.lineWidth = 0.6; ctx.beginPath(); ctx.moveTo(r.x + 3, r.y); ctx.lineTo(r.x + r.w - 3, r.y); ctx.stroke(); }
    }
  }
  ctx.restore();
  if (p.owner && p.kind !== 'saw') { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(p.x, p.y + p.h / 2 + 1.6, 0.9, 0, 7); ctx.fill(); }   // tiny owner dot
}

function banner(ctx, s, now, W, me) {
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; const fs = Math.min(W.h * 0.13, 9), top = 10;
  let t = '', sub = '';
  if (s.phase === 'pick') { t = 'PICK'; sub = `${Math.ceil((s.endsAt - now) / 1000)}s`; }
  else if (s.phase === 'place') { t = 'PLACE IT'; sub = s.ready.includes(me) ? 'placed! waiting…' : 'tap the table, make it hard for others'; }
  else if (s.phase === 'run' && now < s.goAt) { t = Math.ceil((s.goAt - now) / 500) > 1 ? 'READY' : 'GO!'; }
  else if (s.phase === 'score' || s.phase === 'done') {
    t = s.phase === 'done' ? `${s.players.find((p) => p.id === s.winner)?.name} WINS!` : s.result?.note || '';
    sub = s.players.map((p) => `${p.name} ${p.score}${p.gain ? ` (+${p.gain})` : ''}`).join('   ');
  }
  if (!t) return;
  ctx.fillStyle = '#fff8'; ctx.fillRect(0, top, W.w, fs * (sub ? 2.4 : 1.6));
  ctx.fillStyle = INK; ctx.font = `800 ${fs}px system-ui`; ctx.fillText(t, W.w / 2, top + fs * 0.8);
  if (sub) { ctx.font = `600 ${fs * 0.42}px system-ui`; ctx.fillText(sub, W.w / 2, top + fs * 1.8); }
}

/** The three offers, along the bottom of this phone. */
function strip(ctx, d, s, me, now) {
  const offers = s.offers[me] || [], h = STRIP(d), bw = d.w / 3, y = d.h - h;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  offers.forEach((k, i) => {
    const P = PIECES[k], on = k === mySel;
    ctx.fillStyle = on ? '#ffffffee' : '#ffffffaa'; ctx.fillRect(i * bw + 0.8, y + 0.8, bw - 1.6, h - 1.6);
    ctx.strokeStyle = on ? '#e63946' : INK; ctx.lineWidth = on ? 1.2 : 0.5; ctx.strokeRect(i * bw + 0.8, y + 0.8, bw - 1.6, h - 1.6);
    ctx.fillStyle = INK; ctx.font = `${h * 0.42}px serif`; ctx.fillText(P.icon, i * bw + bw / 2, y + h * 0.36);
    ctx.font = `bold ${h * 0.2}px system-ui`; ctx.fillText(P.name, i * bw + bw / 2, y + h * 0.78);
  });
}
function pad(ctx, x, y, w, h) {
  const names = [['◀', 0, 'l'], ['▶', 1, 'r'], ['⤒ JUMP', 2, 'j']], bw = w / 4;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const xs = [0, bw, bw * 2], ws = [bw, bw, w - bw * 2];
  for (const [label, i, k] of names) {
    const on = [...held.values()].includes(k);
    ctx.fillStyle = on ? '#ffd166' : '#ffffffcc'; ctx.fillRect(x + xs[i] + 0.8, y + 0.8, ws[i] - 1.6, h - 1.6);
    ctx.strokeStyle = INK; ctx.lineWidth = 0.5; ctx.strokeRect(x + xs[i] + 0.8, y + 0.8, ws[i] - 1.6, h - 1.6);
    ctx.fillStyle = INK; ctx.font = `bold ${h * 0.4}px system-ui`; ctx.fillText(label, x + xs[i] + ws[i] / 2, y + h / 2);
  }
}

/** Controller phone for a big screen: offers on the bottom strip (pick/place), run buttons while running. */
export function drawController(ctx, { state: s, w, h, color, now, me }) {
  padMode = true; view = null; S = s; ME = me;
  ctx.fillStyle = color + '33'; ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.font = 'bold 20px system-ui';
  const msg = { pick: 'Pick a piece', place: 'Tap here to place it on the big screen', run: s.goAt > now ? 'Get ready…' : 'RUN!', score: s.result?.note || '', done: 'Game over' }[s.phase] || '';
  ctx.fillText(msg, w / 2, 40);
  if (s.phase === 'run') {
    const bh = h * 0.35;
    for (const [t, x, bw, k] of [['◀', 0, w * 0.25, 'l'], ['▶', w * 0.25, w * 0.25, 'r'], ['⤒ JUMP', w * 0.5, w * 0.5, 'j']]) {
      ctx.fillStyle = [...held.values()].includes(k) ? '#ffd16688' : '#fff3'; ctx.fillRect(x + 4, h - bh, bw - 8, bh - 4);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 28px system-ui'; ctx.fillText(t, x + bw / 2, h - bh / 2);
    }
  } else if (s.phase === 'pick' || s.phase === 'place') {
    const offers = s.offers[me] || [], bw = w / 3, y = h * 0.78, bh = h * 0.22;
    offers.forEach((k, i) => {
      ctx.fillStyle = k === mySel ? '#ffffff55' : '#00000055'; ctx.fillRect(i * bw + 3, y, bw - 6, bh - 4);
      ctx.fillStyle = '#fff'; ctx.font = `${bh * 0.4}px serif`; ctx.fillText(PIECES[k].icon, i * bw + bw / 2, y + bh * 0.36);
      ctx.font = 'bold 13px system-ui'; ctx.fillText(PIECES[k].name, i * bw + bw / 2, y + bh * 0.76);
    });
  }
}

let S = null, ME = null;
const clamp01 = (v) => Math.max(0, Math.min(1, v));

/** Pointer events -> input messages. Runs on every touch; release of a held button is sent as { k, up: 1 }. */
export function pointer(e) {
  S ||= null; if (!S) return null;
  const s = S;
  if (e.type === 'up' || e.type === 'cancel') {
    if (held.has(e.id)) { const k = held.get(e.id); held.delete(e.id); return { k, up: 1 }; }
    return null;
  }
  if (e.type !== 'down') return null;
  // where did the finger land? a button/offer strip, or the table
  let zone = null, i = 0;
  if (padMode) {
    const bottom = s.phase === 'run' ? e.v >= 0.65 : e.v >= 0.78;
    if (bottom) { zone = 'strip'; i = s.phase === 'run' ? (e.u < 0.25 ? 0 : e.u < 0.5 ? 1 : 2) : Math.min(2, Math.floor(clamp01(e.u) * 3)); }
  } else if (view) {
    const d = { w: view.dw, h: view.dh }, h = s.phase === 'run' ? STRIP(d) * 1.4 : STRIP(d);
    if (e.ly >= d.h - h) { zone = 'strip'; i = s.phase === 'run' ? (e.lx < d.w * 0.25 ? 0 : e.lx < d.w * 0.5 ? 1 : 2) : Math.min(2, Math.floor(clamp01(e.lx / d.w) * 3)); }
  } else return null;
  if (s.phase === 'run') {
    if (zone !== 'strip') return null;
    const k = 'lrj'[i]; held.set(e.id, k); return { k };
  }
  if (s.phase !== 'pick' && s.phase !== 'place') return null;
  if (zone === 'strip') { const k = s.offers[ME]?.[i]; if (!k) return null; mySel = k; return { k }; }
  if (s.phase === 'place' && mySel) {
    const W = padMode ? null : S.worldSize; void W;
    ghost = { ...PIECES[mySel], k: mySel, kind: PIECES[mySel].kind, x: 0, y: 0, owner: ME, u: e.u, v: e.v };
    ghostPending = { u: e.u, v: e.v };
    return { u: clamp01(e.u), v: clamp01(e.v) };
  }
  return null;
}
let ghostPending = null; void ghostPending; void inkCircle;
