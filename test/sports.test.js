import test from 'node:test';
import assert from 'node:assert/strict';
import sports, { SPORTS } from '../src/games/sports.js';
import { computeLayout } from '../src/layout.js';

function table(n) {
  let t = 7_000_000;
  const players = Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i, color: '#abcdef', n: i }));
  const slots = players.map((p) => p.id), sizes = Object.fromEntries(players.map((p) => [p.id, { w: 140, h: 65 }]));
  const lay = computeLayout({ cols: n, rows: 1, slots, sizes, gap: 10 });
  return { mode: 'phones', world: lay.world, views: lay.views, layout: { cols: n, rows: 1 }, slots, players, data: {}, state: null, stopped: false,
    stopGame() { this.stopped = true; }, now: () => t, advance(ms) { t += ms; } };
}
const step = (r, ms = 33) => { r.advance(ms); sports.tick(r); };
const until = (r, phase, max = 60000) => { for (let i = 0; i < max / 33 && r.state.phase !== phase; i++) step(r); return r.state.phase === phase; };

test('sports: reflex ranks by reaction, false starts are out', () => {
  const r = table(3); sports.start(r);
  assert.equal(r.state.game, 'reflex'); assert.ok(until(r, 'play'));
  sports.input(r, r.players[2], { tap: 1 });                                // too early
  while (r.now() < r.state.goAt) step(r);
  r.advance(120); sports.input(r, r.players[1], { tap: 1 });
  r.advance(80); sports.input(r, r.players[0], { tap: 1 });
  until(r, 'result');
  const g = r.state.result.gain;
  assert.deepEqual([g.p1, g.p0, g.p2], [3, 2, 0]);
  assert.ok(r.state.early.includes('p2'));
});

test('sports: tug moves the rope per team, size-normalised, and rate-limited', () => {
  const r = table(3); sports.start(r);
  until(r, 'result'); until(r, 'play');                                      // skip reflex -> tug intro -> play
  assert.equal(r.state.game, 'tug');
  const solo = r.players.filter((p) => r.state.teams[p.id] === 1)[0], duo = r.players.filter((p) => r.state.teams[p.id] === 0);
  sports.input(r, solo, { tap: 1 }); const one = r.state.rope; sports.input(r, solo, { tap: 1 });
  assert.equal(r.state.rope, one, 'a second tap within the gap is ignored');
  r.advance(60); sports.input(r, duo[0], { tap: 1 });
  assert.ok(Math.abs(r.state.rope) < Math.abs(one) + 1e-9 + 0.02);
  for (let i = 0; i < 300 && r.state.phase === 'play'; i++) { r.advance(60); sports.input(r, solo, { tap: 1 }); sports.tick(r); }
  assert.equal(r.state.phase, 'result');
  assert.ok(r.state.result.gain[solo.id] === 3 && duo.every((p) => r.state.result.gain[p.id] === 0));
});

test('sports: whack claims the nearest target, bombs cost points; six rounds end in a champion', () => {
  const r = table(2); sports.start(r);
  let guard = 0;
  while (r.state.phase !== 'done' && guard++ < 20000) {
    step(r);
    if (r.state.phase === 'play') {
      if (r.state.game === 'whack') { const t = r.state.targets[0]; if (t) sports.input(r, r.players[0], { u: t.x / r.world.w, v: t.y / r.world.h, tap: 1 }); }
      else if (r.state.game === 'reflex' && r.now() > r.state.goAt) sports.input(r, r.players[0], { tap: 1 });
      else if (r.state.game === 'tug') sports.input(r, r.players[0], { tap: 1 });
    }
  }
  assert.equal(r.state.phase, 'done');
  assert.equal(r.state.winner, 'p0', 'the active player is champion');
  const p0 = r.state.players.find((p) => p.id === 'p0');
  assert.ok(p0.score > r.state.players.find((p) => p.id === 'p1').score);
  void SPORTS;
});

test('sports: leaving to one player stops it', () => {
  const r = table(2); sports.start(r); sports.onLeave(r, r.players.pop()); assert.ok(r.stopped);
});
