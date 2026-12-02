// Toss: flick a ball and it flies across every connected screen, bouncing off the outer
// edges of the combined world. Balls are stored as (origin, velocity, t0) so each client
// simulates them locally against the synced clock - zero per-frame traffic.
export default {
  id: 'toss',
  name: 'Toss',
  blurb: 'Flick balls across the table. The best test that your phones are truly one surface.',
  modes: ['screen', 'phones'],

  start(room) { room.state = { balls: [], seq: 0 }; },

  input(room, player, m) {
    const s = room.state, w = room.world;
    if (!(m.u >= 0 && m.u <= 1 && m.v >= 0 && m.v <= 1)) return;
    const cap = 1500, vx = clamp(+m.vx || 0, -cap, cap), vy = clamp(+m.vy || 0, -cap, cap);
    const sp = Math.hypot(vx, vy);
    const k = sp < 60 ? 0 : 1;           // plain tap: a gentle random drift
    s.balls.push({
      id: ++s.seq, color: player.color,
      x: +(m.u * w.w).toFixed(1), y: +(m.v * w.h).toFixed(1),
      vx: k ? vx : (Math.random() - 0.5) * 300, vy: k ? vy : (Math.random() - 0.5) * 300,
      t0: room.now(), life: 25000,
    });
    if (s.balls.length > 40) s.balls.shift();
  },

  tick(room) {
    const s = room.state, t = room.now();
    const n = s.balls.length;
    s.balls = s.balls.filter((b) => t - b.t0 < b.life);
    if (n !== s.balls.length) return;
  },
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
