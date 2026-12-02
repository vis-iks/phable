// Crazy Course ("chicken-horse table"): rules and geometry shared by server (authority) and client (drawing). mm and ms.

export const PIECES = {
  b: { id: 'b', name: 'Block', icon: '🧱', w: 28, h: 6, kind: 'solid', blurb: 'something to stand on' },
  l: { id: 'l', name: 'Plank', icon: '📏', w: 56, h: 5, kind: 'solid', blurb: 'a long bridge' },
  s: { id: 's', name: 'Spikes', icon: '🌵', w: 22, h: 6, kind: 'spikes', blurb: 'ouch' },
  t: { id: 't', name: 'Spring', icon: '🌀', w: 20, h: 5, kind: 'spring', blurb: 'boing!' },
  c: { id: 'c', name: 'Belt', icon: '➡️', w: 36, h: 5, kind: 'belt', blurb: 'pushes you along' },
  w: { id: 'w', name: 'Saw', icon: '⚙️', w: 0, h: 0, r: 6.5, amp: 22, period: 2400, kind: 'saw', blurb: 'swings side to side' },
};
export const KEYS = Object.keys(PIECES);
export const CHAR = { r: 4, speed: 75, jumpV: 300, gravity: 1400, springV: 500, beltV: 38, maxFall: 650, jumpBufferMs: 160 };
export const TIMING = { pickMs: 9000, placeMs: 13000, revealMs: 1400, runMs: 32000, scoreMs: 5500, doneMs: 8000 };
export const SCORE = { finish: 10, first: 5, trap: 3, win: 30 };
export const SNAP = 2;
export const snap = (v) => Math.round(v / SNAP) * SNAP;

/** A piece's bounding rectangle (a saw's is the whole sweep). */
export function rectOf(p) {
  if (p.kind === 'saw') return { x: p.x - p.amp - p.r, y: p.y - p.r, w: 2 * (p.amp + p.r), h: 2 * p.r };
  return { x: p.x - p.w / 2, y: p.y - p.h / 2, w: p.w, h: p.h };
}
export const overlaps = (a, b, m = 0) => a.x < b.x + b.w + m && b.x < a.x + a.w + m && a.y < b.y + b.h + m && b.y < a.y + a.h + m;
/** Saw centre at time `now` (closed form: every phone draws it in the same place, the server kills with the same formula). */
export const sawPos = (p, now) => ({ x: p.x + Math.sin(((now - p.t0) / p.period) * Math.PI * 2) * p.amp, y: p.y });
/** Circle (cx, cy, r) against a rect. */
export function circleHitsRect(cx, cy, r, R) {
  const dx = Math.max(R.x - cx, 0, cx - (R.x + R.w)), dy = Math.max(R.y - cy, 0, cy - (R.y + R.h));
  return dx * dx + dy * dy < r * r;
}
