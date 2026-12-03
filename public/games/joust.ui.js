// Tiny Joust, client side without Phaser: this phone's controls (layout, touch handling, local copy of my kit) and the duel playback,
// so the Phaser stage and the Canvas fallback draw exactly the same thing from the same closed form.
import { cleanKit, angleFromU, speedFromU, trackX, runV, MOUNTS, MOUNT_KEYS, STANCE_KEYS, TRACK, LANCE, STANCES, ANGLE } from '../shared/joust-model.js';

export const ui = { kit: cleanKit(), view: null, active: false, locked: false, drag: null, round: -1 };
const clamp01 = (v) => Math.max(0, Math.min(1, v));

/** Control panel rectangles in this phone's own screen mm, along the bottom. */
export function panel(dw, dh) {
  const x = 3, w = dw - 6, y = dh - 64, row = (i, h) => ({ x, w, y: y + i, h });
  const mw = w / MOUNT_KEYS.length, sw = w / STANCE_KEYS.length;
  return {
    mounts: MOUNT_KEYS.map((k, i) => ({ k, x: x + i * mw, y, w: mw, h: 15 })),
    stances: STANCE_KEYS.map((k, i) => ({ k, x: x + i * sw, y: y + 17, w: sw, h: 10 })),
    angle: row(30, 9), speed: row(41, 9), lock: row(53, 9),
  };
}
const inside = (r, x, y) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
export const angleU = (k) => (k.angle - ANGLE.min) / (ANGLE.max - ANGLE.min);
export const speedU = (k) => (k.speed - 0.5) / 5;

/** Called every frame: am I in a lane, did a new setup start (then my choices go to the server again, so both sides agree)? */
export function sync(f) {
  const s = f.state, v = f.surface?.view || null; ui.view = v;
  const lane = s.lanes?.find((l) => l.a === f.me || l.b === f.me);
  ui.active = !!v && s.phase === 'setup' && !!lane && lane.b !== null && !ui.locked;
  if (s.phase === 'setup' && ui.round !== s.round) {
    ui.round = s.round; ui.locked = false; ui.drag = null;
    if (lane && f.client?.sendInput) { const k = ui.kit; f.client.sendInput({ k: 'm', ph: k.mount }); f.client.sendInput({ k: 's', ph: k.stance }); f.client.sendInput({ k: 'a', u: angleU(k) }); f.client.sendInput({ k: 'p', u: speedU(k) }); }
  }
}

export const hint = 'Pick mount, stance, lance angle and speed, then LOCK IN';
export function pointer(e) {
  if (!ui.active || !ui.view || e.lx === undefined) return null;
  const P = panel(ui.view.dw, ui.view.dh), k = ui.kit;
  if (e.type === 'up') { if (!ui.drag) return null; const d = ui.drag; ui.drag = null; return d === 'a' ? { k: 'a', u: angleU(k) } : { k: 'p', u: speedU(k) }; }
  if (e.type === 'down') {
    for (const m of P.mounts) if (inside(m, e.lx, e.ly)) { k.mount = m.k; return { k: 'm', ph: m.k }; }
    for (const m of P.stances) if (inside(m, e.lx, e.ly)) { k.stance = m.k; return { k: 's', ph: m.k }; }
    if (inside(P.lock, e.lx, e.ly)) { ui.locked = true; ui.active = false; return { k: 'l' }; }
    if (inside(P.angle, e.lx, e.ly)) ui.drag = 'a'; else if (inside(P.speed, e.lx, e.ly)) ui.drag = 'p'; else return null;
  }
  if (!ui.drag) return null;
  const r = ui.drag === 'a' ? P.angle : P.speed, u = clamp01((e.lx - r.x) / r.w);
  if (ui.drag === 'a') { k.angle = angleFromU(u); return { k: 'a', u }; }
  k.speed = speedFromU(u); return { k: 'p', u };
}

// ------------------------------------------------------------------ playback (units: track x 0..100, y up from the ground)
const G = 60;
/** Everything on screen for one side of a duel at server time `now`. */
export function pose(d, side, now) {
  const k = side === 'a' ? d.ka : d.kb, res = side === 'a' ? d.a : d.b, dir = side === 'a' ? 1 : -1, t = (now - d.t0) / 1000, imp = d.impactT, M = MOUNTS[k.mount];
  let x;
  if (t <= 0) x = trackX(k, side, 0);
  else if (t < imp) x = trackX(k, side, t);
  else { const xi = trackX(k, side, imp), tau = t - imp; x = xi + (runV(k, imp) * dir * (1 - Math.exp(-2 * tau))) / 2; }
  x = Math.max(2, Math.min(TRACK - 2, x));
  const sad = M.h + 2, shoulder = M.h + STANCES[k.stance].shoulder;
  const out = { x, k, dir, impact: t >= imp, t, hit: res.hit, rider: { x, y: sad, rot: 0, down: false }, lance: { x, y: shoulder, ang: k.angle, len: LANCE, broken: false }, running: t > 0 && t < imp };
  if (t >= imp) { out.lance.broken = res.hit; if (res.hit) out.lance.len = LANCE * 0.35; }
  if (res.falls && t >= imp) {
    const tau = t - imp, fl = res.fly, xi = trackX(k, side, imp), y = sad + fl.vy * tau - 0.5 * G * tau * tau, landed = y <= 0;
    out.rider = { x: Math.max(1, Math.min(TRACK - 1, xi + fl.vx * Math.min(tau, 2.2))), y: landed ? 0.5 : y, rot: fl.spin * Math.min(tau, 1.4), down: landed };
    out.lance = { ...out.lance, x: out.rider.x, y: out.rider.y + 1, ang: 80 * dir, broken: true, len: LANCE * 0.5 };
  }
  return out;
}
/** Short word for how a duel ended, seen from side a/b. */
export function verdict(d) {
  return { a: 'UNSEATED!', b: 'UNSEATED!', tie: 'DOUBLE KO!', clashA: 'CLASH!', clashB: 'CLASH!', pass: 'MISSED!' }[d.outcome];
}
