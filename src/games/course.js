// Crazy Course: a chicken-horse party game on the table. Every round: PICK a piece (privately, from three offers),
// PLACE it somewhere on your own phone (nobody sees it until the reveal), then everybody RUNS the course you just built.
// Points: finish the course, be first, and trap people. But if EVERYONE finishes the level was too easy and nobody scores;
// if nobody does it was too hard. So you want a course that is hard for the others and possible for you.
//
// Server-authoritative platformer on planck (gravity), steering inside the 60 Hz substep hook (like bumper).
import { defineGame, Physics, getArena } from '../engine/index.js';
import { PIECES, KEYS, CHAR, TIMING, SCORE, snap, rectOf, overlaps, sawPos, circleHitsRect } from '../../public/shared/course-model.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export default defineGame({
  id: 'course',
  name: 'Crazy Course',
  blurb: 'Build the obstacle course together, then race it. Everyone finishing = nobody scores!',
  needs: '2+ phones, any layout',
  minPlayers: 2,
  hz: 60,
  first: 'pick',
  onLayout: 'restart',

  setup(g) {
    Object.assign(g.data, { pieces: [], seq: 0, round: 0, ctl: {}, pick: {}, pending: {}, jump: {}, deaths: [] });
    Object.assign(g.state, { round: 0, base: null, pieces: [], offers: {}, ready: [], bodies: [], hits: [], note: '', pings: [] });
  },

  phases: {
    /** Everybody privately picks one of three offered pieces. */
    pick: {
      ms: TIMING.pickMs, next: 'place',
      enter: newRound,
      until: (g) => g.state.ready.length >= g.players.length,
      leave(g) { for (const p of g.players) if (!g.data.pick[p.id]) g.data.pick[p.id] = g.state.offers[p.id][0]; g.state.ready = []; },   // dozed off: first offer
    },
    /** Everybody places it on their own phone; nobody sees it until the reveal. */
    place: {
      ms: TIMING.placeMs, next: 'run',
      tick(g) { g.state.pings = g.state.pings.filter((p) => g.now() - p.t < 700); },
      until: (g) => g.state.ready.length >= g.players.length,
      leave(g) { for (const p of g.players) if (!g.data.pending[p.id]) { const spot = randomSpot(g.room, g.data.pick[p.id], p.id); if (spot) g.data.pending[p.id] = spot; } },
    },
    /** Reveal, countdown, run. Ends when nobody is still running or time is up. */
    run: {
      next: 'score',
      enter: reveal,
      tick: runTick,
      until: (g) => g.state.players.every((p) => p.status !== 'run') || g.now() >= g.state.endsAt,
    },
    score: {
      ms: TIMING.scoreMs, enter: scoreRound,
      next: (g) => (g.state.players.some((p) => p.score >= SCORE.win) ? 'done' : 'pick'),
    },
    done: {
      ms: TIMING.doneMs, next: 'RESTART',
      enter(g) { const top = [...g.state.players].sort((a, b) => b.score - a.score)[0]; g.state.winner = top.id; g.fx('win'); },
    },
  },

  input(g, player, m) {
    const s = g.state, d = g.data;
    if (!s.base) return;
    if (s.phase === 'pick' || s.phase === 'place') {
      if (m.k !== undefined && s.offers[player.id]?.includes(m.k) && !d.pending[player.id]) {
        d.pick[player.id] = m.k;
        if (s.phase === 'pick' && !s.ready.includes(player.id)) s.ready.push(player.id);
      }
      if (s.phase === 'place' && m.u !== undefined && m.v !== undefined && !d.pending[player.id]) {
        const k = d.pick[player.id]; if (!k) return;
        const W = g.world, spot = tryPlace(g.room, k, m.u * W.w, m.v * W.h, player.id);
        if (spot) { d.pending[player.id] = spot; if (!s.ready.includes(player.id)) s.ready.push(player.id); g.fx('place'); }
        else { s.pings.push({ x: Math.round(m.u * W.w), y: Math.round(m.v * W.h), t: g.now() }); g.fx('squeak', { x: m.u * W.w, y: m.v * W.h }); }
      }
      return;
    }
    if (s.phase === 'run' && m.k && 'lrj'.includes(m.k)) {
      const c = (d.ctl[player.id] ||= {});
      if (m.k === 'j') { if (!m.up) d.jump[player.id] = g.now() + CHAR.jumpBufferMs; }
      else c[m.k] = !m.up;
    }
  },

  onLeave(g, dev) { delete g.state.offers[dev.id]; g.data.phys?.remove(dev.id); },
});

function newRound(g) {
  const d = g.data, s = g.state;
  d.round++; s.round = d.round;
  d.base = baseFor(g.room); s.base = d.base.rects;
  if (d.pieces.length >= Math.max(8, g.players.length * 5)) { d.pieces = []; s.note = 'The course was getting silly: cleared!'; } else s.note = '';
  s.pieces = d.pieces;
  Object.assign(d, { pick: {}, pending: {}, deaths: [], finished: [], ctl: {}, jump: {}, phys: null });
  s.offers = {};
  for (const p of g.players) s.offers[p.id] = offer(g.rand);
  g.roster(() => ({ status: 'wait', rank: 0 }));
  Object.assign(s, { bodies: [], ready: [], result: null, winner: null });
}

/** Everybody's pieces appear at once; physics world for the run: base platforms + every solid piece + the blobs. */
function reveal(g) {
  const s = g.state, d = g.data, now = g.now();
  for (const p of g.players) {
    const sp = d.pending[p.id]; if (!sp) continue;
    d.pieces.push({ ...sp, id: ++d.seq, owner: p.id, t0: now, dir: g.rand.chance(0.5) ? -1 : 1 });
  }
  s.pieces = d.pieces; s.ready = [];
  g.fx('boom', { s: 0.5 });
  const phys = (d.phys = new Physics({ gravity: [0, CHAR.gravity] }));
  for (const [i, r] of d.base.rects.entries()) phys.addBox({ id: 'base' + i, x: r.x + r.w / 2, y: r.y + r.h / 2, w: r.w, h: r.h, restitution: 0 });
  for (const pc of d.pieces) if (pc.kind !== 'spikes' && pc.kind !== 'saw') phys.addBox({ id: 'pc' + pc.id, x: pc.x, y: pc.y, w: pc.w, h: pc.h, restitution: 0 });
  const n = g.players.length, st = d.base.rects[0], gap = Math.min(8, (st.w - 12) / Math.max(1, n));
  g.players.forEach((p, i) => {
    phys.addCircle({ id: p.id, x: 6 + i * gap, y: st.y - CHAR.r - 1, r: CHAR.r, density: 1, restitution: 0, friction: 0.05, fixedRotation: true });
    s.players.find((q) => q.id === p.id).status = 'run';
  });
  phys.onStep(() => control(g));
  s.goAt = now + TIMING.revealMs; s.endsAt = s.goAt + TIMING.runMs;
}

/** Per 60 Hz substep: steering, jumping, springs, belts. Only after the countdown. */
function control(g) {
  const s = g.state, d = g.data, now = g.now();
  if (now < s.goAt) return;
  for (const pl of s.players) {
    if (pl.status !== 'run' || !d.phys.has(pl.id)) continue;
    const c = d.ctl[pl.id] || {}, v = d.phys.vel(pl.id), p = d.phys.pos(pl.id), grounded = d.phys.grounded(pl.id);
    let tx = ((c.r ? 1 : 0) - (c.l ? 1 : 0)) * CHAR.speed;
    let spring = false;
    if (grounded) {
      for (const pc of d.pieces) {
        if (pc.kind !== 'belt' && pc.kind !== 'spring') continue;
        const top = pc.y - pc.h / 2;
        if (Math.abs(p.y + CHAR.r - top) < 2.2 && p.x > pc.x - pc.w / 2 - 1 && p.x < pc.x + pc.w / 2 + 1) { if (pc.kind === 'belt') tx += pc.dir * CHAR.beltV; else spring = true; }
      }
    }
    d.phys.steer(pl.id, tx, v.y, grounded ? 16 : 7);
    if (spring) { d.phys.kick(pl.id, 0, -CHAR.springV - v.y); g.fx('boing', { x: p.x, y: p.y }); }
    else if (grounded && d.jump[pl.id] > now) { d.phys.kick(pl.id, 0, -CHAR.jumpV - v.y); d.jump[pl.id] = 0; g.fx('jump', { x: p.x, y: p.y }); }
    if (v.y > CHAR.maxFall) d.phys.kick(pl.id, 0, CHAR.maxFall - v.y);
  }
}

function runTick(g, dt) {
  const s = g.state, d = g.data, now = g.now(), W = g.world;
  s.hits = s.hits.filter((h) => now - h.t < 600);
  s.pings = s.pings.filter((p) => now - p.t < 700);
  d.phys.step(dt);
  for (const c of d.phys.drainContacts()) if (c.impulse > 0.25) s.hits.push({ x: Math.round(c.x), y: Math.round(c.y), t: now, s: +Math.min(1, c.impulse / 2).toFixed(2) });
  s.hits = s.hits.slice(-10);
  if (now >= s.goAt) {
    const goal = d.base.goal;
    for (const pl of s.players) {
      if (pl.status !== 'run' || !d.phys.has(pl.id)) continue;
      const p = d.phys.pos(pl.id);
      if (p.y > W.h + 14 || p.x < -14 || p.x > W.w + 14) { kill(g, pl, null, p); continue; }
      let by = null;
      for (const pc of d.pieces) {
        if (pc.kind === 'spikes' && circleHitsRect(p.x, p.y, CHAR.r * 0.8, { x: pc.x - pc.w / 2, y: pc.y - pc.h / 2 - 2.5, w: pc.w, h: pc.h + 2.5 })) by = pc;
        else if (pc.kind === 'saw') { const q = sawPos(pc, now); if (Math.hypot(q.x - p.x, q.y - p.y) < pc.r + CHAR.r * 0.7) by = pc; }
        if (by) break;
      }
      if (by) { kill(g, pl, by, p); continue; }
      if (circleHitsRect(p.x, p.y, CHAR.r * 0.6, goal)) {
        pl.status = 'done'; d.finished.push(pl.id); pl.rank = d.finished.length;
        d.phys.remove(pl.id); g.fx('coin', { x: p.x, y: p.y }); g.fx('win', { x: p.x, y: p.y, s: 0.4 });
      }
    }
  }
  s.bodies = d.phys.snapshot();
}

function kill(g, pl, by, p) {
  const d = g.data;
  pl.status = 'dead'; d.phys.remove(pl.id);
  if (by && by.owner !== pl.id) d.deaths.push({ victim: pl.id, owner: by.owner });
  g.fx(by?.kind === 'saw' ? 'smash' : 'splat', { x: clamp(p.x, 0, g.world.w), y: clamp(p.y, 0, g.world.h), s: 1, c: pl.color });
}

/** Points: finishers +10, first +5, trap kills +3. Everyone finishing (too easy) or nobody (too hard) scores nothing. */
function scoreRound(g) {
  const s = g.state, d = g.data, n = s.players.length;
  for (const pl of s.players) if (pl.status === 'run') { pl.status = 'dead'; d.phys.remove(pl.id); }      // out of time
  const done = s.players.filter((p) => p.status === 'done');
  const gain = Object.fromEntries(s.players.map((p) => [p.id, 0]));
  let note;
  if (done.length === n && n > 1) note = 'TOO EASY! Everyone made it, so nobody scores.';
  else if (done.length === 0) note = 'TOO HARD! Nobody made it, so nobody scores.';
  else {
    for (const p of done) gain[p.id] += SCORE.finish + (p.rank === 1 ? SCORE.first : 0);
    for (const k of d.deaths) gain[k.owner] += SCORE.trap;
    note = `${done.length} of ${n} made it!`;
  }
  for (const p of s.players) { p.gain = gain[p.id]; g.score(p.id, gain[p.id]); }
  s.result = { note, gain }; s.bodies = []; d.phys = null;
  g.fx(done.length ? 'coin' : 'lose');
}

function offer(rand) {
  const pool = [...KEYS], out = [];
  while (out.length < 3) out.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
  if (!out.some((k) => PIECES[k].kind === 'solid')) out[2] = rand() < 0.5 ? 'b' : 'l';      // always at least one way to build, never only hazards
  return out;
}

/** Start/goal platforms: each side of a pit in the middle, on the straightest corridor of screens. */
function baseFor(room) {
  const W = room.world, H = W.h, arena = getArena(room);
  const pit = clamp(W.w * 0.32, 50, 110), pw = (W.w - pit) / 2, top = snap(arena.lane(H * 0.62));
  const start = { x: 0, y: top, w: pw, h: 6 }, goal = { x: W.w - pw, y: top, w: pw, h: 6 };
  return { rects: [start, goal], goal: { x: goal.x + pw * 0.4, y: top - 18, w: pw * 0.6 + 14, h: 22 }, pit, top, keepOut: [{ x: 0, y: top - 12, w: pw, h: 20 }, { x: goal.x, y: top - 12, w: pw, h: 20 }] };
}

/** Is a piece of kind k centred at (x, y) allowed there? Returns the piece spec or null. */
export function tryPlace(room, k, x, y, owner) {
  const d = room.data, W = room.world, def = PIECES[k]; if (!def) return null;
  const spot = { ...def, k, x: snap(x), y: snap(y) }, r = rectOf(spot), arena = getArena(room);
  if (r.x < 0 || r.y < W.h * 0.08 || r.x + r.w > W.w || r.y + r.h > W.h * 0.96) return null;
  for (const [cx, cy] of [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.h], [r.x + r.w, r.y + r.h], [r.x + r.w / 2, r.y + r.h / 2]]) if (!arena.open(cx, cy)) return null;   // every part on a screen
  if (d.base.keepOut.some((b) => overlaps(r, b, 0))) return null;
  for (const pc of d.pieces) if (overlaps(r, rectOf(pc), 1.5)) return null;
  for (const [id, pend] of Object.entries(d.pending)) if (id !== owner && overlaps(r, rectOf(pend), 1.5)) return null;
  return spot;
}
function randomSpot(room, k, owner) {
  const d = room.data, W = room.world;
  for (let i = 0; i < 60; i++) {
    const x = W.w * (0.3 + d.rand() * 0.4), y = W.h * (0.25 + d.rand() * 0.6), sp = tryPlace(room, k, x, y, owner);
    if (sp) return sp;
  }
  return null;
}
