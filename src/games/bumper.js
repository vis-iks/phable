// Bumper: sumo with bumpers. Touch to steer your bumper toward your finger; each fresh touch
// is a lunge. Get knocked off the (shrinking) arena and you lose a life. Last bumper standing wins.
// Physics runs on the server (src/physics.js); clients interpolate snapshots.
import { Physics } from '../physics.js';
import { getArena } from '../arena.js';
import { fx, fxPrune } from '../fx.js';

import { STEER_GAIN, STEER_MAX, STEER_RESP, DASH_SPEED, DASH_CD, DAMPING, MAX_SPEED } from '../../public/shared/bumper-model.js';
const LIVES = 3, SHRINK_AFTER = 18000;

export default {
  id: 'bumper',
  name: 'Bumper',
  blurb: 'Sumo with physics. Lay four phones in a 2×2 and fight across the seams.',
  modes: ['screen', 'phones'],
  hz: 60,

  start(room) {
    const W = room.world, d = (room.data = { phys: new Physics(), t: {}, cd: {}, respawn: {}, scores: room.data.scores || {} });
    const m = Math.min(W.w, W.h);
    d.R = clamp(m * 0.075, 6, 16);
    d.arena0 = { x: 4, y: 4, w: W.w - 8, h: W.h - 8 };
    // pegs: static obstacles
    const arena = getArena(room);                             // blank areas (mixed phone shapes) are the void: pegs and spawns stay on screens
    d.statics = [[0.3, 0.3], [0.7, 0.3], [0.3, 0.7], [0.7, 0.7]].map(([u, v], i) => { const q = arena.nearestOpen(u * W.w, v * W.h); return { id: 'peg' + i, x: q.x, y: q.y, r: d.R * 0.7 }; });
    for (const p of d.statics) d.phys.addCircle({ ...p, isStatic: true, restitution: 1.1 });
    // Steering must be applied EVERY 60 Hz substep (Box2D clears forces after each step), otherwise the
    // effective strength would depend on the server tick rate. The client prediction mirrors exactly this law.
    d.phys.onStep(() => {
      if (room.state?.phase !== 'racing') return;
      for (const [id, t] of Object.entries(d.t)) {
        const q = d.phys.pos(id); if (!q) continue;
        const dx = t.x - q.x, dy = t.y - q.y, l = Math.hypot(dx, dy), sp = Math.min(l * STEER_GAIN, STEER_MAX);
        d.phys.steer(id, l > 1 ? (dx / l) * sp : 0, l > 1 ? (dy / l) * sp : 0, STEER_RESP);
      }
    });
    const players = room.players;
    d.spawns = {};
    players.forEach((p, i) => {
      const a = (i / players.length) * Math.PI * 2 - Math.PI / 2;
      d.spawns[p.id] = arena.nearestOpen(W.w / 2 + Math.cos(a) * W.w * 0.32, W.h / 2 + Math.sin(a) * W.h * 0.32);
      spawn(d, p.id);
      d.scores[p.id] ??= 0;
    });
    room.state = {
      phase: 'countdown', startAt: room.now() + 3500, goAt: 0, winner: null,
      arena: d.arena0, R: d.R, statics: d.statics.map(({ x, y, r }) => ({ x, y, r })),
      players: players.map((p) => ({ id: p.id, name: p.name, color: p.color, lives: LIVES, score: d.scores[p.id] || 0 })),
      bodies: d.phys.snapshot(), hits: [],
    };
  },

  input(room, player, m) {
    const d = room.data, s = room.state, W = room.world;
    if (!d.phys?.has(player.id) || !(m.u >= 0 && m.u <= 1 && m.v >= 0 && m.v <= 1)) {
      if (m.up) delete d.t[player.id];
      return;
    }
    if (m.up) { delete d.t[player.id]; return; }
    const tgt = { x: m.u * W.w, y: m.v * W.h };
    d.t[player.id] = tgt;
    if (m.down && s.phase === 'racing' && room.now() > (d.cd[player.id] || 0)) {    // lunge
      const p = d.phys.pos(player.id), dx = tgt.x - p.x, dy = tgt.y - p.y, l = Math.hypot(dx, dy) || 1;
      d.phys.kick(player.id, (dx / l) * DASH_SPEED, (dy / l) * DASH_SPEED);
      d.cd[player.id] = room.now() + DASH_CD;
    }
  },

  tick(room, dt) {
    const d = room.data, s = room.state, now = room.now(), W = room.world;
    if (s.phase === 'countdown' && now >= s.startAt) { s.phase = 'racing'; s.goAt = now; fx(s, 'go', now); }

    if (s.phase === 'racing') {
      // arena shrink
      const el = now - s.goAt, ins = clamp(((el - SHRINK_AFTER) / 1000) * 1.2, 0, Math.min(W.w, W.h) * 0.27);
      const A = d.arena0;
      s.arena = { x: A.x + ins, y: A.y + ins, w: A.w - 2 * ins, h: A.h - 2 * ins };
      for (const p of s.players) if (d.phys.has(p.id)) d.phys.clampSpeed(p.id, MAX_SPEED);
    }
    d.phys.step(dt);

    for (const c of d.phys.drainContacts()) {
      if (c.impulse > 0.15) s.hits.push({ x: Math.round(c.x), y: Math.round(c.y), t: now, s: +Math.min(1, c.impulse / 1.5).toFixed(2) });
    }
    s.hits = s.hits.filter((h) => now - h.t < 600).slice(-12);
    fxPrune(s, now);

    if (s.phase === 'racing') {
      const A = s.arena;
      for (const p of s.players) {
        if (d.respawn[p.id]) { if (now >= d.respawn[p.id]) { delete d.respawn[p.id]; spawn(d, p.id); } continue; }
        if (!d.phys.has(p.id)) continue;
        const q = d.phys.pos(p.id);
        if (q.x < A.x || q.x > A.x + A.w || q.y < A.y || q.y > A.y + A.h || !getArena(room).open(q.x, q.y)) {       // ring-out (or into the void)
          fx(s, 'splat', now, { x: Math.max(A.x, Math.min(A.x + A.w, q.x)), y: Math.max(A.y, Math.min(A.y + A.h, q.y)), s: 1, c: p.color });
          d.phys.remove(p.id);
          if (--p.lives > 0) d.respawn[p.id] = now + 1500;
        }
      }
      const alive = s.players.filter((p) => p.lives > 0);
      if (s.players.length >= 2 ? alive.length <= 1 : alive.length === 0) {
        s.phase = 'done'; s.doneAt = now; s.winner = alive[0]?.id || null; fx(s, 'win', now);
        if (s.winner) { d.scores[s.winner]++; s.players.find((p) => p.id === s.winner).score = d.scores[s.winner]; }
        d.restartAt = now + 6000;
      }
    }
    if (s.phase === 'done' && now >= d.restartAt) { const scores = d.scores; room.data = { scores }; this.start(room); return; }
    s.bodies = d.phys.snapshot();
  },

  onLayout(room) { if (room.state) this.start(room); },       // world changed: rebuild the arena
  onLeave(room, dev) {
    const d = room.data; if (!d?.phys) return;
    d.phys.remove(dev.id);
    room.state.players = room.state.players.filter((p) => p.id !== dev.id);
  },
};

function spawn(d, id) {
  const sp = d.spawns[id];
  if (d.phys.has(id)) d.phys.remove(id);
  d.phys.addCircle({ id, x: sp.x, y: sp.y, r: d.R, density: 1, restitution: 0.85, friction: 0, damping: DAMPING });
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
