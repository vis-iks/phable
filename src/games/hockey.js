// Table ice hockey. Phones in a row are the rink; each phone is a player. Your paddle follows your finger
// inside YOUR phone's screen (so teammates/opponents never fight over the same touch); the puck flows across
// every phone. Left half of the table vs right half. First to 5.
// Latency-sensitive, so: 60 Hz sim, short interpolation delay, and the client draws your own paddle at your
// finger immediately (local prediction) while the server stays authoritative for the puck.
import { Physics, pushHits } from '../physics.js';
import { getArena } from '../arena.js';
import { fx, fxPrune } from '../fx.js';

const GOALS_TO_WIN = 5;

export default {
  id: 'hockey',
  name: 'Table Hockey',
  blurb: 'Left half vs right half. Your paddle lives on your own phone.',
  needs: '2–6 phones in a row (landscape is best)',
  modes: ['screen', 'phones'],
  layout: { auto: 'row' },
  minPlayers: 2,
  hz: 60,

  start(room) {
    const W = room.world, H = W.h;
    const R = clamp(H * 0.12, 6, 14), pr = R * 0.55, goalH = H * 0.42;
    const phys = new Physics();
    const d = (room.data = { phys, R, pr, goalH, team: {}, area: {}, stuckSince: 0, scores: [0, 0] });
    // walls (goal openings in the end walls)
    const T = 30, seg = (H - goalH) / 2;
    phys.addBox({ id: 'wt', x: W.w / 2, y: -T / 2, w: W.w + 2 * T, h: T, restitution: 0.9 });
    phys.addBox({ id: 'wb', x: W.w / 2, y: H + T / 2, w: W.w + 2 * T, h: T, restitution: 0.9 });
    for (const [n, x] of [['l', -T / 2], ['r', W.w + T / 2]]) {
      phys.addBox({ id: 'w' + n + 'u', x, y: seg / 2, w: T, h: seg, restitution: 0.9 });
      phys.addBox({ id: 'w' + n + 'd', x, y: H - seg / 2, w: T, h: seg, restitution: 0.9 });
    }
    // dead space (blank areas next to phones of a different shape) becomes wall, so the puck can never leave the screens;
    // the goal mouths stay clear so goals still count
    const arena = getArena(room);
    arena.deadBoxes([{ x: 0, y: (H - goalH) / 2, w: pr * 4, h: goalH }, { x: W.w - pr * 4, y: (H - goalH) / 2, w: pr * 4, h: goalH }])
      .forEach((b, i) => phys.addBox({ id: 'dead' + i, x: b.x, y: b.y, w: b.w, h: b.h, restitution: 0.9 }));
    d.centre = arena.nearestOpen(W.w / 2, H / 2);
    phys.addCircle({ id: 'puck', x: d.centre.x, y: d.centre.y, r: pr, density: 0.4, restitution: 0.95, friction: 0, damping: 0.35, bullet: true });

    // teams + paddle areas
    const players = room.players, perTeam = [0, 0];
    players.forEach((p, i) => {
      const view = room.views[p.id];
      const team = room.mode === 'phones' && view ? (view.x + view.w / 2 > W.w / 2 + 1 ? 1 : 0) : i % 2;
      d.team[p.id] = team; perTeam[team]++;
      d.area[p.id] = areaFor(room, p, team, R);
      const a = d.area[p.id];
      phys.addCircle({ id: p.id, x: (a.x0 + a.x1) / 2, y: (a.y0 + a.y1) / 2, r: R, kinematic: true, restitution: 0.9 });
    });
    room.state = {
      phase: 'countdown', startAt: room.now() + 3500, score: [0, 0], goalAt: 0, goalBy: null, winner: null,
      rink: { w: W.w, h: H, goalH }, R, pr, team: d.team,
      players: players.map((p) => ({ id: p.id, name: p.name, color: p.color })), bodies: phys.snapshot(), hits: [],
    };
  },

  input(room, player, m) {
    const d = room.data, W = room.world;
    if (!d.phys?.has(player.id)) return;
    if (m.up) { d.phys.unfollow(player.id); return; }
    const a = d.area[player.id];
    d.phys.follow(player.id, clamp(m.u * W.w, a.x0, a.x1), clamp(m.v * W.h, a.y0, a.y1), 900);
  },

  tick(room, dt) {
    const d = room.data, s = room.state, now = room.now(), W = room.world;
    if (s.phase === 'countdown' && now >= s.startAt) { s.phase = 'play'; serve(d, W, 0); d.stuckSince = now; fx(s, 'go', now); }
    d.phys.step(dt);
    pushHits(s, d.phys.drainContacts(), now); fxPrune(s, now);
    d.phys.clampSpeed('puck', 1000);
    const p = d.phys.pos('puck'), v = d.phys.speed('puck');

    if (s.phase === 'play') {
      let by = null;
      if (p.x < -d.pr * 0.5) by = 1; else if (p.x > W.w + d.pr * 0.5) by = 0;
      if (p.y < -60 || p.y > W.h + 60 || p.x < -80 || p.x > W.w + 80) { serve(d, W, 0); }       // escaped: re-serve
      if (by !== null) {
        s.score[by]++; s.goalAt = now; s.goalBy = by; s.phase = 'goal'; fx(s, 'goal', now, { s: 1 });
        if (s.score[by] >= GOALS_TO_WIN) { s.phase = 'done'; s.winner = by; d.restartAt = now + 7000; }
      }
      if (v > 12) d.stuckSince = now;
      else if (now - d.stuckSince > 3500) { serve(d, W, 0); d.stuckSince = now; }               // stuck in a corner
    } else if (s.phase === 'goal' && now - s.goalAt > 1700) {
      serve(d, W, s.goalBy === 0 ? 1 : 0); s.phase = 'play'; d.stuckSince = now;                // conceding side gets the puck
    } else if (s.phase === 'done' && now >= d.restartAt) { this.start(room); return; }
    s.bodies = d.phys.snapshot();
  },

  onLayout(room) { if (room.state) this.start(room); },
  onLeave(room) { if (room.state) this.start(room); },
};

function serve(d, W, toward) {
  d.phys.setPos('puck', d.centre.x, d.centre.y, toward === 0 ? -60 : 60, 0);
}

/** Where may this player's paddle roam? Own phone's screen (phones mode) or own half (screen mode). */
export function areaFor(room, p, team, R) {
  const W = room.world, view = room.views[p.id];
  if (room.mode === 'phones' && view) {
    return { x0: Math.max(R, view.x + R), x1: Math.min(W.w - R, view.x + view.w - R), y0: Math.max(R, view.y + R), y1: Math.min(W.h - R, view.y + view.h - R) };
  }
  return { x0: team ? W.w / 2 + R : R, x1: team ? W.w - R : W.w / 2 - R, y0: R, y1: W.h - R };
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
