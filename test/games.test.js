import test from 'node:test';
import assert from 'node:assert/strict';
import curling from '../src/games/curling.js';
import td from '../src/games/td.js';
import hockey from '../src/games/hockey.js';
import { Physics } from '../src/physics.js';
import { computeLayout } from '../src/layout.js';
import { makePath, pathAt, distToPath } from '../public/shared/path.js';

// A fake phones-mode room: n phones in a row (landscape 140x65 mm).
function rowRoom(n, { mode = 'phones', size = { w: 140, h: 65 } } = {}) {
  let t = 5_000_000;
  const players = Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i, color: '#' + (i + 1).toString().repeat(6), n: i }));
  const slots = players.map((p) => p.id), sizes = Object.fromEntries(players.map((p) => [p.id, size]));
  const lay = computeLayout({ cols: n, rows: 1, slots, sizes, gap: 10 });
  const room = {
    mode, world: lay.world, views: lay.views, layout: { cols: n, rows: 1 }, slots, players, data: {}, state: null,
    now: () => t, advance(ms) { t += ms; },
    pointInViews(x, y, m = 0) { return Object.values(lay.views).some((v) => x >= v.x + m && x <= v.x + v.w - m && y >= v.y + m && y <= v.y + v.h - m); },
  };
  return room;
}
const run = (game, room, ms, step = 16) => { for (let i = 0; i < ms / step; i++) { room.advance(step); game.tick(room, step / 1000); } };

test('physics: isSettled, follow() drives kinematic bodies and transfers momentum', () => {
  const p = new Physics();
  p.addCircle({ id: 'ball', x: 60, y: 50, r: 5, damping: 0.5 });
  p.addCircle({ id: 'paddle', x: 20, y: 50, r: 10, kinematic: true });
  assert.ok(p.isSettled());
  p.follow('paddle', 70, 50, 800);
  for (let i = 0; i < 40; i++) p.step(1 / 60);
  assert.ok(p.vel('ball').x > 100, 'paddle hit launched the ball');
  assert.ok(!p.isSettled());
  p.unfollow('paddle');
  for (let i = 0; i < 60 * 30; i++) p.step(1 / 60);
  assert.ok(p.isSettled(8), 'damping eventually settles it');
});

test('path helpers', () => {
  const pa = makePath([[0, 0], [100, 0], [100, 50]]);
  assert.equal(pa.total, 150);
  assert.deepEqual([pathAt(pa, 125).x, pathAt(pa, 125).y], [100, 25]);
  assert.equal(distToPath(pa, 50, 20), 20);
});

test('curling: throw -> slide -> settle -> next turn; full game scores and restarts', () => {
  const room = rowRoom(4);
  curling.start(room);
  const s = room.state, W = room.world;
  assert.equal(s.phase, 'aim'); assert.equal(s.turn, 'p0');
  // wrong player is ignored
  curling.input(room, room.players[1], { ph: 'down', u: 0.5, v: 0.5 });
  assert.equal(s.aim, null);
  const thrower = (i, pull) => {      // pull back from centre toward -x, slightly above axis
    const p = room.players[i], u0 = 0.5, v0 = 0.5;
    curling.input(room, p, { ph: 'down', u: u0, v: v0 });
    curling.input(room, p, { ph: 'move', u: u0 - pull / W.w, v: v0 });
    curling.input(room, p, { ph: 'up', u: u0 - pull / W.w, v: v0 });
  };
  thrower(0, 50);
  assert.equal(s.phase, 'sliding'); assert.equal(s.stones.length, 1);
  run(curling, room, 20000);
  assert.equal(s.phase, 'aim'); assert.equal(s.turn, 'p1', 'turn advanced after the stone stopped');
  const stone = s.bodies.find((b) => b[0] === s.stones[0]?.id);
  assert.ok(stone && stone[1] > room.data.geo.hog, 'stone came to rest beyond the hog line');
  // weak throw stops short of the hog line and is removed
  thrower(1, 8);
  run(curling, room, 20000);
  assert.equal(s.stones.length, 1, 'short stone was removed');
  // finish the end + game with decent throws
  for (let k = 0; k < 40 && s.phase !== 'done'; k++) {
    if (s.phase === 'aim') thrower(room.players.findIndex((p) => p.id === s.turn), 50);
    run(curling, room, 12000);
  }
  assert.equal(s.phase, 'done'); assert.ok(typeof s.banner === 'string');
  run(curling, room, 9000);
  assert.equal(room.state.phase, 'aim', 'auto-restart'); assert.equal(room.state.end, 1);
});

test('curling: curl bends the path sideways, and the icon flips direction', () => {
  const ends = [];
  for (const flips of [0, 1]) {
    const room = rowRoom(2); curling.start(room); const s = room.state, W = room.world;
    const ic = s.geo.icon;
    if (flips) curling.input(room, room.players[0], { ph: 'down', u: ic.x / W.w, v: ic.y / W.h });   // tap the curl icon
    assert.equal(s.spin, flips ? -1 : 1); 
    curling.input(room, room.players[0], { ph: 'down', u: 0.5, v: 0.5 });
    curling.input(room, room.players[0], { ph: 'up', u: 0.5 - 40 / W.w, v: 0.5 });
    run(curling, room, 12000);
    ends.push(room.data.phys.pos(s.stones[0]?.id || 's1'));
  }
  assert.ok(Math.abs(ends[0].y - ends[1].y) > 8, `curl differs: ${ends[0].y} vs ${ends[1].y}`);
  assert.ok(ends[0].y !== 32.5);
});

test('tower defense: path visits phones; build/upgrade rules; a wave is fought; game is winnable & restarts', () => {
  const room = rowRoom(4, { size: { w: 65, h: 140 } });
  td.start(room); const s = room.state;
  assert.equal(s.path.length, 5, 'start point + 4 phone centres');
  assert.ok(s.path[0][0] < 0, 'enemies enter from off-table');
  const W = room.world, at = (x, y, p = room.players[0]) => td.input(room, p, { u: x / W.w, v: y / W.h });
  const pt = s.path[2];
  at(pt[0], pt[1]);                                                   // on the path: rejected
  assert.equal(s.towers.length, 0);
  const seamX = room.views.p1.x + room.views.p1.w + 5;               // inside the bezel gap: rejected
  at(seamX, 70); assert.equal(s.towers.length, 0);
  const spot = { x: room.views.p1.x + 12, y: room.views.p1.y + 20 };
  at(spot.x, spot.y);
  assert.equal(s.towers.length, 1); assert.equal(s.gold, 100);
  at(spot.x, spot.y); assert.equal(s.towers[0].lv, 2); assert.equal(s.gold, 60);
  at(spot.x + 5, spot.y); assert.equal(s.towers.length, 1, 'too close to another tower');
  // wave 1 unopposed enough: with several towers it clears and nobody leaks
  for (let k = 0; k < 6; k++) { s.gold = 500; const v = room.views['p' + (k % 4)]; at(v.x + 12 + (k > 3 ? 30 : 0), v.y + (k % 2 ? 30 : 100)); }
  assert.ok(s.towers.length >= 3);
  const lives0 = s.lives;
  run(td, room, 7500, 50);
  assert.equal(s.phase, 'wave');
  run(td, room, 40000, 50);
  assert.ok(s.kills > 0, 'towers killed enemies');
  assert.equal(s.lives, lives0, 'no leaks vs wave 1');
  // lose condition: no towers -> overrun
  const r2 = rowRoom(3, { size: { w: 65, h: 140 } }); td.start(r2);
  let lost = false;
  for (let i = 0; i < 4000 && !lost; i++) { run(td, r2, 100, 100); lost = r2.state.phase === 'lost'; }
  assert.ok(lost, 'overrun with no defences');
  run(td, r2, 8500, 100);
  assert.equal(r2.state.lives, 10, 'auto-restart resets lives');
});

test('hockey: teams by position, paddle confined to own phone, goal scoring, win and restart', () => {
  const room = rowRoom(2);                                            // 2 landscape phones: left vs right
  hockey.start(room); const s = room.state, W = room.world, d = room.data;
  assert.deepEqual([s.team.p0, s.team.p1], [0, 1]);
  assert.equal(s.phase, 'countdown');
  run(hockey, room, 3700);
  assert.equal(s.phase, 'play');
  // p0 tries to drag its paddle to the far right: clamped to its own phone
  hockey.input(room, room.players[0], { u: 0.95, v: 0.5 });
  run(hockey, room, 600);
  assert.ok(d.phys.pos('p0').x <= room.views.p0.x + room.views.p0.w, 'confined to own view');
  hockey.input(room, room.players[0], { up: 1 });
  // shot into the right goal -> left team scores
  d.phys.setPos('puck', W.w - 20, W.h / 2, 600, 0);
  run(hockey, room, 400);
  assert.equal(s.score[0], 1); assert.equal(s.phase, 'goal');
  run(hockey, room, 1800);
  assert.equal(s.phase, 'play');
  const pk = d.phys.pos('puck'); assert.ok(Math.abs(pk.x - W.w / 2) < 30, 'puck re-served at centre');
  // off-centre shot hits the wall instead of scoring
  d.phys.setPos('puck', W.w - 20, 3, 600, 0);
  run(hockey, room, 300);
  assert.equal(s.score[0], 1, 'wall, not goal');
  // win
  for (let g = 0; g < 4; g++) { d.phys.setPos('puck', W.w - 20, W.h / 2, 600, 0); run(hockey, room, 400); if (s.phase === 'goal') run(hockey, room, 1800); }
  assert.equal(s.phase, 'done'); assert.equal(s.winner, 0);
  run(hockey, room, 7200);
  assert.equal(room.state.phase, 'countdown'); assert.deepEqual(room.state.score, [0, 0]);
});

test('hockey: a paddle hit launches the puck across the table', () => {
  const room = rowRoom(2); hockey.start(room); run(hockey, room, 3700);
  const d = room.data; d.phys.setPos('puck', 100, 32, 0, 0);
  d.phys.setPos('p0', 60, 32, 0, 0);
  hockey.input(room, room.players[0], { u: 100 / room.world.w, v: 0.5 });
  let peak = 0;
  for (let i = 0; i < 25; i++) { run(hockey, room, 16); peak = Math.max(peak, d.phys.vel('puck').x); }
  assert.ok(peak > 500, `puck was struck hard (peak vx ${peak})`);
});
