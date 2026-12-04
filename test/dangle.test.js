import test from 'node:test';
import assert from 'node:assert/strict';
import { Dangle } from '../public/lib/dangle.js';

const run = (d, s, base, o) => { for (let i = 0; i < s * 60; i++) d.step(1 / 60, typeof base === 'function' ? base(i / 60) : base, o); };
const span = (d) => d.pts.slice(1).reduce((a, p, i) => a + Math.hypot(p.x - d.pts[i].x, p.y - d.pts[i].y), 0);

test('dangle: hangs straight down at rest and keeps its length', () => {
  const d = new Dangle({ segments: 6, length: 12 }); d.reset(5, 5); d.kick(3, 0); run(d, 4, { x: 5, y: 5 });
  assert.ok(Math.abs(d.tip.x - 5) < 0.6, 'tip under the base, got ' + d.tip.x); assert.ok(Math.abs(d.tip.y - 17) < 0.8, 'tip a length below, got ' + d.tip.y);
  assert.ok(Math.abs(span(d) - 12) < 0.8);
});
test('dangle: lags behind a moving base, streams back in wind, and never stretches', () => {
  const d = new Dangle({ segments: 6, length: 12 }); d.reset(0, 0); run(d, 1, (t) => ({ x: t * 60, y: 0 }));
  assert.ok(d.tip.x < 60, 'the tip trails the base'); assert.ok(span(d) < 13.5);
  const w = new Dangle({ segments: 6, length: 12 }); w.reset(0, 0); run(w, 2, { x: 0, y: 0 }, { wind: { x: -600, y: 0 } });
  assert.ok(w.tip.x < -6, 'wind from the front blows it back, got ' + w.tip.x);
});
test('dangle: with pull the tip reaches for a target, like a tentacle, and lets go again', () => {
  const d = new Dangle({ segments: 6, length: 12 }); d.reset(0, 0); run(d, 1.5, { x: 0, y: 0 }, { target: { x: 8, y: -6 }, pull: 1 });
  assert.ok(Math.hypot(d.tip.x - 8, d.tip.y + 6) < 2.5, `tip at ${d.tip.x.toFixed(1)}, ${d.tip.y.toFixed(1)}`);
  run(d, 4, { x: 0, y: 0 }); assert.ok(d.tip.y > 10, 'hangs again once released');
  const f = new Dangle({ segments: 6, length: 12 }); f.reset(0, 0); run(f, 1, { x: 0, y: 0 }, { floor: 7 }); assert.ok(f.pts.every((p) => p.y <= 7.001), 'stays above the floor');
});
