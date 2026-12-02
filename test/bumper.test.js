import test from 'node:test';
import assert from 'node:assert/strict';
import bumper from '../src/games/bumper.js';

function fakeRoom(n) {
  let t = 1_000_000;
  const players = Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i, color: '#ff0000', n: i }));
  return { world: { w: 120, h: 230 }, players, data: {}, state: null, now: () => t, advance(ms) { t += ms; }, t: () => t };
}
function run(room, ms) { for (let i = 0; i < ms / 33; i++) { room.advance(33); bumper.tick(room, 0.033); } }

test('round lifecycle: countdown -> racing -> ring-out -> lives -> winner -> auto restart', () => {
  const room = fakeRoom(2);
  bumper.start(room);
  assert.equal(room.state.phase, 'countdown');
  run(room, 3700);
  assert.equal(room.state.phase, 'racing');
  // p0 flicked off the arena three times (teleport past the edge)
  for (let life = 0; life < 3; life++) {
    room.data.phys.setPos('p0', -50, 100);
    run(room, 100);
    if (life < 2) run(room, 1700);                       // respawn delay
  }
  const p0 = room.state.players.find((p) => p.id === 'p0');
  assert.equal(p0.lives, 0);
  assert.equal(room.state.phase, 'done');
  assert.equal(room.state.winner, 'p1');
  assert.equal(room.data.scores.p1, 1);
  run(room, 6200);                                        // auto-restart keeps scores
  assert.equal(room.state.phase, 'countdown');
  assert.equal(room.state.players.find((p) => p.id === 'p1').score, 1);
});

test('input steers a bumper toward the touch point and lunge respects cooldown', () => {
  const room = fakeRoom(2);
  bumper.start(room); run(room, 3700);
  const x0 = room.data.phys.pos('p0').x;
  bumper.input(room, room.players[0], { u: 0.95, v: 0.5, down: 1 });
  run(room, 600);
  assert.ok(room.data.phys.pos('p0').x !== x0);
  const v1 = room.data.phys.vel('p0');
  bumper.input(room, room.players[0], { u: 0.95, v: 0.5, down: 1 });   // within cooldown: no second kick
  assert.ok(Math.hypot(room.data.phys.vel('p0').x - v1.x, room.data.phys.vel('p0').y - v1.y) < 50);
});
