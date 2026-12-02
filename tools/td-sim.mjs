// Headless tower-defense simulator: plays whole games with scripted strategies, so balance is a number, not a feeling.
//   node tools/td-sim.mjs            prints a table of strategies x table layouts
import td from '../src/games/td.js';
import { computeLayout } from '../src/layout.js';
import { distToPath, pathAt } from '../public/shared/path.js';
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

/** Valid tower spots ranked by how much path they cover (what a sensible player does: build at corners and seams). */
function spots(room, range) {
  const s = room.state, d = room.data, W = room.world, out = [], samples = [];
  for (let l = 0; l < d.path.total; l += 4) samples.push(pathAt(d.path, l));
  for (let x = 4; x < W.w; x += 5) for (let y = 4; y < W.h; y += 5) {
    if (!room.pointInViews(x, y, 5) || distToPath(d.path, x, y) <= 9) continue;
    let cover = 0; for (const p of samples) if (Math.hypot(p.x - x, p.y - y) <= range) cover++;
    if (cover) out.push({ x, y, cover });
  }
  return out.sort((a, b) => b.cover - a.cover).filter((c) => s.towers.every((t) => Math.hypot(t.x - c.x, t.y - c.y) > 13));
}

export const STRATEGIES = {
  idle: { build: [], upgrade: false },
  'three guns': { build: ['g', 'g', 'g'], upgrade: false },
  'guns only': { build: Array(40).fill('g'), upgrade: true },
  'casual (8)': { build: ['g', 'f', 'b', 'g', 'b', 'f', 'g', 'b'], upgrade: true },
  'mixed table': { build: ['g', 'g', 'f', 'b', 'g', 'b', 'f', 'g', 'b', 'f', 'g', 'b', 'g', 'f', 'b', 'g', 'g', 'b'], upgrade: true },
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
        const c = spots(room, 42)[0]; if (!c) break;
        td.input(room, who, { k }); td.input(room, who, { u: c.x / room.world.w, v: c.y / room.world.h });
        if (s.towers.length > i) i++; else break;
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
