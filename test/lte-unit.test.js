import test from 'node:test';
import assert from 'node:assert/strict';
import { Room } from '../src/room.js';

const fakeWs = () => { const w = { readyState: 1, sent: [], send(d) { w.sent.push(typeof d === 'string' ? JSON.parse(d) : d); }, close() { w.readyState = 3; } }; return w; };
const last = (w, type) => [...w.sent].reverse().find((m) => m.type === type);
const phone = (room, name) => { const ws = fakeWs(); const dev = room.join(ws, { role: 'phone', name, screen: { w: 300, h: 600, pxPerMm: 5.6 } }); return { ws, dev }; };

test('room-wide render delay: the slowest screen sets it; rises at once, falls 10 ms per update', () => {
  const room = new Room('TEST', 'phones'); const a = phone(room, 'Good'), b = phone(room, 'Bad');
  room.handle(a.dev, 'ping', { t0: 1, need: 50 });
  room.handle(b.dev, 'ping', { t0: 1, need: 170 });
  let s = last(a.ws, 'sync'); assert.equal(s.rd, 170); assert.equal(s.who, 'Bad');
  assert.equal(last(b.ws, 'sync').rd, 170, 'everyone gets the same value');
  room.handle(b.dev, 'ping', { t0: 2, need: 60 });                      // the bad link recovers
  assert.equal(last(a.ws, 'sync').rd, 160, 'falls gradually (10 ms/update)');
  for (let i = 0; i < 15; i++) room.handle(b.dev, 'ping', { t0: 3, need: 60 });
  assert.equal(last(a.ws, 'sync').rd, 60);                              // slowest is now ~60 (a:50, b:60)
  // a phone that is not part of the surface (screen mode controller) must not influence it
  const sr = new Room('TST2', 'screen'); const scr = fakeWs(); const sdev = sr.join(scr, { role: 'screen', screen: { w: 1000, h: 560, pxPerMm: 3.78 } });
  const ctl = phone(sr, 'Controller');
  sr.handle(ctl.dev, 'ping', { t0: 1, need: 280 }); sr.handle(sdev, 'ping', { t0: 1, need: 45 });
  assert.equal(last(scr, 'sync').rd, 45);
});

test('late joiners get the current room delay immediately', () => {
  const room = new Room('TEST', 'phones'); const a = phone(room, 'A');
  room.handle(a.dev, 'ping', { t0: 1, need: 120 });
  const c = phone(room, 'C');
  assert.equal(last(c.ws, 'sync').rd, 120);
});

test('dropped phone keeps its seat; resume with the token re-attaches; wrong token / expiry do not', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const room = new Room('TEST', 'phones'); const a = phone(room, 'A'), b = phone(room, 'B');
  const token = last(a.ws, 'welcome').token, slot = a.dev.slot;
  room.handle(a.dev, 'input', { seq: 5 });
  room.disconnect(a.dev, a.ws);
  assert.equal(room.devices.has(a.dev.id), true, 'seat kept');
  assert.equal(last(b.ws, 'lobby').players.find((p) => p.id === a.dev.id).away, true, 'others see it as away');
  assert.equal(room.resume(fakeWs(), a.dev.id, 'bad-token'), null);
  const w2 = fakeWs(); const back = room.resume(w2, a.dev.id, token);
  assert.equal(back, a.dev); assert.equal(back.slot, slot); assert.equal(back.ws, w2); assert.equal(back.away, false);
  assert.equal(last(w2, 'welcome').resumed, true);
  assert.equal(last(b.ws, 'lobby').players.find((p) => p.id === a.dev.id).away, false);
  // a stale close event from the OLD socket must not take the new connection away
  room.disconnect(a.dev, a.ws);
  assert.equal(a.dev.away, false);
  // grace period expiry frees the seat
  room.disconnect(a.dev, w2);
  t.mock.timers.tick(45001);
  assert.equal(room.devices.has(a.dev.id), false, 'seat released after the grace period');
  assert.equal(room.resume(fakeWs(), a.dev.id, token), null);
});
