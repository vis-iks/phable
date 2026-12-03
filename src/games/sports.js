// Sports Day: a run of short microgames (tug of war, reflex, whack) on the whole table. Every game ends in points; the champion
// after six rounds wins. Everything is a tap, so anyone can play, on any layout.
// Honest note: "first to tap" is decided by when the SERVER receives the tap, so a phone on a slow connection is at a disadvantage
// of its latency. Fine for a laugh with phones on one Wi-Fi; do not bet money on it.
import { defineGame, getArena } from '../engine/index.js';

export const SPORTS = {
  order: ['reflex', 'tug', 'whack', 'reflex', 'tug', 'whack'],
  introMs: 2600, resultMs: 4200, doneMs: 9000, tugMs: 12000, whackMs: 14000, reflexGraceMs: 2500,
  tapGapMs: 45, tugStep: 0.9, whackR: 11, targetMs: 2100, spawnMs: 650, bombChance: 0.2,
  points: [3, 2, 1],
};
const nameOf = (g, id) => g.players.find((p) => p.id === id)?.name || '?';

export default defineGame({
  id: 'sports',
  name: 'Sports Day',
  blurb: 'Tug of war, reflex and whack-a-blob. Six quick rounds, one champion.',
  needs: '2+ phones, any layout',
  minPlayers: 2,
  hz: 30,
  first: 'intro',

  setup(g) { Object.assign(g.state, { game: null, round: 0, rounds: SPORTS.order.length, note: '', result: null }); g.data.round = 0; g.data.last = {}; },

  phases: {
    intro: {
      ms: SPORTS.introMs, next: 'play',
      enter(g) {
        const s = g.state, d = g.data;
        s.game = SPORTS.order[d.round]; d.round++; s.round = d.round;
        g.roster(() => ({ gain: 0, mark: 0 }));
        s.result = null; d.last = {};
        for (const k of ['rope', 'teams', 'goAt', 'targets', 'react', 'early']) delete s[k];
      },
    },
    play: {
      next: 'result',
      enter(g) {
        const s = g.state, d = g.data, now = g.now();
        if (s.game === 'tug') {
          s.teams = Object.fromEntries(g.players.map((p, i) => [p.id, i % 2]));       // alternate: A B A B ... mixes who sits where
          s.rope = 0; s.endsAt = now + SPORTS.tugMs;
        } else if (s.game === 'reflex') {
          s.goAt = now + 2000 + g.rand() * 3200; s.react = {}; s.early = []; s.endsAt = s.goAt + SPORTS.reflexGraceMs;
        } else if (s.game === 'whack') {
          s.targets = []; d.seq = 0; d.nextSpawn = now + 400; s.endsAt = now + SPORTS.whackMs;
        }
      },
      tick(g) { playTick(g); },
      until(g) { return finished(g); },
      leave(g) { scoreRound(g); },
    },
    result: { ms: SPORTS.resultMs, next: (g) => (g.data.round >= SPORTS.order.length ? 'done' : 'intro') },
    done: { ms: SPORTS.doneMs, next: 'RESTART', enter: crown },
  },

  input(g, player, m) {
    const s = g.state, d = g.data, now = g.now();
    if (s.phase !== 'play' || (!m.tap && m.down === undefined)) return;
    if (now - (d.last[player.id] || 0) < SPORTS.tapGapMs) return;                          // nobody taps 100 times a second; stops key-mashing scripts
    d.last[player.id] = now;
    const W = g.world;
    if (s.game === 'tug') {
      const team = s.teams[player.id]; if (team === undefined) return;
      const size = Object.values(s.teams).filter((t) => t === team).length;
      s.rope += (team ? 1 : -1) * (SPORTS.tugStep / size) * 0.01 * (size > 1 ? 1.4 : 1);
      s.rope = Math.max(-1, Math.min(1, s.rope));
      s.players.find((p) => p.id === player.id).mark++;
    } else if (s.game === 'reflex') {
      if (s.early.includes(player.id) || s.react[player.id] !== undefined) return;
      if (now < s.goAt) { s.early.push(player.id); g.fx('lose'); return; }                 // false start: out for this round
      s.react[player.id] = Math.round(now - s.goAt); g.fx('coin');
    } else if (s.game === 'whack' && m.u !== undefined) {
      const x = m.u * W.w, y = m.v * W.h;
      let best = null, bd = SPORTS.whackR;
      for (const t of s.targets) { const dd = Math.hypot(t.x - x, t.y - y); if (dd < bd) { bd = dd; best = t; } }
      if (!best) return;
      s.targets = s.targets.filter((t) => t !== best);
      s.players.find((p) => p.id === player.id).mark += best.bomb ? -2 : 1;
      g.fx(best.bomb ? 'smash' : 'coin', { x: best.x, y: best.y, c: player.color });
    }
  },

  onLeave(g, dev) { if (g.state.teams) delete g.state.teams[dev.id]; },
});

/** Has the current microgame reached its end? (the phase also ends on its own timer) */
function finished(g) {
  const s = g.state, now = g.now();
  if (s.game === 'tug') return Math.abs(s.rope) >= 1;
  if (s.game === 'reflex') return now >= s.goAt && g.players.filter((p) => !s.early.includes(p.id)).every((p) => s.react[p.id] !== undefined);
  return false;
}

function playTick(g) {
  const s = g.state, d = g.data, now = g.now(), W = g.world;
  if (s.game !== 'whack') return;
  s.targets = s.targets.filter((t) => now < t.t0 + SPORTS.targetMs);
  if (now < d.nextSpawn || s.targets.length >= 6 || now >= s.endsAt - 800) return;
  const arena = getArena(g.room);
  for (let i = 0; i < 40; i++) {
    const x = g.rand.range(10, W.w - 10), y = g.rand.range(12, W.h - 12);
    if (arena.open(x, y) && s.targets.every((t) => Math.hypot(t.x - x, t.y - y) > SPORTS.whackR * 2)) { s.targets.push({ id: ++d.seq, x: Math.round(x), y: Math.round(y), t0: now, bomb: g.rand.chance(SPORTS.bombChance) }); break; }
  }
  d.nextSpawn = now + SPORTS.spawnMs * (0.6 + g.rand() * 0.8);
}

/** Turn a finished microgame into points. Runs when the 'play' phase is left. */
function scoreRound(g) {
  const s = g.state, P = SPORTS.points;
  const gain = Object.fromEntries(g.players.map((p) => [p.id, 0]));
  let note = '';
  if (s.game === 'tug') {
    const win = s.rope > 0.02 ? 1 : s.rope < -0.02 ? 0 : -1;
    for (const [id, t] of Object.entries(s.teams)) if (t === win) gain[id] += 3;
    note = win < 0 ? 'A dead heat!' : `Team ${win ? 'B' : 'A'} wins the tug!`;
  } else if (s.game === 'reflex') {
    const sorted = g.players.map((p) => p.id).filter((id) => s.react[id] !== undefined).sort((a, b) => s.react[a] - s.react[b]);
    sorted.forEach((id, i) => { if (P[i]) gain[id] += P[i]; });
    note = sorted.length ? `${nameOf(g, sorted[0])}: ${s.react[sorted[0]]} ms!` : 'Nobody reacted. Zzz.';
  } else if (s.game === 'whack') {
    const sorted = [...s.players].sort((a, b) => b.mark - a.mark);
    sorted.forEach((p, i) => { if (p.mark > 0 && P[i]) gain[p.id] += P[i]; });
    note = sorted[0]?.mark > 0 ? `${sorted[0].name} whacked the most!` : 'Nobody hit anything.';
  }
  for (const p of s.players) { p.gain = gain[p.id] || 0; g.score(p.id, p.gain); }
  s.targets = []; s.result = { note, gain };
  g.fx(Object.values(gain).some((x) => x) ? 'win' : 'lose', { s: 0.5 });
}

/** Final standings after the last round. */
function crown(g) {
  const s = g.state, sorted = [...s.players].sort((a, b) => b.score - a.score);
  const tied = sorted.filter((p) => p.score === sorted[0].score);
  s.game = 'done'; s.winner = tied.length === 1 ? tied[0].id : null; s.winners = tied.map((p) => p.id);
  s.result = { note: tied.length === 1 ? `${tied[0].name} is the champion!` : `Shared title: ${tied.map((p) => p.name).join(' & ')}!` };
  g.fx('win');
}
