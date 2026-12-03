import test from 'node:test';
import assert from 'node:assert/strict';
import { defineGame, rng } from '../src/engine/index.js';

function fakeRoom(n = 2) {
  let t = 1_000_000;
  const players = Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i, color: '#fff' }));
  return { players, world: { w: 100, h: 50 }, data: {}, state: null, stopped: 0, stopGame() { this.stopped++; }, now: () => t, advance(ms) { t += ms; } };
}
const tick = (r, game, ms, step = 20) => { for (let i = 0; i < ms / step; i++) { r.advance(step); game.tick(r, step / 1000); } };

const make = (extra = {}) => defineGame({
  id: 't', name: 'T', minPlayers: 2, first: 'a',
  phases: {
    a: { ms: 1000, next: 'b', enter: (g) => { g.state.log = [...(g.state.log || []), 'a']; } },
    b: { until: (g) => g.state.go, next: (g) => (g.state.loops > 0 ? 'a' : 'c'), enter: (g) => { g.state.go = false; }, leave: (g) => { g.state.left = (g.state.left || 0) + 1; } },
    c: { ms: 500, next: 'RESTART' },
  },
  input: (g, p, m) => { if (m.go) g.state.go = true; if (m.pts) g.score(p.id, m.pts); },
  ...extra,
});

test('engine: phases advance on timers and on until(); enter/leave hooks run', () => {
  const game = make(), r = fakeRoom(); game.start(r);
  assert.equal(r.state.phase, 'a'); assert.equal(r.state.endsAt, r.now() + 1000);
  tick(r, game, 900); assert.equal(r.state.phase, 'a');
  tick(r, game, 200); assert.equal(r.state.phase, 'b'); assert.equal(r.state.endsAt, 0, 'phases without ms have no timer');
  tick(r, game, 5000); assert.equal(r.state.phase, 'b', 'waits for until()');
  game.input(r, r.players[0], { go: true }); tick(r, game, 40);
  assert.equal(r.state.phase, 'c'); assert.equal(r.state.left, 1);
});

test('engine: next() may branch; RESTART rebuilds state and clears scores', () => {
  const game = make(), r = fakeRoom(); game.start(r);
  game.input(r, r.players[1], { pts: 7 }); assert.equal(r.state.players[1].score, 7); assert.equal(r.data.scores.p1, 7);
  r.state.loops = 1; tick(r, game, 1100); game.input(r, r.players[0], { go: true }); tick(r, game, 40);
  assert.equal(r.state.phase, 'a', 'branch back to a'); assert.deepEqual(r.state.log, ['a', 'a']);
  r.state.loops = 0; tick(r, game, 1100); game.input(r, r.players[0], { go: true }); tick(r, game, 40); assert.equal(r.state.phase, 'c');
  tick(r, game, 600);
  assert.equal(r.state.phase, 'a'); assert.deepEqual(r.state.log, ['a']); assert.equal(r.state.players[1].score, 0);
});

test('engine: leaving below minPlayers stops the game, otherwise the roster shrinks', () => {
  const game = make(), r = fakeRoom(3); game.start(r);
  r.players.pop(); game.onLeave(r, { id: 'p2' });
  assert.equal(r.stopped, 0); assert.equal(r.state.players.length, 2);
  r.players.pop(); game.onLeave(r, { id: 'p1' }); assert.equal(r.stopped, 1);
});

test('engine: onLayout policy (ignore by default, restart keeps points)', () => {
  const ignore = make(), r = fakeRoom(); ignore.start(r); const s0 = r.state; ignore.onLayout(r); assert.equal(r.state, s0);
  const keep = make({ onLayout: 'restart' }), q = fakeRoom(); keep.start(q); keep.input(q, q.players[0], { pts: 4 });
  const before = q.state; keep.onLayout(q); assert.notEqual(q.state, before); assert.equal(q.state.players[0].score, 4);
});

test('engine: definition mistakes fail loudly, a phase loop is caught', () => {
  assert.throws(() => defineGame({ id: 'x', first: 'a', phases: { a: { next: 'nope' } } }), /unknown "nope"/);
  assert.throws(() => defineGame({ id: 'x', first: 'zzz', phases: { a: {} } }), /unknown first/);
  assert.throws(() => defineGame({ phases: {} }), /required/);
  const loop = defineGame({ id: 'l', first: 'a', phases: { a: { enter: (g) => g.goto('b') }, b: { enter: (g) => g.goto('a') } } });
  assert.throws(() => loop.start(fakeRoom()), /phase loop/);
});

test('engine: fx channel and rng are deterministic helpers', () => {
  const game = defineGame({ id: 'f', first: 'a', phases: { a: { enter: (g) => g.fx('boom', { x: 1, y: 2 }) } } }), r = fakeRoom(); game.start(r);
  assert.equal(r.state.fx[0].k, 'boom'); tick(r, game, 2000); assert.equal(r.state.fx.length, 0, 'pruned after 1.5 s');
  const a = rng(5), b = rng(5); assert.deepEqual([a(), a.int(10), a.pick([1, 2, 3])], [b(), b.int(10), b.pick([1, 2, 3])]);
  const x = rng(9); for (let i = 0; i < 200; i++) { const v = x.range(3, 4); assert.ok(v >= 3 && v < 4); }
});
