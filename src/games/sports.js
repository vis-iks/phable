// Sports Day: a run of short microgames (tug of war, reflex, whack) on the whole table. Every game ends in points; the champion
// after six rounds wins. Everything is a tap, so anyone can play, on any layout.
// Honest note: "first to tap" is decided by when the SERVER receives the tap, so a phone on a slow connection is at a disadvantage
// of its latency. Fine for a laugh with phones on one Wi-Fi; do not bet money on it.
import { getArena } from '../arena.js';
import { fx, fxPrune } from '../fx.js';

export const SPORTS = {
  order: ['reflex', 'tug', 'whack', 'reflex', 'tug', 'whack'],
  introMs: 2600, resultMs: 4200, doneMs: 9000, tugMs: 12000, whackMs: 14000, reflexGraceMs: 2500,
  tapGapMs: 45, tugStep: 0.9, whackR: 11, targetMs: 2100, spawnMs: 650, bombChance: 0.2,
  points: [3, 2, 1],
};
const rnd = (room) => room.data.rand();
const rng = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

export default {
  id: 'sports',
  name: 'Sports Day',
  blurb: 'Tug of war, reflex and whack-a-blob. Six quick rounds, one champion.',
  needs: '2+ phones, any layout',
  modes: ['screen', 'phones'],
  minPlayers: 2,
  hz: 30,

  start(room) {
    room.data = { scores: {}, rand: rng(room.now() | 0), round: 0, last: {}, taps: {} };
    for (const p of room.players) room.data.scores[p.id] = 0;
    room.state = { phase: 'intro', game: null, round: 0, rounds: SPORTS.order.length, endsAt: 0, players: [], fx: [], note: '', result: null };
    this.nextRound(room);
  },

  nextRound(room) {
    const d = room.data, s = room.state, now = room.now();
    if (d.round >= SPORTS.order.length) return this.finish(room);
    s.game = SPORTS.order[d.round]; d.round++; s.round = d.round;
    s.players = room.players.map((p) => ({ id: p.id, name: p.name, color: p.color, score: d.scores[p.id] || 0, gain: 0, mark: 0 }));
    s.result = null; s.phase = 'intro'; s.endsAt = now + SPORTS.introMs; d.last = {};
    for (const k of ['rope', 'teams', 'goAt', 'targets', 'react', 'early']) delete s[k];
  },

  begin(room) {
    const s = room.state, d = room.data, now = room.now();
    s.phase = 'play';
    if (s.game === 'tug') {
      s.teams = Object.fromEntries(room.players.map((p, i) => [p.id, i % 2]));       // alternate: A B A B ... mixes who sits where
      s.rope = 0; s.endsAt = now + SPORTS.tugMs; d.pull = [0, 0];
    } else if (s.game === 'reflex') {
      s.goAt = now + 2000 + rnd(room) * 3200; s.react = {}; s.early = []; s.endsAt = s.goAt + SPORTS.reflexGraceMs;
    } else if (s.game === 'whack') {
      s.targets = []; d.seq = 0; d.nextSpawn = now + 400; s.endsAt = now + SPORTS.whackMs; d.got = {};
    }
  },

  input(room, player, m) {
    const s = room.state, d = room.data, now = room.now();
    if (!s || s.phase !== 'play' || (!m.tap && m.down === undefined)) return;
    if (now - (d.last[player.id] || 0) < SPORTS.tapGapMs) return;                          // nobody taps 100 times a second; stops key-mashing scripts
    d.last[player.id] = now;
    const W = room.world;
    if (s.game === 'tug') {
      const team = s.teams[player.id]; if (team === undefined) return;
      const size = Object.values(s.teams).filter((t) => t === team).length;
      s.rope += (team ? 1 : -1) * (SPORTS.tugStep / size) * 0.01 * (size > 1 ? 1.4 : 1);
      s.rope = Math.max(-1, Math.min(1, s.rope));
      s.players.find((p) => p.id === player.id).mark++;
    } else if (s.game === 'reflex') {
      if (s.early.includes(player.id) || s.react[player.id] !== undefined) return;
      if (now < s.goAt) { s.early.push(player.id); fx(s, 'lose', now); return; }       // false start: out for this round
      s.react[player.id] = Math.round(now - s.goAt); fx(s, 'coin', now);
    } else if (s.game === 'whack' && m.u !== undefined) {
      const x = m.u * W.w, y = m.v * W.h;
      let best = null, bd = SPORTS.whackR;
      for (const t of s.targets) { const dd = Math.hypot(t.x - x, t.y - y); if (dd < bd) { bd = dd; best = t; } }
      if (!best) return;
      s.targets = s.targets.filter((t) => t !== best);
      const pl = s.players.find((p) => p.id === player.id);
      pl.mark += best.bomb ? -2 : 1; d.got[player.id] = pl.mark;
      fx(s, best.bomb ? 'smash' : 'coin', now, { x: best.x, y: best.y, c: player.color });
    }
  },

  tick(room) {
    const s = room.state, d = room.data, now = room.now();
    if (!s) return;
    fxPrune(s, now);
    if (s.phase === 'intro' && now >= s.endsAt) this.begin(room);
    else if (s.phase === 'play') this.play(room, now);
    else if (s.phase === 'result' && now >= s.endsAt) this.nextRound(room);
    else if (s.phase === 'done' && now >= s.endsAt) { room.data = { scores: {} }; this.start(room); }
    void d;
  },

  play(room, now) {
    const s = room.state, d = room.data, W = room.world;
    if (s.game === 'tug') {
      if (Math.abs(s.rope) >= 1 || now >= s.endsAt) this.score(room);
    } else if (s.game === 'reflex') {
      const alive = room.players.filter((p) => !s.early.includes(p.id));
      if (now >= s.endsAt || (now >= s.goAt && alive.every((p) => s.react[p.id] !== undefined))) this.score(room);
    } else if (s.game === 'whack') {
      s.targets = s.targets.filter((t) => now < t.t0 + SPORTS.targetMs);
      if (now >= d.nextSpawn && s.targets.length < 6 && now < s.endsAt - 800) {
        const arena = getArena(room);
        for (let i = 0; i < 40; i++) {
          const x = 10 + rnd(room) * (W.w - 20), y = 12 + rnd(room) * (W.h - 24);
          if (arena.open(x, y) && s.targets.every((t) => Math.hypot(t.x - x, t.y - y) > SPORTS.whackR * 2)) { s.targets.push({ id: ++d.seq, x: Math.round(x), y: Math.round(y), t0: now, bomb: rnd(room) < SPORTS.bombChance }); break; }
        }
        d.nextSpawn = now + SPORTS.spawnMs * (0.6 + rnd(room) * 0.8);
      }
      if (now >= s.endsAt) this.score(room);
    }
  },

  score(room) {
    const s = room.state, d = room.data, now = room.now(), P = SPORTS.points;
    const gain = Object.fromEntries(room.players.map((p) => [p.id, 0]));
    let note = '';
    const rankBy = (ids, key) => { const sorted = [...ids].sort((a, b) => key(b) - key(a)); sorted.forEach((id, i) => { if (key(id) > 0 && P[i]) gain[id] += P[i]; }); return sorted; };
    if (s.game === 'tug') {
      const winTeam = s.rope > 0.02 ? 1 : s.rope < -0.02 ? 0 : -1;
      for (const [id, t] of Object.entries(s.teams)) if (t === winTeam) gain[id] += 3;
      note = winTeam < 0 ? 'A dead heat!' : `Team ${winTeam ? 'B' : 'A'} wins the tug!`;
    } else if (s.game === 'reflex') {
      const ids = room.players.map((p) => p.id).filter((id) => s.react[id] !== undefined);
      const sorted = [...ids].sort((a, b) => s.react[a] - s.react[b]);
      sorted.forEach((id, i) => { if (P[i]) gain[id] += P[i]; });
      note = sorted.length ? `${nameOf(room, sorted[0])}: ${s.react[sorted[0]]} ms!` : 'Nobody reacted. Zzz.';
    } else if (s.game === 'whack') {
      const ids = s.players.map((p) => p.id), sorted = rankBy(ids, (id) => s.players.find((p) => p.id === id).mark);
      note = s.players.some((p) => p.mark > 0) ? `${nameOf(room, sorted[0])} whacked the most!` : 'Nobody hit anything.';
    }
    for (const p of s.players) { d.scores[p.id] = (d.scores[p.id] || 0) + (gain[p.id] || 0); p.gain = gain[p.id] || 0; p.score = d.scores[p.id]; }
    s.targets = []; s.result = { note, gain }; s.phase = 'result'; s.endsAt = now + SPORTS.resultMs;
    fx(s, Object.values(gain).some((g) => g) ? 'win' : 'lose', now, { s: 0.5 });
  },

  finish(room) {
    const s = room.state, d = room.data, now = room.now();
    const sorted = [...s.players].sort((a, b) => b.score - a.score);
    const tied = sorted.filter((p) => p.score === sorted[0].score);
    s.phase = 'done'; s.game = 'done'; s.endsAt = now + SPORTS.doneMs;
    s.winner = tied.length === 1 ? tied[0].id : null; s.winners = tied.map((p) => p.id);
    s.result = { note: tied.length === 1 ? `${tied[0].name} is the champion!` : `Shared title: ${tied.map((p) => p.name).join(' & ')}!` };
    fx(s, 'win', now); void d;
  },

  onLayout() {},
  onLeave(room, dev) {
    const s = room.state; if (!s) return;
    s.players = s.players.filter((p) => p.id !== dev.id); if (s.teams) delete s.teams[dev.id];
    if (room.players.length < 2) room.stopGame();
  },
};
const nameOf = (room, id) => room.players.find((p) => p.id === id)?.name || '?';
