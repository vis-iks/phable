// Tiny Battle Simulator, rules and numbers shared by the server and the phones. Distances are in "u" (one unit radius, scaled to the
// table so a 65 mm phone and a 4-phone table both look right), speeds in u/s, times in ms.
export const BUDGET = 60;
export const ROUNDS = 2;
export const BATTLE_MS = 45000;
export const UNITS = {
  knight: { name: 'Knight', cost: 3, hp: 30, dmg: 5, cd: 650, reach: 0.6, speed: 5.5, r: 1, dens: 1.2, kb: 5, blurb: 'sword, shield, bad manners' },
  archer: { name: 'Archer', cost: 4, hp: 14, dmg: 4, cd: 1000, range: 17, keep: 9, speed: 4.5, r: 0.85, dens: 0.8, kb: 1, ranged: 1, blurb: 'stays back and plinks' },
  jelly: { name: 'Jelly', cost: 9, hp: 80, dmg: 8, cd: 900, reach: 0.6, speed: 3.2, r: 1.9, dens: 1.0, kb: 14, blurb: 'huge. bouncy. shoves everyone' },
  bomber: { name: 'Bomber', cost: 5, hp: 10, speed: 8.5, r: 0.8, dens: 0.8, boom: { r: 4.8, dmg: 38, kb: 24 }, blurb: 'runs in and goes BOOM' },
  wizard: { name: 'Wizard', cost: 10, hp: 16, dmg: 14, cd: 2800, range: 19, keep: 11, speed: 4, r: 0.9, dens: 0.8, kb: 16, aoe: 3.6, ranged: 1, blurb: 'fireballs that fling people' },
};
export const TRAPS = {
  spikes: { name: 'Spikes', cost: 3, r: 1.7, dmg: 7, cd: 500, kb: 3, blurb: 'ouch. stays forever' },
  mine: { name: 'Mine', cost: 5, r: 1.2, trigger: 2.2, boom: { r: 5, dmg: 42, kb: 28 }, blurb: 'one big surprise' },
};
export const UNIT_KEYS = Object.keys(UNITS), TRAP_KEYS = Object.keys(TRAPS);
export const PICK_KEYS = [...UNIT_KEYS, ...TRAP_KEYS];
export const FORMATIONS = { solo: 'Solo', line: 'Line', wedge: 'Wedge', ring: 'Ring' };
export const FORM_KEYS = Object.keys(FORMATIONS);
export const costOf = (k) => (UNITS[k] || TRAPS[k]).cost;
export const isTrap = (k) => Object.hasOwn(TRAPS, k);

/** One unit radius in mm for this table. */
export const unitScale = (W) => Math.max(2.2, Math.min(4, Math.min(W.w, W.h) * 0.026));
/** Where a team may place pieces: its own side, with a no-man's land in the middle and a margin so nobody starts on the edge. */
export function zone(W, team) {
  const m = Math.min(10, W.h * 0.08);
  return team === 0 ? { x0: m, x1: W.w * 0.42, y0: m, y1: W.h - m } : { x0: W.w * 0.58, x1: W.w - m, y0: m, y1: W.h - m };
}
/** Offsets (mm) of every piece in a formation around the tapped point. Teams face each other: team 0 looks right, team 1 left. */
export function formation(form, kind, team, S) {
  if (isTrap(kind) || form === 'solo') return [[0, 0]];
  const f = team === 0 ? 1 : -1, g = S * 2.5;
  if (form === 'line') return [[0, -g], [0, 0], [0, g]];
  if (form === 'wedge') return [[g * 0.8 * f, 0], [-g * 0.5 * f, -g], [-g * 0.5 * f, g]];
  return [[g * 0.8, 0], [-g * 0.8, 0], [0, g * 0.8], [0, -g * 0.8]];                                    // ring
}
/** A computer army for the co-op mode: same kinds and prices, random formations, from a seeded generator. */
export function buildArmy(rand, budget, W, team) {
  const S = unitScale(W), z = zone(W, team), out = [], weights = { knight: 5, archer: 3, jelly: 1, bomber: 2, wizard: 1, spikes: 1, mine: 1 };
  const bag = Object.entries(weights).flatMap(([k, w]) => Array(w).fill(k));
  let left = budget, tries = 0;
  while (left >= 3 && tries++ < 400) {
    const kind = rand.pick(bag), form = rand.pick(FORM_KEYS), offs = formation(form, kind, team, S), cost = costOf(kind) * offs.length;
    if (cost > left) continue;
    const x = rand.range(z.x0 + S * 3, z.x1 - S * 3), y = rand.range(z.y0 + S * 3, z.y1 - S * 3);
    const pcs = offs.map(([dx, dy]) => ({ k: kind, x: x + dx, y: y + dy }));
    if (pcs.some((p) => p.x < z.x0 || p.x > z.x1 || p.y < z.y0 || p.y > z.y1 || out.some((o) => Math.hypot(o.x - p.x, o.y - p.y) < S * 2.1))) continue;
    out.push(...pcs); left -= cost;
  }
  return out;
}
