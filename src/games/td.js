// Tabletop co-op tower defense. The enemy path is generated from the table layout: it visits each phone in turn
// (snaking through grids), so enemies walk across the seams. Tap empty ground to build, tap a tower to upgrade.
// Three tower kinds (gun / blast / frost), five enemy kinds, eight waves.
//
// Enemies move in closed form: distance = base + (now - tb) * spd. Nothing is sent per frame; a slow effect just re-anchors
// (base, tb, spd), which is a state change like any other. The server decides builds, hits, gold and lives.
// Players can join or leave mid-game: the layout is re-applied between waves and towers stay attached to their phone.
import { makePath, pathAt, distToPath } from '../../public/shared/path.js';
import { TOWERS, MAXLV, upgradeCost, towerStats, ENEMIES, WAVES, waveHp, waveSpeed, waveSpec, enemyDist } from '../../public/shared/td-model.js';

const LIVES = 10, START_GOLD = 150, PREP_MS = 7000, WAVE_BONUS = 25;

export default {
  id: 'td',
  name: 'Tower Defense',
  blurb: 'Co-op: defend your table. Gun, blast and frost towers; the path snakes through every phone.',
  needs: 'Best: 3+ phones, any layout',
  modes: ['screen', 'phones'],

  start(room) {
    const pts = waypoints(room);
    const now = room.now();
    room.data = { path: makePath(pts), cd: {}, pending: [], queue: [], seq: 0, wave: 0, pick: {}, relayout: false, spent: 0 };
    room.state = {
      phase: 'prep', wave: 0, waves: WAVES, waveAt: now + PREP_MS, lives: LIVES, gold: START_GOLD, kills: 0,
      path: pts, towers: [], enemies: [], shots: [], pings: [], best: room.tdBest || null, newBest: false,
    };
  },

  input(room, player, m) {
    const s = room.state, d = room.data, now = room.now(), W = room.world;
    if (m.k !== undefined && Object.hasOwn(TOWERS, m.k)) d.pick[player.id] = m.k;       // remembered per player
    if (m.u === undefined || m.v === undefined || !['prep', 'wave'].includes(s.phase)) return;
    const x = m.u * W.w, y = m.v * W.h;
    const near = s.towers.find((t) => Math.hypot(t.x - x, t.y - y) < 8);
    let ok = false;
    if (near) {
      const cost = near.lv < MAXLV ? upgradeCost(near.k, near.lv) : Infinity;
      if (s.gold >= cost) { s.gold -= cost; near.lv++; near.spent += cost; ok = true; }
    } else {
      const k = d.pick[player.id] || 'g', cost = TOWERS[k].cost, owner = viewAt(room, x, y);
      if (s.gold >= cost && owner && room.pointInViews(x, y, 5) && distToPath(d.path, x, y) > 9 && s.towers.every((t) => Math.hypot(t.x - x, t.y - y) > 13)) {
        s.towers.push({ id: ++d.seq, k, x: Math.round(x), y: Math.round(y), lv: 1, o: player.color, spent: cost, view: owner.id, ox: Math.round(x - owner.v.x), oy: Math.round(y - owner.v.y) });
        s.gold -= cost; ok = true;
      }
    }
    s.pings.push({ x: Math.round(x), y: Math.round(y), t: now, ok });
  },

  tick(room) {
    const s = room.state, d = room.data, now = room.now();
    s.pings = s.pings.filter((p) => now - p.t < 700);
    s.shots = s.shots.filter((h) => now < h.t1 + 150);
    if (s.phase === 'won' || s.phase === 'lost') { if (now >= d.restartAt) this.start(room); return; }

    if (s.phase === 'prep' && now >= s.waveAt) launch(s, d, now);
    if (s.phase !== 'wave') return;

    while (d.queue.length && now >= d.queue[0].at) {                          // spawn
      const q = d.queue.shift(), E = ENEMIES[q.kind], hp = Math.round(waveHp(s.wave) * E.hp), spd = waveSpeed(s.wave) * E.spd;
      s.enemies.push({ id: ++d.seq, kind: q.kind, tb: q.at, base: 0, spd, bs: spd, hp, max: hp });
    }
    for (const e of s.enemies) if (e.slowUntil && now >= e.slowUntil) { e.base = enemyDist(e, now); e.tb = now; e.spd = e.bs; delete e.slowUntil; }

    // enemies reaching the base
    for (const e of [...s.enemies]) {
      if (enemyDist(e, now) >= d.path.total) {
        s.enemies = s.enemies.filter((x) => x !== e);
        s.lives -= ENEMIES[e.kind].leak;
        if (s.lives <= 0) { s.lives = 0; return finish(room, 'lost'); }
      }
    }
    // towers fire at the enemy furthest along the path within range
    for (const t of s.towers) {
      if (now < (d.cd[t.id] || 0)) continue;
      const st = towerStats(t.k, t.lv); let best = null, bs = -1;
      for (const e of s.enemies) {
        if (e.tb > now) continue;
        const sd = enemyDist(e, now), p = pathAt(d.path, sd);
        if (Math.hypot(p.x - t.x, p.y - t.y) <= st.range && sd > bs) { best = e; bs = sd; }
      }
      if (!best) continue;
      d.cd[t.id] = now + st.cd;
      const p0 = pathAt(d.path, enemyDist(best, now)), flight = Math.max(80, (Math.hypot(p0.x - t.x, p0.y - t.y) / st.shell) * 1000), t1 = now + flight;
      const hit = pathAt(d.path, enemyDist(best, t1));                         // where the enemy WILL be: lead the shot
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

  // A phone was added, moved or removed: re-lay the path. During a wave enemies are on the old path, so wait for the break.
  onLayout(room) { relayout(room); },
  onLeave(room) { relayout(room); },
};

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
  const st = towerStats(h.k, h.lv), target = s.enemies.find((e) => e.id === h.id);
  const victims = new Map();
  if (target) victims.set(target.id, [target, 1]);
  if (st.splash) {
    for (const e of s.enemies) {
      const p = pathAt(d.path, enemyDist(e, now));
      if (!victims.has(e.id) && Math.hypot(p.x - h.x, p.y - h.y) <= st.splash) victims.set(e.id, [e, st.splashMul ?? 1]);
    }
  }
  for (const [e, mul] of victims.values()) {
    e.hp -= st.dmg * mul;
    if (st.slow) {
      if (!e.slowUntil) { e.base = enemyDist(e, now); e.tb = now; e.spd = e.bs * st.slow; }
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
  if (!room.state || !room.data?.path) return;
  if (room.state.phase === 'wave') room.data.relayout = true; else applyLayout(room);
}

/** New path from the current layout; towers follow their phone (and are refunded if it left or the path now runs through them). */
function applyLayout(room) {
  const s = room.state, d = room.data;
  d.relayout = false;
  const pts = waypoints(room);
  d.path = makePath(pts); s.path = pts;
  const keep = [];
  for (const t of s.towers) {
    const v = room.views[t.view];
    const x = v ? v.x + t.ox : NaN, y = v ? v.y + t.oy : NaN;
    if (v && room.pointInViews(x, y, 3) && distToPath(d.path, x, y) > 9) { t.x = Math.round(x); t.y = Math.round(y); keep.push(t); }
    else { s.gold += t.spent; s.pings.push({ x: Math.round(t.x), y: Math.round(t.y), t: room.now(), ok: false }); }
  }
  s.towers = keep;
}

/** Path through the phones in table order (snake through grid rows); serpentine over the world otherwise. */
function waypoints(room) {
  const W = room.world;
  let pts;
  if (room.mode === 'phones') {
    const { cols, rows } = room.layout, order = [];
    for (let r = 0; r < rows; r++) {
      const row = [];
      for (let c = 0; c < cols; c++) { const v = room.views[room.slots[r * cols + c]]; if (v) row.push(v); }
      order.push(...(r % 2 ? row.reverse() : row));
    }
    if (order.length >= 3) {
      pts = order.map((v, i) => [v.x + v.w / 2, v.y + v.h / 2 + (i % 2 ? 0.22 : -0.22) * v.h]);
      pts.unshift([order[0].x - 8, pts[0][1]]);                                          // enter from off-table
    }
  }
  pts ||= [[-0.03, 0.22], [0.8, 0.22], [0.8, 0.5], [0.2, 0.5], [0.2, 0.78], [1.03, 0.78]].map(([u, v]) => [u * W.w, v * W.h]);
  return pts.map(([x, y]) => [Math.round(x), Math.round(y)]);
}
