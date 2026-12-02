// Tabletop tower defense. The enemy path is generated from the table layout: it visits each phone in turn
// (snaking through grids), so enemies walk across the seams. Tap empty ground to build, tap a tower to upgrade.
// Enemies move in closed form (position = pathAt(now - spawn)) so no per-frame sync is needed; the server only
// decides builds, hits, gold and lives. Co-op: shared gold, shared lives.
import { makePath, pathAt, distToPath } from '../../public/shared/path.js';

const BUILD = 50, UPGRADE = [40, 70], MAXLV = 3, WAVES = 8, LIVES = 10;
const stats = (lv) => ({ range: 34 + lv * 8, dmg: 7 + lv * 6, cd: 1000 / (1 + (lv - 1) * 0.3) });

export default {
  id: 'td',
  name: 'Tower Defense',
  blurb: 'Co-op: defend your table. The path snakes through every phone.',
  needs: 'Best: 3+ phones, any layout',
  modes: ['screen', 'phones'],

  start(room) {
    const pts = waypoints(room).map(([x, y]) => [Math.round(x), Math.round(y)]);
    const now = room.now();
    room.data = { path: makePath(pts), cd: {}, pending: [], queue: [], seq: 0, hp: 0, spd: 0, wave: 0 };
    room.state = {
      phase: 'prep', wave: 0, waves: WAVES, waveAt: now + 7000, lives: LIVES, gold: 150, kills: 0,
      path: pts, towers: [], enemies: [], shots: [], pings: [],
    };
  },

  input(room, player, m) {
    const s = room.state, d = room.data, now = room.now(), W = room.world;
    if (!m.u && m.u !== 0 || !['prep', 'wave'].includes(s.phase)) return;
    const x = clamp(m.u, 0, 1) * W.w, y = clamp(m.v, 0, 1) * W.h;
    const near = s.towers.find((t) => Math.hypot(t.x - x, t.y - y) < 8);
    let ok = false;
    if (near) {
      const cost = UPGRADE[near.lv - 1];
      if (near.lv < MAXLV && s.gold >= cost) { s.gold -= cost; near.lv++; ok = true; }
    } else if (
      s.gold >= BUILD && room.pointInViews(x, y, 5) && distToPath(d.path, x, y) > 9 &&
      s.towers.every((t) => Math.hypot(t.x - x, t.y - y) > 13)
    ) {
      s.towers.push({ id: ++d.seq, x: Math.round(x), y: Math.round(y), lv: 1, o: player.color });
      s.gold -= BUILD; ok = true;
    }
    s.pings.push({ x: Math.round(x), y: Math.round(y), t: now, ok });
  },

  tick(room) {
    const s = room.state, d = room.data, now = room.now();
    s.pings = s.pings.filter((p) => now - p.t < 700);
    s.shots = s.shots.filter((h) => now < h.t1 + 150);
    if (s.phase === 'won' || s.phase === 'lost') { if (now >= d.restartAt) this.start(room); return; }

    if (s.phase === 'prep' && now >= s.waveAt) {            // launch a wave
      s.phase = 'wave'; s.wave++;
      d.hp = 18 + s.wave * 12; d.spd = 15 + s.wave * 1.5;
      const n = 5 + s.wave * 3, gapMs = 1100 - s.wave * 50;
      d.queue = Array.from({ length: n }, (_, i) => now + 400 + i * gapMs);
    }
    if (s.phase !== 'wave') return;

    while (d.queue.length && now >= d.queue[0]) {            // spawn
      const t0 = d.queue.shift();
      s.enemies.push({ id: ++d.seq, t0, spd: d.spd, hp: d.hp, max: d.hp });
    }
    const posOf = (e, t = now) => pathAt(d.path, ((t - e.t0) / 1000) * e.spd);
    // enemies reaching the base
    for (const e of [...s.enemies]) {
      if (((now - e.t0) / 1000) * e.spd >= d.path.total) {
        s.enemies = s.enemies.filter((x) => x !== e);
        if (--s.lives <= 0) { s.phase = 'lost'; d.restartAt = now + 8000; return; }
      }
    }
    // towers fire: pick the enemy furthest along the path within range
    for (const t of s.towers) {
      if (now < (d.cd[t.id] || 0)) continue;
      const st = stats(t.lv); let best = null, bs = -1;
      for (const e of s.enemies) {
        if (e.t0 > now) continue;
        const sp = ((now - e.t0) / 1000) * e.spd, p = pathAt(d.path, sp);
        if (Math.hypot(p.x - t.x, p.y - t.y) <= st.range && sp > bs) { best = e; bs = sp; }
      }
      if (!best) continue;
      d.cd[t.id] = now + st.cd;
      const dist = Math.hypot(posOf(best).x - t.x, posOf(best).y - t.y), flight = Math.max(80, (dist / 240) * 1000), t1 = now + flight;
      const hit = posOf(best, t1);                           // where the enemy WILL be: lead the shot
      s.shots.push({ x0: t.x, y0: t.y, x1: Math.round(hit.x), y1: Math.round(hit.y), t0: now, t1: Math.round(t1) });
      d.pending.push({ at: t1, id: best.id, dmg: st.dmg });
    }
    // apply damage when shots land
    d.pending = d.pending.filter((h) => {
      if (now < h.at) return true;
      const e = s.enemies.find((x) => x.id === h.id);
      if (e && (e.hp -= h.dmg) <= 0) { s.enemies = s.enemies.filter((x) => x !== e); s.gold += 8; s.kills++; }
      return false;
    });
    // wave cleared
    if (!d.queue.length && !s.enemies.length) {
      if (s.wave >= WAVES) { s.phase = 'won'; d.restartAt = now + 8000; }
      else { s.phase = 'prep'; s.waveAt = now + 7000; s.gold += 30; }
    }
  },

  onLayout(room) { if (room.state) this.start(room); },
};

/** Path through the phones in table order (snake through grid rows); serpentine over the world otherwise. */
function waypoints(room) {
  const W = room.world;
  if (room.mode === 'phones') {
    const { cols, rows } = room.layout, order = [];
    for (let r = 0; r < rows; r++) {
      const row = [];
      for (let c = 0; c < cols; c++) { const v = room.views[room.slots[r * cols + c]]; if (v) row.push(v); }
      order.push(...(r % 2 ? row.reverse() : row));
    }
    if (order.length >= 3) {
      const pts = order.map((v, i) => [v.x + v.w / 2, v.y + v.h / 2 + (i % 2 ? 0.22 : -0.22) * v.h]);
      pts.unshift([order[0].x - 8, pts[0][1]]);                                          // enter from off-table
      return pts;
    }
  }
  return [[-0.03, 0.22], [0.8, 0.22], [0.8, 0.5], [0.2, 0.5], [0.2, 0.78], [1.03, 0.78]].map(([u, v]) => [u * W.w, v * W.h]);
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
