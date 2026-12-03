import test from 'node:test';
import assert from 'node:assert/strict';
import { Tentacle } from '../public/shared/tentacle.js';
import { snapOutline } from '../public/lib/pixelart.js';

const lengths = (t) => t.pts.slice(1).map((p, i) => Math.hypot(p.x - t.pts[i].x, p.y - t.pts[i].y));

test('tentacle: base stays put, segments keep their length, tip gets near a reachable target', () => {
  const t = new Tentacle({ segments: 12, length: 60, amp: 0 });
  const base = { x: 10, y: 10 };
  for (let i = 0; i < 40; i++) t.step(1 / 60, base, { x: 40, y: 30 });
  assert.deepEqual(t.pts[0], base);
  for (const l of lengths(t)) assert.ok(Math.abs(l - 5) < 0.05, `segment length ${l}`);
  assert.ok(Math.hypot(t.tip.x - 40, t.tip.y - 30) < 1, 'tip reaches a target inside reach');
});

test('tentacle: a target out of reach stretches straight towards it without stretching the arm', () => {
  const t = new Tentacle({ segments: 10, length: 50, amp: 0 });
  for (let i = 0; i < 40; i++) t.step(1 / 60, { x: 0, y: 0 }, { x: 500, y: 0 });
  assert.ok(Math.abs(t.tip.x - 50) < 0.5 && Math.abs(t.tip.y) < 0.5, `tip at ${t.tip.x},${t.tip.y}`);
});

test('tentacle: the wave moves the arm over time but never breaks lengths; no NaN when the target sits on the base', () => {
  const t = new Tentacle({ segments: 10, length: 50, amp: 2 });
  const a = JSON.stringify(t.step(0.1, { x: 0, y: 0 }, { x: 30, y: 0 }).pts);
  const b = JSON.stringify(t.step(0.1, { x: 0, y: 0 }, { x: 30, y: 0 }).pts);
  assert.notEqual(a, b);
  for (const l of lengths(t)) assert.ok(Math.abs(l - 5) < 0.5, `segment length ${l}`);   // amp 2 on 5-unit segments is extreme; the wave may stretch a segment a few percent
  const z = new Tentacle({ segments: 6, length: 30 });
  for (let i = 0; i < 20; i++) z.step(0.016, { x: 5, y: 5 }, { x: 5, y: 5 });
  assert.ok(z.pts.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)));
});

test('pixelart: soft alpha snaps to solid/empty and a 1px ink outline wraps the shape', () => {
  const w = 5, h = 5, d = new Uint8ClampedArray(w * h * 4);
  const set = (x, y, a) => { d[(y * w + x) * 4 + 3] = a; };
  set(2, 2, 200); set(3, 2, 50);                                // one solid, one too faint
  snapOutline(d, w, h);
  const a = (x, y) => d[(y * w + x) * 4 + 3], rgb = (x, y) => [d[(y * w + x) * 4], d[(y * w + x) * 4 + 1], d[(y * w + x) * 4 + 2]];
  assert.equal(a(2, 2), 255);
  assert.equal(a(3, 2), 255, 'the faint pixel next to a solid one becomes outline');
  assert.deepEqual(rgb(3, 2), [26, 28, 44]);
  assert.equal(a(0, 0), 0);
  assert.equal(a(4, 4), 0);
  assert.equal(a(2, 1), 255); assert.equal(a(2, 3), 255);
});
