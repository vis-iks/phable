import test from 'node:test';
import assert from 'node:assert/strict';
import course, { tryPlace } from '../src/games/course.js';
import { computeLayout } from '../src/layout.js';
import { CHAR, TIMING, PIECES } from '../public/shared/course-model.js';

function table(n, { size = { w: 140, h: 65 }, cols = n, rows = 1 } = {}) {
  let t = 9_000_000;
  const players = Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i, color: '#c0ffee', n: i }));
  const slots = players.map((p) => p.id), sizes = Object.fromEntries(players.map((p) => [p.id, size]));
  const lay = computeLayout({ cols, rows, slots, sizes, gap: 10 });
  return { mode: 'phones', world: lay.world, views: lay.views, layout: { cols, rows }, slots, players, data: {}, state: null, stopped: false,
    stopGame() { this.stopped = true; }, now: () => t, advance(ms) { t += ms; },
    pointInViews(x, y) { return Object.values(lay.views).some((v) => x >= v.x && x <= v.x + v.w && y >= v.y && y <= v.y + v.h); } };
}
const run = (room, ms, step = 16) => { for (let i = 0; i < ms / step; i++) { room.advance(step); course.tick(room, step / 1000); } };
const until = (room, phase, max = 60000) => { for (let i = 0; i < max / 16 && room.state.phase !== phase; i++) { room.advance(16); course.tick(room, 0.016); } return room.state.phase === phase; };

test('course: rounds flow pick -> place -> run -> score, with auto-pick for sleepers', () => {
  const room = table(3); course.start(room);
  assert.equal(room.state.phase, 'pick');
  for (const p of room.players) assert.equal(room.state.offers[p.id].length, 3);
  assert.ok(until(room, 'place'));
  assert.ok(until(room, 'run'));
  assert.equal(room.state.pieces.length, 3, 'every sleeper still got a piece placed');
  assert.ok(until(room, 'score'));
  assert.ok(until(room, 'pick'));
  assert.equal(room.state.round, 2);
});

test('course: placement is validated (bounds, dead space, base, overlaps)', () => {
  const room = table(2); course.start(room);
  const W = room.world;
  assert.ok(tryPlace(room, 'b', W.w / 2, W.h * 0.4, 'p0'), 'mid-air is fine');
  assert.equal(tryPlace(room, 'b', -5, W.h * 0.4, 'p0'), null, 'off the table');
  assert.equal(tryPlace(room, 'b', 10, room.data.base.top - 6, 'p0'), null, 'on top of the start platform keep-out');
  room.data.pieces.push({ ...PIECES.b, k: 'b', x: 70, y: 30, id: 1, owner: 'p1' });
  assert.equal(tryPlace(room, 'b', 72, 30, 'p0'), null, 'overlap with an existing piece');
});

test('course: a bot with a plank bridge finishes; a bot that stands still does not', () => {
  const room = table(2); course.start(room);
  const [a, b] = room.players, base = room.data.base;
  until(room, 'place');
  // p0 places a plank bridging the pit, p1 something harmless up high
  room.state.offers[a.id][0] = 'l'; room.data.pick[a.id] = 'l';
  const pit0 = base.rects[0].w, top = base.top;
  room.data.pending[a.id] = { ...PIECES.l, k: 'l', x: base.rects[0].w + 28, y: top + 2.5 };       // plank from the start platform...
  room.data.pick[b.id] = 'b'; room.data.pending[b.id] = { ...PIECES.b, k: 'b', x: base.rects[1].x - 10, y: top + 3 };   // ...and a block short of the goal platform
  room.state.ready = ['p0', 'p1'];
  assert.ok(until(room, 'run'));
  // both run right and hop repeatedly
  const press = (id, k, up) => course.input(room, room.players.find((p) => p.id === id), up ? { k, up: 1 } : { k });
  press('p0', 'r');                       // p1 just stands there
  let n = 0;
  for (let ms = 0; ms < TIMING.runMs && room.state.phase === 'run'; ms += 16) { room.advance(16); course.tick(room, 0.016); const pp = room.data.phys?.pos('p0'); if (pp && ++n % 6 === 0 && pp.x > 146) press('p0', 'j'); }   // hop at the end of the plank
  void pit0;
  const st = Object.fromEntries(room.state.players.map((p) => [p.id, p.status]));
  assert.equal(st.p0, 'done', 'bridge walker finished');
  assert.equal(st.p1, 'dead', 'the one who stood still ran out of time');
  assert.equal(room.state.phase, 'score');
  assert.equal(room.state.players[0].score, 15, 'finish + first');
});

test('course: everyone finishing means nobody scores (too easy)', () => {
  const room = table(2); course.start(room);
  until(room, 'place');
  const W = room.world, top = room.data.base.top;
  for (const p of room.players) { room.data.pick[p.id] = 'l'; }
  room.data.pending.p0 = { ...PIECES.l, k: 'l', x: W.w / 2 - 20, y: top + 2.5 };
  room.data.pending.p1 = { ...PIECES.l, k: 'l', x: W.w / 2 + 20, y: top + 2.5 };
  room.state.ready = ['p0', 'p1'];
  until(room, 'run');
  for (const id of ['p0', 'p1']) course.input(room, room.players.find((p) => p.id === id), { k: 'r' });
  until(room, 'score', 40000);
  assert.deepEqual(room.state.players.map((p) => p.status), ['done', 'done']);
  assert.match(room.state.result.note, /TOO EASY/);
  assert.deepEqual(room.state.players.map((p) => p.score), [0, 0]);
});

test('course: spikes kill and credit the piece owner', () => {
  const room = table(2); course.start(room);
  until(room, 'place');
  const top = room.data.base.top;
  room.data.pick = { p0: 's', p1: 'b' };
  room.data.pending.p0 = { ...PIECES.s, k: 's', x: 40, y: top - 3 };           // spikes right in front of the start
  room.data.pending.p1 = { ...PIECES.b, k: 'b', x: 70, y: 20 };
  room.state.ready = ['p0', 'p1'];
  until(room, 'run');
  course.input(room, room.players[1], { k: 'r' });
  until(room, 'score', 40000);
  assert.equal(room.state.players[1].status, 'dead');
  assert.deepEqual(room.data.deaths, [{ victim: 'p1', owner: 'p0' }], 'the spike owner is credited');
  assert.match(room.state.result.note, /TOO HARD/, 'nobody finished so nobody scores');
});

test('course: leaving down to one player stops the game; works on 2x2 and free tables', () => {
  const room = table(2); course.start(room); course.onLeave(room, room.players.pop()); assert.ok(room.stopped);
  const q = table(4, { size: { w: 65, h: 140 }, cols: 2, rows: 2 }); course.start(q); run(q, 30000);
  assert.ok(q.state.round >= 1 && q.state.phase);
  void CHAR;
});
