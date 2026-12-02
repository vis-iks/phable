import test from 'node:test';
import assert from 'node:assert/strict';
import { shakeOffset, squash, withSquash, wobble, googlyEyes, inkCircle, inkRect, burst, drawParticles, newEvents, paper } from '../public/lib/juice.js';
import { fx, fxPrune } from '../src/fx.js';

/** A recording 2D context: enough to check that drawing code runs and what it does. */
function fakeCtx() {
  const calls = []; const stack = [];
  const ctx = new Proxy({}, { get: (_, k) => (k === 'calls' ? calls : (...a) => { calls.push([k, ...a]); }), set: () => true });
  void stack; return ctx;
}

test('shake: deterministic for a given time, identical on every phone, decays to nothing', () => {
  const state = { hits: [{ t: 1000, x: 0, y: 0, s: 1 }], fx: [] };
  const a = shakeOffset(state, 1050), b = shakeOffset(state, 1050);
  assert.deepEqual(a, b, 'same server time, same offset');
  assert.ok(Math.hypot(a.x, a.y) > 0.3 && Math.hypot(a.x, a.y) <= 2.4 + 1e-9);
  assert.equal(shakeOffset(state, 1400), null, 'a 260 ms shake is over after 400 ms');
  assert.equal(shakeOffset({ hits: [{ t: 1000, s: 0.2 }] }, 1050), null, 'weak hits do not shake');
  const goal = shakeOffset({ fx: [{ k: 'goal', t: 1000, s: 1 }] }, 1100); assert.ok(goal);
  assert.equal(shakeOffset({ fx: [{ k: 'coin', t: 1000, s: 1 }] }, 1100), null, 'only violent effects shake');
  assert.ok(Math.hypot(...Object.values(shakeOffset({ hits: Array(20).fill({ t: 1000, s: 1 }) }, 1010))) <= 2.4 * Math.SQRT2 + 1e-9, 'capped');
});

test('squash: volume preserving, along the direction of travel, capped', () => {
  const q = squash(300, 0); assert.ok(q.sx > 1 && q.sy < 1 && Math.abs(q.sx * q.sy - 1) < 1e-9); assert.equal(q.angle, 0);
  assert.ok(Math.abs(squash(0, 200).angle - Math.PI / 2) < 1e-9);
  assert.equal(squash(0, 0).sx, 1); assert.ok(squash(1e6, 0).sx <= 1.4 + 1e-9, 'cap');
  const ctx = fakeCtx(); let drew = false; withSquash(ctx, 5, 6, 100, 0, () => { drew = true; });
  assert.ok(drew); assert.deepEqual(ctx.calls.map((c) => c[0]).filter((n) => ['save', 'restore'].includes(n)), ['save', 'restore']);
});

test('wobble stays in range and is smooth', () => {
  let prev = wobble(3, 0), worst = 0;
  for (let t = 0.01; t < 20; t += 0.01) { const w = wobble(3, t); assert.ok(w >= -1 && w <= 1); worst = Math.max(worst, Math.abs(w - prev)); prev = w; }
  assert.ok(worst < 0.2, `no jumps (${worst})`);
});

test('ink and eyes draw without throwing, and the outline boils over time but not within a frame', () => {
  const a = fakeCtx(), b = fakeCtx(), c = fakeCtx();
  inkCircle(a, 10, 10, 5, 0, { fill: '#fff', seed: 2 }); inkCircle(b, 10, 10, 5, 40, { fill: '#fff', seed: 2 }); inkCircle(c, 10, 10, 5, 400, { fill: '#fff', seed: 2 });
  assert.deepEqual(a.calls, b.calls, 'same 125 ms frame: same outline');
  assert.notDeepEqual(a.calls, c.calls, 'later frame: different wobble');
  inkRect(fakeCtx(), 0, 0, 10, 4, 0, { fill: '#000' }); googlyEyes(fakeCtx(), 0, 0, 6, { vx: 50, vy: 0, t: 100 }); googlyEyes(fakeCtx(), 0, 0, 6);
  paper(fakeCtx(), 100, 100);                                         // no DOM here: must be a no-op, not a crash
});

test('particles expire and are capped', () => {
  const list = []; burst(list, 0, 0, '#f00', 500, { now: 0 });
  assert.ok(list.length <= 200);
  const ctx = fakeCtx(); drawParticles(ctx, list, 100); assert.ok(list.length > 0);
  drawParticles(ctx, list, 5000); assert.equal(list.length, 0, 'all gone');
});

test('fx channel: events are timestamped, pruned, capped; newEvents sees each exactly once', () => {
  const s = {}; fx(s, 'goal', 1000); fx(s, 'splat', 1100, { x: 3.4, y: 5.6, s: 0.5, c: '#f00' });
  assert.equal(s.fx.length, 2); assert.equal(s.fx[1].x, 3); assert.equal(s.fx[1].c, '#f00'); assert.equal(s.fx[0].x, undefined);
  const seen = {};
  assert.equal(newEvents(s.fx, seen, 1150).length, 2);
  assert.equal(newEvents(s.fx, seen, 1160).length, 0, 'not twice');
  fx(s, 'win', 1200); assert.deepEqual(newEvents(s.fx, seen, 1210).map((e) => e.k), ['win']);
  fxPrune(s, 3000); assert.equal(s.fx.length, 0);
  for (let i = 0; i < 40; i++) fx(s, 'boom', 5000 + i); assert.equal(s.fx.length, 16, 'capped');
  assert.deepEqual(newEvents(undefined, {}, 0), []);
});
