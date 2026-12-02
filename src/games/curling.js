// Curling. The sheet is the whole table: a row of phones makes a long sheet and stones slide across the seams.
// Drag anywhere (pull back, like a slingshot) and release to throw. Tap the ↻ icon by the hack to flip the curl.
// Rules: 2 stones each per end, 3 ends. Closest to the button scores 1 point per stone that beats every
// opponent's best stone. Stones that stop short of the hog line or leave the sheet are removed.
import { Physics, pushHits } from '../physics.js';
import { getArena } from '../arena.js';

const STONES = 2, ENDS = 3, DAMP = 0.9;

export default {
  id: 'curling',
  name: 'Curling',
  blurb: 'Slide stones down a sheet made of all your phones.',
  needs: 'Best: 2–6 phones in a row',
  modes: ['screen', 'phones'],
  layout: { auto: 'row' },

  start(room) {
    const W = room.world, H = W.h;
    const sr = clamp(H * 0.05, 4, 9), houseR = Math.min(H * 0.34, W.w * 0.17);
    const hx = Math.min(W.w * 0.8, W.w - houseR - 5), hy = getArena(room).lane(H / 2);        // the straightest corridor of screens (H/2 on a plain row)
    const geo = { sr, houseR, hx, hy, hog: W.w * 0.3, hack: Math.max(sr * 2 + 4, 12), icon: null };
    geo.icon = { x: geo.hack, y: H * 0.8, r: clamp(H * 0.09, 5, 8) };
    const vButton = (hx - geo.hack) * DAMP, D = clamp(W.w * 0.2, 30, 80);
    const phys = new Physics();
    const d = (room.data = { phys, geo, k: (vButton * 1.3) / D, D, curlA: H * 0.035, stones: [], seq: 0, aim0: null, turnIdx: 0 });
    const order = room.players.map((p) => p.id);
    d.turns = Array.from({ length: STONES }, () => order).flat();
    phys.onStep(() => {                                   // curl + friction snap, every 60 Hz substep
      for (const st of d.stones) {
        const v = phys.vel(st.id); if (!v) continue;
        const sp = Math.hypot(v.x, v.y);
        if (sp < 5) { phys.stop(st.id); continue; }
        const a = d.curlA * Math.min(1, sp / 40) * st.spin;
        phys.accel(st.id, (v.y / sp) * a, (-v.x / sp) * a);
      }
    });
    room.state = {
      phase: order.length ? 'aim' : 'idle', turn: d.turns[0] || null, end: 1, ends: ENDS, spin: 1, aim: null,
      stonesLeft: d.turns.length, geo, D, players: room.players.map((p) => ({ id: p.id, name: p.name, color: p.color, score: 0 })),
      stones: [], bodies: [], banner: null, hits: [],
    };
  },

  input(room, player, m) {
    const d = room.data, s = room.state, W = room.world;
    if (!d.phys || s.phase !== 'aim' || player.id !== s.turn) return;
    const x = m.u * W.w, y = m.v * W.h;
    if (m.ph === 'down') {
      const ic = d.geo.icon;
      if (Math.hypot(x - ic.x, y - ic.y) < ic.r + 3) { s.spin *= -1; return; }
      d.aim0 = { x, y }; s.aim = { x0: x, y0: y, x1: x, y1: y };
    } else if (m.ph === 'move' && d.aim0) {
      s.aim.x1 = x; s.aim.y1 = y;
    } else if (m.ph === 'up' && d.aim0) {
      const dx = d.aim0.x - x, dy = d.aim0.y - y, len = Math.hypot(dx, dy);
      d.aim0 = null; s.aim = null;
      if (len < 6) return;                                // too small: cancel
      const sp = Math.min(len, d.D) * d.k;
      const id = 's' + ++d.seq, g = d.geo;
      d.phys.addCircle({ id, x: g.hack, y: g.hy, r: g.sr, density: 1, restitution: 0.75, friction: 0, damping: DAMP, angularDamping: 0.4 });
      d.phys.setPos(id, g.hack, g.hy, (dx / len) * sp, (dy / len) * sp);
      d.phys.setSpin(id, -s.spin * 3);
      d.stones.push({ id, owner: player.id, spin: s.spin });
      s.stones.push({ id, owner: player.id });
      s.phase = 'sliding'; d.throwAt = room.now(); s.stonesLeft--;
    }
  },

  tick(room, dt) {
    const d = room.data, s = room.state, W = room.world, now = room.now();
    if (!d.phys) return;
    d.phys.step(dt);
    pushHits(s, d.phys.drainContacts(), now);
    // out of play
    for (const st of [...d.stones]) {
      const p = d.phys.pos(st.id);
      if (p.x < 0 || p.x > W.w || p.y < 0 || p.y > W.h || !getArena(room).open(p.x, p.y)) remove(d, s, st.id);
    }
    if (s.phase === 'sliding' && now - d.throwAt > 500 && d.phys.isSettled(5)) {
      for (const st of [...d.stones]) if (d.phys.pos(st.id).x < d.geo.hog) remove(d, s, st.id);   // short of the hog line
      d.turnIdx++;
      if (d.turnIdx >= d.turns.length) scoreEnd(room);
      else { s.turn = d.turns[d.turnIdx]; s.phase = 'aim'; }
    }
    if ((s.phase === 'scoring' || s.phase === 'done') && now >= d.nextAt) {
      if (s.phase === 'done') return this.start(room);
      for (const st of [...d.stones]) remove(d, s, st.id);
      s.end++; d.turnIdx = 0; s.turn = d.turns[0]; s.stonesLeft = d.turns.length; s.banner = null; s.phase = 'aim';
    }
    s.bodies = d.phys.snapshot();
  },

  onLayout(room) { if (room.state) this.start(room); },
  onLeave(room) { if (room.state) this.start(room); },
};

function remove(d, s, id) {
  d.phys.remove(id);
  d.stones = d.stones.filter((x) => x.id !== id);
  s.stones = s.stones.filter((x) => x.id !== id);
}

function scoreEnd(room) {
  const d = room.data, s = room.state, g = d.geo, now = room.now();
  const ranked = d.stones.map((st) => { const p = d.phys.pos(st.id); return { owner: st.owner, dist: Math.hypot(p.x - g.hx, p.y - g.hy) }; })
    .filter((x) => x.dist < g.houseR + g.sr).sort((a, b) => a.dist - b.dist);       // must touch the house
  let text = 'No score';
  if (ranked.length) {
    const w = ranked[0].owner, other = ranked.find((x) => x.owner !== w), lim = other ? other.dist : Infinity;
    const pts = ranked.filter((x) => x.owner === w && x.dist < lim).length;
    const pl = s.players.find((p) => p.id === w); pl.score += pts;
    text = `${pl.name} scores ${pts}`;
  }
  s.banner = text; s.phase = 'scoring'; s.turn = null; d.nextAt = now + 5000;
  if (s.end >= ENDS) {
    const best = [...s.players].sort((a, b) => b.score - a.score);
    s.banner = best.length > 1 && best[0].score === best[1].score ? 'Draw!' : `🏆 ${best[0]?.name} wins!`;
    s.phase = 'done'; d.nextAt = now + 8000;
  }
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
