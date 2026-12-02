// Horse race. Players tap to spur their horse. Progress is 0..1 along the whole world width,
// so with phones in a row the horses gallop from one phone onto the next.
export default {
  id: 'race',
  name: 'Horse Race',
  blurb: 'Tap like mad! Lay phones in a row and the horses run across all of them.',
  modes: ['screen', 'phones'],

  start(room) {
    room.state = {
      phase: 'countdown',
      startAt: room.now() + 4000,
      winner: null,
      horses: room.players.map((p) => ({ id: p.id, name: p.name, color: p.color, x: 0, v: 0 })),
    };
  },

  input(room, player, msg) {
    const s = room.state;
    if (s.phase !== 'racing' || !msg.tap) return;
    const h = s.horses.find((h) => h.id === player.id);
    if (h) h.v += 0.02;
  },

  tick(room, dt) {
    const s = room.state;
    if (s.phase === 'countdown' && room.now() >= s.startAt) s.phase = 'racing';
    if (s.phase !== 'racing') return;
    for (const h of s.horses) {
      h.x = Math.min(1, h.x + h.v * dt);
      h.v *= Math.pow(0.5, dt / 0.6);
      if (h.x >= 1 && !s.winner) { s.winner = h.id; s.phase = 'done'; s.doneAt = room.now(); }
    }
    for (const h of s.horses) { h.x = +h.x.toFixed(4); h.v = +h.v.toFixed(4); }
  },

  onLeave(room, dev) {
    if (room.state?.horses) room.state.horses = room.state.horses.filter((h) => h.id !== dev.id);
  },
};
