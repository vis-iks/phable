import test from 'node:test';
import assert from 'node:assert/strict';
import td from '../src/games/td.js';
import { table } from '../tools/td-sim.mjs';
import { TOWERS, towerStats, upgradeCost, enemyDist, waveSpec, WAVES, SELL_REFUND } from '../public/shared/td-model.js';

const run = (room, ms, step = 50) => { for (let i = 0; i < ms / step; i++) { room.advance(step); td.tick(room, step / 1000); } };
const build = (room, x, y, k = 'g', who = room.players[0]) => { td.input(room, who, { k }); td.input(room, who, { u: x / room.world.w, v: y / room.world.h }); };
const dist = (room) => { const g = room.state.grid; return room.data.router.dist[g.sy * g.cols + g.sx]; };

test('td: grid build rules, kinds cost differently, upgrades, sell', () => {
  const room = table(4); td.start(room); const s = room.state, v1 = room.views.p1;
  assert.ok(s.grid.cols > 20 && s.grid.cell === 6);
  build(room, 8, 70); assert.equal(s.towers.length, 0, 'entrance strip stays free');
  build(room, v1.x + v1.w + 5, 70); assert.equal(s.towers.length, 0, 'not in a bezel gap');
  const spot = { x: v1.x + 12, y: v1.y + 20 };
  build(room, spot.x, spot.y, 'b');
  const t = s.towers[0];
  assert.equal(t.k, 'b'); assert.equal(s.gold, 150 - TOWERS.b.cost);
  assert.equal(t.x % 6, 0, 'snapped to the grid'); assert.equal(t.y % 6, 0);
  build(room, spot.x, spot.y, 'b'); assert.equal(t.lv, 2); assert.equal(s.gold, 150 - TOWERS.b.cost - upgradeCost('b', 1));
  build(room, spot.x + 5, spot.y + 4, 'g'); assert.equal(s.towers.length, 1, 'towers cannot overlap');
  s.gold = 0; build(room, v1.x + 40, v1.y + 100, 'g'); assert.equal(s.towers.length, 1, 'cannot afford');
  assert.equal(s.pings.at(-1).ok, false);
  td.input(room, room.players[0], { k: 'zz' }); s.gold = 500; build(room, v1.x + 40, v1.y + 100, 'zz'); assert.equal(s.towers.at(-1).k, 'g', 'unknown kind keeps the previous pick (the last build used a gun)');
  const gold = s.gold, n = s.towers.length, last = s.towers.at(-1);
  td.input(room, room.players[0], { k: 'x' }); td.input(room, room.players[0], { u: last.x / room.world.w, v: last.y / room.world.h });
  assert.equal(s.towers.length, n - 1, 'sold'); assert.equal(s.gold, gold + Math.floor(last.spent * SELL_REFUND));
  td.input(room, room.players[0], { u: 0.5, v: 0.5 }); assert.equal(s.towers.length, n - 1, 'sell mode never builds');
});

test('td: towers shape the route; placing one under an enemy is refused; enemies re-anchor without a jump', () => {
  const room = table(4); td.start(room); const s = room.state, d = room.data;
  const before = dist(room);
  const v = room.views.p0; build(room, v.x + 30, s.grid.sy * 6, 'g');           // right on the straight route
  assert.equal(s.towers.length, 1);
  assert.ok(dist(room) > before, 'the walk got longer');
  s.phase = 'wave'; s.wave = 1; d.queue.push({ at: room.now() + 1e9, kind: 'grunt' });
  s.enemies.push({ id: 99, kind: 'grunt', tb: room.now(), base: 0, spd: 20, bs: 20, hp: 1e6, max: 1e6, x0: -5, y0: s.grid.sy * 6 + 3 });
  run(room, 6000);
  const e = s.enemies[0], p0 = d.router.pos(e, room.now()), v1 = room.views.p1;
  build(room, p0.x, p0.y, 'g'); assert.equal(s.towers.length, 1, 'cannot build on an enemy');
  build(room, v1.x + 20, p0.y + 22, 'g');                                      // elsewhere: every enemy is re-anchored
  assert.equal(s.towers.length, 2);
  const p1 = d.router.pos(e, room.now());
  assert.ok(Math.hypot(p1.x - p0.x, p1.y - p0.y) < 0.2, 'no position jump when the route changes');
  assert.equal(e.base, 0); assert.equal(e.tb, room.now());
});

test('td: slow re-anchors the closed-form position without a jump; slow wears off', () => {
  const room = table(4); td.start(room); const s = room.state, d = room.data;
  s.phase = 'wave'; s.wave = 1;
  const e = { id: 99, kind: 'grunt', tb: room.now(), base: 0, spd: 20, bs: 20, hp: 1000, max: 1000, x0: -5, y0: s.grid.sy * 6 + 3 };
  s.enemies.push(e); d.queue.push({ at: room.now() + 1e9, kind: 'grunt' });
  run(room, 2000);
  const before = d.router.pos(e, room.now()), st = towerStats('f', 1);
  d.pending.push({ at: room.now(), id: 99, k: 'f', lv: 1, x: 0, y: 0 });
  run(room, 50);
  assert.ok(e.slowUntil, 'slowed'); assert.equal(e.spd, 20 * st.slow);
  const after = d.router.pos(e, room.now());
  assert.ok(Math.abs(after.x - (before.x + 0.05 * 20)) < 1.5, 'no position jump when the speed changes');
  run(room, st.slowMs + 200);
  assert.equal(e.spd, 20, 'speed restored'); assert.equal(e.slowUntil, undefined);
  assert.ok(enemyDist(e, room.now()) > 0);
});

test('td: blast splashes neighbours for less; gun does not', () => {
  const room = table(4); td.start(room); const s = room.state, d = room.data;
  s.phase = 'wave'; s.wave = 1; d.queue.push({ at: room.now() + 1e9, kind: 'grunt' });
  const mk = (id, base) => ({ id, kind: 'grunt', tb: room.now(), base, spd: 0, bs: 0, hp: 100, max: 100, x0: -5, y0: s.grid.sy * 6 + 3 });
  s.enemies.push(mk(1, 100), mk(2, 104), mk(3, 200));
  const at = (id) => d.router.pos(s.enemies.find((e) => e.id === id), room.now());
  const p = at(1);
  d.pending.push({ at: room.now(), id: 1, k: 'b', lv: 1, x: p.x, y: p.y });
  run(room, 50);
  const hp = Object.fromEntries(s.enemies.map((e) => [e.id, e.hp]));
  assert.ok(hp[1] < 100 && hp[2] < 100, 'target and neighbour hurt');
  assert.ok(hp[1] < hp[2], 'neighbour takes less');
  assert.equal(hp[3], 100, 'far enemy untouched');
  d.pending.push({ at: room.now(), id: 1, k: 'g', lv: 3, x: p.x, y: p.y });
  const before = hp[2]; run(room, 50);
  assert.equal(s.enemies.find((e) => e.id === 2).hp, before, 'gun has no splash');
});

test('td: a phone leaving mid-wave is deferred to the break; its towers are refunded; others keep theirs', () => {
  const room = table(4); td.start(room); const s = room.state;
  const vA = room.views.p0, vB = room.views.p3;
  build(room, vA.x + 24, vA.y + 20); build(room, vB.x + 24, vB.y + 20);
  assert.equal(s.towers.length, 2); const gold = s.gold, cols = s.grid.cols;
  s.phase = 'wave'; s.wave = 1; room.data.queue.push({ at: room.now() + 1e9, kind: 'grunt' });
  room.setPhones(['p0', 'p1', 'p2']); td.onLeave(room, { id: 'p3' });
  assert.equal(s.grid.cols, cols, 'grid untouched during a wave');
  assert.equal(s.towers.length, 2);
  s.phase = 'wave'; room.data.queue.length = 0; s.enemies = [];
  run(room, 100);                                                       // wave cleared -> break -> re-layout
  assert.equal(s.phase, 'prep');
  assert.ok(s.grid.cols < cols, 'smaller table, smaller grid');
  assert.equal(s.towers.length, 1, 'tower on the departed phone is gone');
  assert.equal(s.towers[0].view, 'p0');
  assert.ok(s.gold >= gold + TOWERS.g.cost, 'refunded');
});

test('td: a phone joining during the break keeps towers on their phones even though the world shifts', () => {
  const room = table(3); td.start(room); const s = room.state;
  const v = room.views.p1; build(room, v.x + 24, v.y + 20);
  const t = s.towers[0];
  room.setPhones(['p0', 'newbie', 'p1', 'p2']);                          // inserted before p1: p1 moves right
  td.onLayout(room);
  assert.equal(s.towers.length, 1);
  assert.ok(Math.abs(t.x - (room.views.p1.x + t.ox)) <= 6, 'tower moved with its phone (to the nearest grid line)');
  assert.equal(t.x % 6, 0);
});

test('td: best score survives a restart', () => {
  const room = table(4); td.start(room);
  for (let i = 0; i < 20000 && room.state.phase !== 'lost'; i++) run(room, 100, 100);   // nobody builds: overrun
  assert.equal(room.state.phase, 'lost');
  assert.equal(room.state.newBest, true);
  const b = room.tdBest; assert.ok(b.cleared >= 0);
  run(room, 9500); assert.equal(room.state.phase, 'prep'); assert.deepEqual(room.state.best, b);
});

test('td: wave table is complete', () => { for (let w = 1; w <= WAVES; w++) assert.ok(waveSpec(w).length > 0); });
