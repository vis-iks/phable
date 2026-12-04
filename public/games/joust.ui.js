// Tiny Joust, client side without Phaser: this phone's choice (which animal to start on, later which partner to breed with) and the
// duel playback, so the Phaser stage and the Canvas fallback draw exactly the same thing from the same closed form.
import { options, kitOf, trackX, runV, hopY, TRACK, LANCE, SHOULDER } from '../shared/joust-model.js';

export const ui = { sel: null, view: null, active: false, locked: false, round: -1, opts: [] };

/** Control rectangles in this phone's own screen mm: a grid of choices along the bottom and the lock button under it. */
export function panel(dw, dh, n) {
  const cols = 3, rows = Math.ceil(n / cols), x = 3, w = dw - 6, ch = Math.min(17, (dh * 0.5 - 12) / rows), y = dh - rows * (ch + 1) - 13, cw = w / cols;
  return { top: y, cells: Array.from({ length: n }, (_, i) => ({ x: x + (i % cols) * cw, y: y + Math.floor(i / cols) * (ch + 1), w: cw, h: ch })), lock: { x, w, y: dh - 12, h: 10 } };
}
const inside = (r, x, y) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

/** Called every frame: what can I pick, and did a new round start? */
export function sync(f) {
  const s = f.state, v = f.surface?.view || null; ui.view = v;
  const playing = !!s.mounts?.[f.me];
  if (s.phase === 'setup' && ui.round !== s.round) { ui.round = s.round; ui.locked = false; ui.sel = null; }
  ui.active = !!v && s.phase === 'setup' && playing && !ui.locked;
  ui.opts = ui.active ? options(s, f.me) : [];
  if (ui.active && !ui.opts.some((o) => o.key === ui.sel)) ui.sel = s.picks?.[f.me] || null;
}
/** The mount I will ride if nothing changes: the child of my current pick, or the mount I have. */
export const preview = (f) => ui.opts.find((o) => o.key === ui.sel)?.child || f.state.mounts?.[f.me];

export const hint = 'Pick a partner for your mount, then RIDE';
export function pointer(e) {
  if (!ui.active || !ui.view || e.lx === undefined || e.type !== 'down') return null;
  const P = panel(ui.view.dw, ui.view.dh, ui.opts.length);
  const i = P.cells.findIndex((c) => inside(c, e.lx, e.ly));
  if (i >= 0) { ui.sel = ui.opts[i].key; return { k: 'b', ph: ui.sel }; }
  if (inside(P.lock, e.lx, e.ly)) { ui.locked = true; ui.active = false; return { k: 'l' }; }
  return null;
}

// ------------------------------------------------------------------ playback (units: track x 0..100, y up from the ground)
const G = 60;
/** Everything on screen for one side of a duel at server time `now`. */
export function pose(d, side, now) {
  const g = side === 'a' ? d.ga : d.gb, k = kitOf(g, d.phases[side]), res = side === 'a' ? d.a : d.b, dir = side === 'a' ? 1 : -1, t = (now - d.t0) / 1000, imp = d.impactT;
  let x;
  if (t <= 0) x = trackX(k, side, 0);
  else if (t < imp) x = trackX(k, side, t);
  else { const xi = trackX(k, side, imp), tau = t - imp; x = xi + (runV(k, imp) * dir * (1 - Math.exp(-2 * tau))) / 2; }
  x = Math.max(2, Math.min(TRACK - 2, x));
  const running = t > 0 && t < imp, hop = t > 0 ? hopY(k, Math.min(t, imp)) * (t < imp ? 1 : Math.exp(-4 * (t - imp))) : 0, sad = k.h + 2;
  const out = { x, g, k, dir, impact: t >= imp, t, hit: res.hit, hop, running, rider: { x, y: sad, rot: 0, down: false }, lance: { x, y: k.h + SHOULDER, ang: t > -0.6 ? res.aim : 0, len: LANCE, broken: false } };
  if (t >= imp) { out.lance.broken = res.hit; if (res.hit) out.lance.len = LANCE * 0.35; }
  if (res.falls && t >= imp) {
    const tau = t - imp, fl = res.fly, xi = trackX(k, side, imp), y = sad + fl.vy * tau - 0.5 * G * tau * tau, landed = y <= 0;
    out.rider = { x: Math.max(1, Math.min(TRACK - 1, xi + fl.vx * Math.min(tau, 2.2))), y: landed ? 0.5 : y, rot: fl.spin * Math.min(tau, 1.4), down: landed };
    out.lance = { ...out.lance, x: out.rider.x, y: out.rider.y + 1, ang: 80 * dir, broken: true, len: LANCE * 0.5 };
  }
  return out;
}
/** Short word for how a duel ended. */
export function verdict(d) {
  const gored = (d.a.gored && d.b.falls) || (d.b.gored && d.a.falls);
  return { a: gored ? 'GORED!' : 'UNSEATED!', b: gored ? 'GORED!' : 'UNSEATED!', tie: 'DOUBLE KO!', clashA: 'CLASH!', clashB: 'CLASH!', pass: 'MISSED!' }[d.outcome];
}
