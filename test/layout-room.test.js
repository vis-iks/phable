import test from 'node:test';
import assert from 'node:assert/strict';
import { Room } from '../src/room.js';

const quiet = { onError() {} };
function setup(n = 3, size = { w: 390, h: 800, pxPerMm: 6 }) {
  const room = new Room('T', 'phones', () => {}, quiet), devs = [];
  for (let i = 0; i < n; i++) devs.push(room.join({ readyState: 1, send() {} }, { role: 'phone', name: 'P' + i, screen: size }));
  return { room, devs };
}
const view = (room, d) => room.views[d.id];

test('rotate: a phone may turn itself, the owner may turn anyone, others may not; bad values cycle', () => {
  const { room, devs } = setup(3);
  const [owner, b, c] = devs;
  room.handle(b, 'rotate', { rot: 90 }); assert.equal(b.rot, 90);
  assert.equal(view(room, b).dw, b.size.w);
  assert.equal(view(room, b).w, b.size.h, 'turned 90°: footprint width = screen height');
  room.handle(b, 'rotate', { id: c.id, rot: 180 }); assert.equal(c.rot, 0, 'a non-owner cannot turn someone else');
  room.handle(owner, 'rotate', { id: c.id, rot: 180 }); assert.equal(c.rot, 180, 'the owner can');
  room.handle(c, 'rotate', {}); assert.equal(c.rot, 270, 'no value turns clockwise');
  room.handle(c, 'rotate', { rot: 45 }); assert.equal(c.rot, 0, 'garbage falls back to a quarter turn from 270');
  room.handle(c, 'rotate', { rot: 'x', id: 12 }); assert.ok([0, 90].includes(c.rot));
});

test('free layout: switching keeps positions, place validates, newcomers land beside, leavers vanish', () => {
  const { room, devs } = setup(3);
  const before = devs.map((d) => ({ ...view(room, d) }));
  room.handle(devs[0], 'layout', { free: true });
  assert.equal(room.layout.free, true);
  devs.forEach((d, i) => { assert.equal(view(room, d).x, before[i].x); assert.equal(view(room, d).y, before[i].y); });
  room.handle(devs[2], 'place', { x: 20, y: 300 });
  assert.equal(view(room, devs[2]).y - view(room, devs[0]).y, 300 - 0, 'dragged below the others');
  room.handle(devs[1], 'place', { id: devs[2].id, x: 0, y: 0 });                // a non-owner cannot move someone else's phone
  assert.equal(view(room, devs[2]).y > 100, true);
  for (const bad of [{ x: NaN, y: 1 }, { x: 'a', y: 1 }, { x: 1 }, { x: Infinity, y: 0 }]) room.handle(devs[0], 'place', bad);
  assert.ok(Object.values(room.views).every((v) => Number.isFinite(v.x) && Number.isFinite(v.y)));
  room.handle(devs[0], 'place', { x: 1e12, y: -1e12 });
  assert.ok(Math.abs(room.world.w) < 1e5 && Math.abs(room.world.h) < 1e5, 'clamped');
  const n = room.join({ readyState: 1, send() {} }, { role: 'phone', name: 'new', screen: { w: 390, h: 800, pxPerMm: 6 } });
  const all = Object.values(room.views);
  assert.equal(all.length, 4);
  const vn = view(room, n); assert.ok(all.filter((v) => v !== vn).every((v) => vn.x >= v.x + v.w || vn.y >= v.y + v.h || vn.x + vn.w <= v.x || vn.y + vn.h <= v.y), 'newcomer overlaps nobody');
  room.leave(devs[1]);
  assert.equal(Object.keys(room.views).length, 3); assert.equal(room.place[devs[1].id], undefined);
  room.handle(devs[0], 'layout', { cols: 3, rows: 1 });
  assert.equal(room.layout.free, false, 'back to a grid');
});

test('free layout orders slots as a chain of neighbours; games asking for a row do not override it', () => {
  const { room, devs } = setup(3);
  room.handle(devs[0], 'layout', { free: true });
  room.handle(devs[0], 'place', { x: 0, y: 0 }); room.handle(devs[1], 'place', { x: 400, y: 0 }); room.handle(devs[2], 'place', { x: 75, y: 0 });
  assert.deepEqual(room.slots, [devs[0].id, devs[2].id, devs[1].id], 'nearest neighbour chain, not join order');
  room.startGame('hockey');
  assert.equal(room.layout.free, true, 'hockey wanted a row but the table is free');
  room.stopGame();
});

test('align: only start/center/end; swap is ignored in free mode; align survives a layout change', () => {
  const { room, devs } = setup(2);
  room.handle(devs[0], 'rotate', {}); room.handle(devs[1], 'rotate', {});
  room.handle(devs[0], 'align', { align: 'end' }); assert.equal(room.layout.align, 'end');
  room.handle(devs[0], 'align', { align: 'diagonal' }); assert.equal(room.layout.align, 'end');
  room.handle(devs[0], 'layout', { cols: 2, rows: 1 }); assert.equal(room.layout.align, 'end');
  room.handle(devs[0], 'layout', { free: true });
  const slots = room.slots.slice(); room.handle(devs[0], 'swap', { to: 1 }); assert.deepEqual(room.slots, slots);
});

test('every game starts and ticks on a rotated, mixed, free table without throwing', () => {
  const { room, devs } = setup(3);
  room.handle(devs[1], 'rotate', { rot: 90 }); room.handle(devs[2], 'rotate', { rot: 180 });
  room.handle(devs[0], 'layout', { free: true });
  room.handle(devs[2], 'place', { x: 150, y: 120 });
  const errors = []; room.onError = (e) => errors.push(e);
  for (const id of ['race', 'toss', 'bumper', 'curling', 'td', 'hockey']) {
    room.startGame(id); assert.equal(room.game?.id, id, id);
    for (let i = 0; i < 30; i++) room.tick();
    room.stopGame();
  }
  assert.deepEqual(errors.map((e) => e.message), []);
});
