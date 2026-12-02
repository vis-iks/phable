// Crazy Course: a chicken-horse party game on the table. Every round: PICK a piece (privately, from three offers),
// PLACE it somewhere on your own phone (nobody sees it until the reveal), then everybody RUNS the course you just built.
// Points: finish the course, be first, and trap people. But if EVERYONE finishes the level was too easy and nobody scores;
// if nobody does it was too hard. So you want a course that is hard for the others and possible for you.
//
// Server-authoritative platformer on planck (gravity), steering inside the 60 Hz substep hook (like bumper).
import { Physics } from '../physics.js';
import { getArena } from '../arena.js';
import { fx, fxPrune } from '../fx.js';
import { PIECES, KEYS, CHAR, TIMING, SCORE, snap, rectOf, overlaps, sawPos, circleHitsRect } from '../../public/shared/course-model.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rng = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

export default {
  id: 'course',
  name: 'Crazy Course',
  blurb: 'Build the obstacle course together, then race it. Everyone finishing = nobody scores!',
  needs: '2+ phones, any layout',
  modes: ['screen', 'phones'],
  minPlayers: 2,
  hz: 60,

  start(room) {
    const scores = room.data?.scores || {};
    room.data = { scores, rand: rng(room.now() | 0), pieces: [], seq: 0, round: 0, ctl: {}, pick: {}, pending: {}, jump: {}, deaths: [] };
    for (const p of room.players) scores[p.id] ??= 0;
    room.state = { phase: 'wait', round: 0, endsAt: 0, base: null, pieces: [], offers: {}, ready: [], players: [], bodies: [], hits: [], fx: [], note: '', pings: [] };
    this.nextRound(room);
  },

  // ---- phases --------------------------------------------------------------------------------------
  nextRound(room) {
    const d = room.data, s = room.state, now = room.now();
    d.round++; s.round = d.round;
    d.base = baseFor(room); s.base = d.base.rects;
    if (d.pieces.length >= Math.max(8, room.players.length * 5)) { d.pieces = []; s.note = 'The course was getting silly: cleared!'; } else s.note = '';
    s.pieces = d.pieces;
    d.pick = {}; d.pending = {}; d.deaths = []; d.finished = []; d.ctl = {}; d.jump = {};
    s.offers = {};
    for (const p of room.players) s.offers[p.id] = offer(d.rand);
    s.players = room.players.map((p) => ({ id: p.id, name: p.name, color: p.color, score: d.scores[p.id] || 0, status: 'wait', rank: 0 }));
    s.bodies = []; s.ready = []; s.result = null; s.winner = null;
    s.phase = 'pick'; s.endsAt = now + TIMING.pickMs;
    d.phys = null;
  },

  input(room, player, m) {
    const s = room.state, d = room.data;
    if (!s || !d.base) return;
    if (s.phase === 'pick' || s.phase === 'place') {
      if (m.k !== undefined && s.offers[player.id]?.includes(m.k) && !d.pending[player.id]) {
        d.pick[player.id] = m.k;
        if (s.phase === 'pick' && !s.ready.includes(player.id)) s.ready.push(player.id);
      }
      if (s.phase === 'place' && m.u !== undefined && m.v !== undefined && !d.pending[player.id]) {
        const k = d.pick[player.id]; if (!k) return;
        const W = room.world, spot = tryPlace(room, k, m.u * W.w, m.v * W.h, player.id);
        if (spot) { d.pending[player.id] = spot; if (!s.ready.includes(player.id)) s.ready.push(player.id); fx(s, 'place', room.now()); }
        else { s.pings.push({ x: Math.round(m.u * W.w), y: Math.round(m.v * W.h), t: room.now() }); fx(s, 'squeak', room.now(), { x: m.u * W.w, y: m.v * W.h }); }
      }
      return;
    }
    if (s.phase === 'run' && m.k && 'lrj'.includes(m.k)) {
      const c = (d.ctl[player.id] ||= {});
      if (m.k === 'j') { if (!m.up) d.jump[player.id] = room.now() + CHAR.jumpBufferMs; }
      else c[m.k] = !m.up;
    }
  },

  tick(room, dt) {
    const s = room.state, d = room.data, now = room.now();
    if (!s) return;
    fxPrune(s, now); s.pings = s.pings.filter((p) => now - p.t < 700);
    s.hits = s.hits.filter((h) => now - h.t < 600);
    const everyone = room.players.length;

    if (s.phase === 'pick' && (now >= s.endsAt || s.ready.length >= everyone)) {
      for (const p of room.players) if (!d.pick[p.id]) d.pick[p.id] = s.offers[p.id][0];      // dozed off: first offer
      s.ready = []; s.phase = 'place'; s.endsAt = now + TIMING.placeMs;
    } else if (s.phase === 'place' && (now >= s.endsAt || s.ready.length >= everyone)) {
      for (const p of room.players) if (!d.pending[p.id]) { const spot = randomSpot(room, d.pick[p.id], p.id); if (spot) d.pending[p.id] = spot; }
      this.reveal(room);
    } else if (s.phase === 'run') {
      this.run(room, dt);
    } else if (s.phase === 'score' && now >= s.endsAt) {
      this.nextRound(room);
    } else if (s.phase === 'done' && now >= s.endsAt) {
      room.data = { scores: {} }; this.start(room);
    }
  },

  /** Everybody's pieces appear at once; the run starts after a short countdown. */
  reveal(room) {
    const s = room.state, d = room.data, now = room.now();
    for (const p of room.players) {
      const sp = d.pending[p.id]; if (!sp) continue;
      d.pieces.push({ ...sp, id: ++d.seq, owner: p.id, t0: now, dir: d.rand() < 0.5 ? -1 : 1 });
    }
    s.pieces = d.pieces; s.ready = [];
    fx(s, 'boom', now, { s: 0.5 });
    // physics world for the run: base platforms + every solid piece
    const phys = (d.phys = new Physics({ gravity: [0, CHAR.gravity] }));
    for (const [i, r] of d.base.rects.entries()) phys.addBox({ id: 'base' + i, x: r.x + r.w / 2, y: r.y + r.h / 2, w: r.w, h: r.h, restitution: 0 });
    for (const pc of d.pieces) if (pc.kind !== 'spikes' && pc.kind !== 'saw') phys.addBox({ id: 'pc' + pc.id, x: pc.x, y: pc.y, w: pc.w, h: pc.h, restitution: 0 });
    const n = room.players.length, st = d.base.rects[0], gap = Math.min(8, (st.w - 12) / Math.max(1, n));
    room.players.forEach((p, i) => {
      phys.addCircle({ id: p.id, x: 6 + i * gap, y: st.y - CHAR.r - 1, r: CHAR.r, density: 1, restitution: 0, friction: 0.05, fixedRotation: true });
      s.players.find((q) => q.id === p.id).status = 'run';
    });
    phys.onStep(() => this.control(room));
    s.phase = 'run'; s.goAt = now + TIMING.revealMs; s.endsAt = s.goAt + TIMING.runMs;
  },

  /** Per 60 Hz substep: steering, jumping, springs, belts. Only after the countdown. */
  control(room) {
    const s = room.state, d = room.data, now = room.now();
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
      if (spring) { d.phys.kick(pl.id, 0, -CHAR.springV - v.y); fx(s, 'boing', now, { x: p.x, y: p.y }); }
      else if (grounded && d.jump[pl.id] > now) { d.phys.kick(pl.id, 0, -CHAR.jumpV - v.y); d.jump[pl.id] = 0; fx(s, 'jump', now, { x: p.x, y: p.y }); }
      if (v.y > CHAR.maxFall) d.phys.kick(pl.id, 0, CHAR.maxFall - v.y);
    }
  },

  run(room, dt) {
    const s = room.state, d = room.data, now = room.now(), W = room.world;
    d.phys.step(dt);
    for (const c of d.phys.drainContacts()) if (c.impulse > 0.25) s.hits.push({ x: Math.round(c.x), y: Math.round(c.y), t: now, s: +Math.min(1, c.impulse / 2).toFixed(2) });
    s.hits = s.hits.slice(-10);
    if (now >= s.goAt) {
      const goal = d.base.goal;
      for (const pl of s.players) {
        if (pl.status !== 'run' || !d.phys.has(pl.id)) continue;
        const p = d.phys.pos(pl.id);
        if (p.y > W.h + 14 || p.x < -14 || p.x > W.w + 14) { this.kill(room, pl, null, p); continue; }
        let by = null;
        for (const pc of d.pieces) {
          if (pc.kind === 'spikes' && circleHitsRect(p.x, p.y, CHAR.r * 0.8, { x: pc.x - pc.w / 2, y: pc.y - pc.h / 2 - 2.5, w: pc.w, h: pc.h + 2.5 })) by = pc;
          else if (pc.kind === 'saw') { const q = sawPos(pc, now); if (Math.hypot(q.x - p.x, q.y - p.y) < pc.r + CHAR.r * 0.7) by = pc; }
          if (by) break;
        }
        if (by) { this.kill(room, pl, by, p); continue; }
        if (circleHitsRect(p.x, p.y, CHAR.r * 0.6, goal)) {
          pl.status = 'done'; d.finished.push(pl.id); pl.rank = d.finished.length;
          d.phys.remove(pl.id); fx(s, 'coin', now, { x: p.x, y: p.y }); fx(s, 'win', now, { x: p.x, y: p.y, s: 0.4 });
        }
      }
    }
    s.bodies = d.phys.snapshot();
    if (s.players.every((p) => p.status !== 'run') || now >= s.endsAt) this.score(room);
  },

  kill(room, pl, by, p) {
    const s = room.state, d = room.data;
    pl.status = 'dead'; d.phys.remove(pl.id);
    if (by && by.owner !== pl.id) d.deaths.push({ victim: pl.id, owner: by.owner });
    fx(s, by?.kind === 'saw' ? 'smash' : 'splat', room.now(), { x: clamp(p.x, 0, room.world.w), y: clamp(p.y, 0, room.world.h), s: 1, c: pl.color });
  },

  score(room) {
    const s = room.state, d = room.data, now = room.now(), n = s.players.length;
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
    for (const p of s.players) { d.scores[p.id] = (d.scores[p.id] || 0) + gain[p.id]; p.score = d.scores[p.id]; p.gain = gain[p.id]; }
    s.result = { note, gain };
    s.bodies = []; d.phys = null;
    const top = [...s.players].sort((a, b) => b.score - a.score)[0];
    if (top.score >= SCORE.win) { s.phase = 'done'; s.winner = top.id; s.endsAt = now + TIMING.doneMs; fx(s, 'win', now); }
    else { s.phase = 'score'; s.endsAt = now + TIMING.scoreMs; fx(s, done.length ? 'coin' : 'lose', now); }
  },

  onLayout(room) { if (room.state) this.start(room); },
  onLeave(room, dev) {
    const s = room.state, d = room.data; if (!s) return;
    s.players = s.players.filter((p) => p.id !== dev.id); delete s.offers[dev.id]; d.phys?.remove(dev.id);
    if (room.players.length < 2) room.stopGame();
  },
};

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
