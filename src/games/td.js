// Tabletop co-op tower defense, Desktop-Tower-Defense style: the enemies walk from the left edge of the table to the castle on the right
// by the SHORTEST route around your towers, so you build the maze. Towers are 2x2 grid cells and block them; you may never wall the route
// off completely. Tap empty ground to build, tap a tower to upgrade (or pick Sell and tap it). Gun / blast / frost, five enemy kinds, eight waves.
//
// Enemies move in closed form: distance = base + (now - tb) * spd along a polyline that both sides compute from the towers
// (public/shared/td-grid.js). Nothing is sent per frame. Whenever the towers change, every enemy on the field is re-anchored at its
// current position (x0,y0,base=0,tb=now), which is a state change like any other. The server decides builds, hits, gold and lives.
// Players can join or leave mid-game: the layout is re-applied between waves and towers stay attached to their phone.
import { TOWERS, PICKS, SELL_REFUND, MAXLV, upgradeCost, towerStats, ENEMIES, WAVES, waveHp, waveSpeed, waveSpec, enemyDist } from '../../public/shared/td-model.js';
import { Router, gridFor, anchorFor, towerCenter, inBuildZone, cellOf, cellCenter, CELL } from '../../public/shared/td-grid.js';

const LIVES = 10, START_GOLD = 150, PREP_MS = 9000, WAVE_BONUS = 25;
const SPAWN_X = -5;                                                              // enemies appear just off the table

export default {
  id: 'td',
  name: 'Tower Defense',
  blurb: 'Co-op: build the maze. Enemies take the shortest way round your towers; never wall them in.',
  needs: 'Best: 3+ phones, any layout',
  modes: ['screen', 'phones'],

  start(room) {
    const grid = gridFor(room.world), now = room.now();
    room.data = { router: new Router(grid), cd: {}, pending: [], queue: [], seq: 0, wave: 0, pick: {}, relayout: false };
    room.state = {
      phase: 'prep', wave: 0, waves: WAVES, waveAt: now + PREP_MS, lives: LIVES, gold: START_GOLD, kills: 0,
      grid, towers: [], enemies: [], shots: [], pings: [], best: room.tdBest || null, newBest: false,
    };
  },

  input(room, player, m) {
    const s = room.state, d = room.data, now = room.now(), W = room.world, g = s.grid;
    if (m.k !== undefined && Object.hasOwn(PICKS, m.k)) d.pick[player.id] = m.k;      // remembered per player
    if (m.u === undefined || m.v === undefined || !['prep', 'wave'].includes(s.phase)) return;
    const x = m.u * W.w, y = m.v * W.h, pick = d.pick[player.id] || 'g';
    const near = s.towers.find((t) => Math.abs(t.x - x) <= CELL + 1 && Math.abs(t.y - y) <= CELL + 1);
    let ok = false;
    if (near && pick === 'x') {
      s.towers = s.towers.filter((t) => t !== near); s.gold += Math.floor(near.spent * SELL_REFUND); ok = true; reroute(s, d, now);
    } else if (near) {
      const cost = near.lv < MAXLV ? upgradeCost(near.k, near.lv) : Infinity;
      if (s.gold >= cost) { s.gold -= cost; near.lv++; near.spent += cost; ok = true; }
    } else if (pick !== 'x') {
      const cost = TOWERS[pick].cost, [cx, cy] = anchorFor(g, x, y);
      if (s.gold >= cost && canBuild(room, cx, cy)) {
        const [tx, ty] = towerCenter(g, cx, cy), owner = viewAt(room, tx, ty);
        s.towers.push({ id: ++d.seq, k: pick, cx, cy, x: tx, y: ty, lv: 1, o: player.color, spent: cost, view: owner?.id, ox: owner ? Math.round(tx - owner.v.x) : 0, oy: owner ? Math.round(ty - owner.v.y) : 0 });
        s.gold -= cost; ok = true; reroute(s, d, now);
      }
    }
    s.pings.push({ x: Math.round(x), y: Math.round(y), t: now, ok });
  },

  /** The route an enemy takes from the entrance right now, as points (for bots and tests). */
  route(room) { return room.data.router.guide(); },

  tick(room) {
    const s = room.state, d = room.data, now = room.now(), R = d.router;
    s.pings = s.pings.filter((p) => now - p.t < 700);
    s.shots = s.shots.filter((h) => now < h.t1 + 150);
    if (s.phase === 'won' || s.phase === 'lost') { if (now >= d.restartAt) this.start(room); return; }

    if (s.phase === 'prep' && now >= s.waveAt) launch(s, d, now);
    if (s.phase !== 'wave') return;

    const [, sy] = cellCenter(s.grid, 0, s.grid.sy);
    while (d.queue.length && now >= d.queue[0].at) {                          // spawn
      const q = d.queue.shift(), E = ENEMIES[q.kind], hp = Math.round(waveHp(s.wave) * E.hp), spd = waveSpeed(s.wave) * E.spd;
      s.enemies.push({ id: ++d.seq, kind: q.kind, tb: q.at, base: 0, spd, bs: spd, hp, max: hp, x0: SPAWN_X, y0: Math.round(sy * 10) / 10 });
    }
    for (const e of s.enemies) if (e.slowUntil && now >= e.slowUntil) { e.base = enemyDist(e, now); e.tb = now; e.spd = e.bs; delete e.slowUntil; }

    // enemies reaching the castle
    for (const e of [...s.enemies]) {
      if (e.tb <= now && enemyDist(e, now) >= R.total(e)) {
        s.enemies = s.enemies.filter((x) => x !== e);
        s.lives -= ENEMIES[e.kind].leak;
        if (s.lives <= 0) { s.lives = 0; return finish(room, 'lost'); }
      }
    }
    // towers fire at the enemy closest to the castle within range
    for (const t of s.towers) {
      if (now < (d.cd[t.id] || 0)) continue;
      const st = towerStats(t.k, t.lv); let best = null, bs = -Infinity;
      for (const e of s.enemies) {
        if (e.tb > now) continue;
        const p = R.pos(e, now), left = R.total(e) - enemyDist(e, now);
        if (Math.hypot(p.x - t.x, p.y - t.y) <= st.range && -left > bs) { best = e; bs = -left; }
      }
      if (!best) continue;
      d.cd[t.id] = now + st.cd;
      const p0 = R.pos(best, now), flight = Math.max(80, (Math.hypot(p0.x - t.x, p0.y - t.y) / st.shell) * 1000), t1 = now + flight;
      const hit = R.pos(best, t1);                                             // where the enemy WILL be: lead the shot
      s.shots.push({ k: t.k, x0: t.x, y0: t.y, x1: Math.round(hit.x), y1: Math.round(hit.y), t0: now, t1: Math.round(t1) });
      d.pending.push({ at: t1, id: best.id, k: t.k, lv: t.lv, x: hit.x, y: hit.y });
    }
    // shots land
    d.pending = d.pending.filter((h) => {
      if (now < h.at) return true;
      land(s, d, h, now);
      return false;
    });
    // wave cleared
    if (!d.queue.length && !s.enemies.length) {
      if (s.wave >= WAVES) finish(room, 'won');
      else { s.phase = 'prep'; s.waveAt = now + PREP_MS; s.gold += WAVE_BONUS + 4 * s.wave; if (d.relayout) applyLayout(room); }
    }
  },

  // A phone was added, moved or removed: re-lay the grid. During a wave enemies are on the old one, so wait for the break.
  onLayout(room) { relayout(room); },
  onLeave(room) { relayout(room); },
};

/** May a tower stand on these cells? On a free, in-zone, on-screen spot, not on an enemy, and the way through stays open. */
function canBuild(room, cx, cy) {
  const s = room.state, d = room.data, g = s.grid, now = room.now();
  if (!inBuildZone(g, cx, cy)) return false;
  if (s.towers.some((t) => Math.abs(t.cx - cx) < 2 && Math.abs(t.cy - cy) < 2)) return false;
  const x0 = cx * CELL, y0 = cy * CELL, e = 0.3;
  for (const [px, py] of [[x0 + e, y0 + e], [x0 + 2 * CELL - e, y0 + e], [x0 + e, y0 + 2 * CELL - e], [x0 + 2 * CELL - e, y0 + 2 * CELL - e], [x0 + CELL, y0 + CELL]]) if (!room.pointInViews(px, py, 0)) return false;
  const live = s.enemies.filter((q) => q.tb <= now);
  for (const q of live) { const p = d.router.pos(q, now), r = ENEMIES[q.kind].r; if (p.x > x0 - r && p.x < x0 + 2 * CELL + r && p.y > y0 - r && p.y < y0 + 2 * CELL + r) return false; }
  return d.router.open([...s.towers, { cx, cy }], live.map((q) => { const p = d.router.pos(q, now); return cellOf(g, p.x, p.y); }));
}

/** The towers changed: put every enemy on the field onto its new route, starting exactly where it stands. */
function reroute(s, d, now) {
  const R = d.router, here = s.enemies.map((e) => (e.tb <= now ? R.pos(e, now) : null));
  if (!R.set(s.towers)) return;
  s.enemies.forEach((e, i) => {
    if (!here[i]) return;
    e.x0 = Math.round(here[i].x * 10) / 10; e.y0 = Math.round(here[i].y * 10) / 10; e.base = 0; e.tb = now;
  });
}

function launch(s, d, now) {
  s.phase = 'wave'; s.wave++; d.wave = s.wave;
  let t = now + 400;
  for (const [kind, n, gap] of waveSpec(s.wave)) {
    for (let i = 0; i < n; i++) { d.queue.push({ at: Math.round(t), kind }); t += gap; }
    t += 900;                                                                  // breather between groups
  }
}

/** Damage lands: the targeted enemy, plus everything near the impact for blast/frost. */
function land(s, d, h, now) {
  const st = towerStats(h.k, h.lv), target = s.enemies.find((e) => e.id === h.id), R = d.router;
  const victims = new Map();
  if (target) victims.set(target.id, [target, 1]);
  if (st.splash) {
    for (const e of s.enemies) {
      if (e.tb > now) continue;
      const p = R.pos(e, now);
      if (!victims.has(e.id) && Math.hypot(p.x - h.x, p.y - h.y) <= st.splash) victims.set(e.id, [e, st.splashMul ?? 1]);
    }
  }
  for (const [e, mul] of victims.values()) {
    e.hp -= st.dmg * mul;
    if (st.slow) {
      if (!e.slowUntil) { e.x0 = Math.round(R.pos(e, now).x * 10) / 10; e.y0 = Math.round(R.pos(e, now).y * 10) / 10; e.base = 0; e.tb = now; e.spd = e.bs * st.slow; }
      e.slowUntil = now + st.slowMs;
    }
    if (e.hp <= 0) { s.enemies = s.enemies.filter((x) => x !== e); s.gold += ENEMIES[e.kind].gold; s.kills++; }
    else e.hp = Math.round(e.hp * 10) / 10;
  }
}

function finish(room, phase) {
  const s = room.state, d = room.data, now = room.now();
  s.phase = phase; d.restartAt = now + 9000; s.enemies = []; d.queue = []; d.pending = [];
  const cleared = phase === 'won' ? WAVES : Math.max(0, s.wave - 1), prev = room.tdBest;
  s.newBest = !prev || cleared > prev.cleared || (cleared === prev.cleared && s.kills > prev.kills);
  if (s.newBest) room.tdBest = { cleared, kills: s.kills };
  s.best = room.tdBest; s.cleared = cleared;
}

function viewAt(room, x, y) {
  for (const [id, v] of Object.entries(room.views)) if (x >= v.x && x <= v.x + v.w && y >= v.y && y <= v.y + v.h) return { id, v };
  return null;
}

function relayout(room) {
  if (!room.state || !room.data?.router) return;
  if (room.state.phase === 'wave') room.data.relayout = true; else applyLayout(room);
}

/** New grid from the current layout; towers follow their phone (refunded if it left, the spot is gone, or they would now wall the way). */
function applyLayout(room) {
  const s = room.state, d = room.data;
  d.relayout = false;
  const g = gridFor(room.world), old = s.towers;
  s.grid = g; d.router = new Router(g); s.towers = [];
  for (const t of old) {
    const v = room.views[t.view];
    if (v) {
      const [cx, cy] = anchorFor(g, v.x + t.ox, v.y + t.oy);
      if (canBuild(room, cx, cy)) { const [x, y] = towerCenter(g, cx, cy); Object.assign(t, { cx, cy, x, y }); s.towers.push(t); d.router.set(s.towers); continue; }
    }
    s.gold += t.spent; s.pings.push({ x: Math.round(t.x), y: Math.round(t.y), t: room.now(), ok: false });
  }
}
