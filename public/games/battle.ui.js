// Tiny Battle Simulator, client side without Phaser: this phone's controls (vote, pick, formation, place, undo, ready) and shared helpers.
import { PICK_KEYS, FORM_KEYS } from '../shared/battle-model.js';

export const ui = { kind: 'knight', form: 'solo', view: null, phase: '', ready: false, round: -1, voted: false };
export const hint = 'Pick a unit, tap your side of the table to place it, then READY';
const inside = (r, x, y) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

/** Control panel rectangles in this phone's own screen mm, along the bottom. */
export function panel(dw, dh) {
  const x = 2, w = dw - 4, pw = w / PICK_KEYS.length, fw = w / FORM_KEYS.length;
  return {
    top: dh - 44,
    picks: PICK_KEYS.map((k, i) => ({ k, x: x + i * pw, y: dh - 41, w: pw, h: 13 })),
    forms: FORM_KEYS.map((k, i) => ({ k, x: x + i * fw, y: dh - 26.5, w: fw, h: 9 })),
    undo: { x, y: dh - 16, w: w * 0.3, h: 10 }, ready: { x: x + w * 0.32, y: dh - 16, w: w * 0.68, h: 10 },
  };
}
export function voteButtons(dw, dh) { return [{ k: 'versus', x: 5, y: dh * 0.38, w: dw - 10, h: dh * 0.13 }, { k: 'coop', x: 5, y: dh * 0.55, w: dw - 10, h: dh * 0.13 }]; }

/** Every frame: remember this phone's size, and when a new prep starts send my current choices again (the server keeps them per player). */
export function sync(f) {
  const s = f.state, v = f.surface?.view || null; ui.view = v; ui.phase = s.phase;
  if (s.phase === 'vote') ui.voted = ui.voted && false;
  if (s.phase === 'prep' && ui.round !== s.round) {
    ui.round = s.round; ui.ready = false;
    f.client?.sendInput?.({ k: 'u', ph: ui.kind }); f.client?.sendInput?.({ k: 'f', ph: ui.form });
  }
  if (s.phase === 'prep') ui.ready = ui.ready || !!s.ready?.includes(f.me);
}
export function pointer(e) {
  if (e.type !== 'down' || !ui.view || e.lx === undefined) return null;
  const { dw, dh } = ui.view;
  if (ui.phase === 'vote') { for (const b of voteButtons(dw, dh)) if (inside(b, e.lx, e.ly)) { ui.voted = b.k; return { k: 'v', ph: b.k }; } return null; }
  if (ui.phase !== 'prep' || ui.ready) return null;
  const P = panel(dw, dh);
  for (const b of P.picks) if (inside(b, e.lx, e.ly)) { ui.kind = b.k; return { k: 'u', ph: b.k }; }
  for (const b of P.forms) if (inside(b, e.lx, e.ly)) { ui.form = b.k; return { k: 'f', ph: b.k }; }
  if (inside(P.undo, e.lx, e.ly)) return { k: 'z' };
  if (inside(P.ready, e.lx, e.ly)) { ui.ready = true; return { k: 'l' }; }
  if (e.ly >= P.top) return null;
  return { k: 'x', u: Math.max(0, Math.min(1, e.u)), v: Math.max(0, Math.min(1, e.v)) };
}
export const teamName = (t) => (t === 0 ? 'LEFT' : 'RIGHT');
export const AI_COLOR = '#9a8c98';
