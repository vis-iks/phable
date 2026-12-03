// Headless tower-defense simulator: plays whole games with scripted strategies, so balance is a number, not a feeling.
//   node tools/td-sim.mjs            prints a table of strategies x table layouts
import td from '../src/games/td.js';
import { computeLayout } from '../src/layout.js';
import { blockedFor, distanceField } from '../public/shared/td-grid.js';
import { TOWERS, upgradeCost, MAXLV } from '../public/shared/td-model.js';

/** A fake phones-mode room: n phones in a row, a fake clock, phones can be swapped out with setPhones(). */
export function table(n, size = { w: 65, h: 140 }) {
  let t = 5_000_000;
  const room = {
    mode: 'phones', data: {}, state: null, now: () => t, advance(ms) { t += ms; },
    players: [], slots: [], views: {}, world: { w: 0, h: 0 }, layout: { cols: n, rows: 1 },
    pointInViews(x, y, m = 0) { return Object.values(this.views).some((v) => x >= v.x + m && x <= v.x + v.w - m && y >= v.y + m && y <= v.y + v.h - m); },
    setPhones(ids) {
      this.players = ids.map((id, i) => ({ id, name: id, color: '#' + (i + 1).toString().repeat(6), n: i }));
      this.slots = ids.slice(); this.layout = { cols: ids.length, rows: 1 };
      const out = computeLayout({ cols: ids.length, rows: 1, slots: ids, sizes: Object.fromEntries(ids.map((id) => [id, size])), gap: 10 });
      this.world = out.world; this.views = out.views;
    },
  };
  room.setPhones(Array.from({ length: n }, (_, i) => 'p' + i));
  return room;
}

/** Candidate tower spots ranked by how much of the current route they cover (what a sensible player does: hug the path, mind the corners). */
function spots(room, range, maze) {
  const g = room.state.grid, route = td.route(room) || [], samples = route.filter((_, i) => i % 2 === 0), out = [];
  for (let cx = 3; cx < g.cols - 4; cx += 1) for (let cy = 0; cy < g.rows - 1; cy += 1) {
    const x = (cx + 1) * g.cell, y = (cy + 1) * g.cell; let cover = 0;
    for (const [px, py] of samples) if (Math.hypot(px - x, py - y) <= range) cover++;
    if (cover) out.push({ x, y, cover });
  }
  out.sort((a, b) => b.cover - a.cover || a.x - b.x || a.y - b.y);
  if (!maze) return out;
  // a mazing player also asks: how much longer does this make the walk? (blocked-in spots score nothing)
  const len = (towers) => distanceField(g, blockedFor(g, towers))[g.sy * g.cols + g.sx], base = len(room.state.towers);
  const top = out.slice(0, 60).map((c) => {
    const l = len([...room.state.towers, { cx: Math.round(c.x / g.cell) - 1, cy: Math.round(c.y / g.cell) - 1 }]);
    return { ...c, score: Number.isFinite(l) ? c.cover + 5 * (l - base) : -1 };
  });
  return top.sort((a, b) => b.score - a.score);
}

export const STRATEGIES = {
  idle: { build: [], upgrade: false },
  'three guns': { build: ['g', 'g', 'g'], upgrade: false },
  'guns only': { build: Array(40).fill('g'), upgrade: true },
  'casual (8)': { build: ['g', 'f', 'b', 'g', 'b', 'f', 'g', 'b'], upgrade: true, maze: true },
  'mixed table': { maze: true, build: ['g', 'g', 'f', 'b', 'g', 'b', 'f', 'g', 'b', 'f', 'g', 'b', 'g', 'f', 'b', 'g', 'g', 'b'], upgrade: true },
};

/** Play one full game. Returns how it ended. */
export function play(room, strat, { maxMs = 15 * 60 * 1000, step = 100 } = {}) {
  td.start(room);
  const s = room.state, who = room.players[0];
  let t = 0, i = 0;
  while (t < maxMs && s.phase !== 'won' && s.phase !== 'lost') {
    // bot: spend gold as soon as it can
    for (let guard = 0; guard < 4; guard++) {
      const k = strat.build[i];
      if (k && s.gold >= TOWERS[k].cost) {
        td.input(room, who, { k });
        let placed = false;
        for (const c of spots(room, 42, strat.maze).slice(0, 40)) { td.input(room, who, { u: c.x / room.world.w, v: c.y / room.world.h }); if (s.towers.length > i) { placed = true; break; } }
        if (placed) i++; else break;
      } else if (!k && strat.upgrade) {
        const up = s.towers.filter((x) => x.lv < MAXLV).sort((a, b) => a.lv - b.lv || upgradeCost(a.k, a.lv) - upgradeCost(b.k, b.lv))[0];
        if (up && s.gold >= upgradeCost(up.k, up.lv)) td.input(room, who, { u: up.x / room.world.w, v: up.y / room.world.h }); else break;
      } else break;
    }
    room.advance(step); td.tick(room, step / 1000); t += step;
  }
  return { phase: s.phase, cleared: s.cleared ?? Math.max(0, s.wave - 1), lives: s.lives, kills: s.kills, towers: s.towers.length, minutes: +(t / 60000).toFixed(1) };
}

export const LAYOUTS = { '4 phones portrait': () => table(4), '3 phones landscape': () => table(3, { w: 140, h: 65 }), '2 phones portrait': () => table(2) };

if (import.meta.url === `file://${process.argv[1]}`) {
  console.log('strategy'.padEnd(14) + Object.keys(LAYOUTS).map((l) => l.padEnd(34)).join(''));
  for (const [name, strat] of Object.entries(STRATEGIES)) {
    let line = name.padEnd(14);
    for (const mk of Object.values(LAYOUTS)) {
      const r = play(mk(), strat);
      line += `${r.phase.padEnd(5)} cleared ${r.cleared}/8 lives ${String(r.lives).padStart(2)} towers ${String(r.towers).padStart(2)}`.padEnd(34);
    }
    console.log(line);
  }
}
