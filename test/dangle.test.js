import test from 'node:test';
import assert from 'node:assert/strict';
import { Dangle } from '../public/lib/dangle.js';

/** The simulation runs at this many steps a second in these tests. */
const STEPS_PER_SECOND = 60;

/** Simulate `seconds` of a chain hanging from `base` (a point, or a function of time that gives one). */
function run(dangle, seconds, base, options) {
  for (let i = 0; i < seconds * STEPS_PER_SECOND; i++) {
    const at = typeof base === 'function' ? base(i / STEPS_PER_SECOND) : base;
    dangle.step(1 / STEPS_PER_SECOND, at, options);
  }
}

/** The length of the chain as it lies: the sum of the distances between neighbouring points. */
function span(dangle) {
  return dangle.pts
    .slice(1)
    .reduce((sum, point, i) => sum + Math.hypot(point.x - dangle.pts[i].x, point.y - dangle.pts[i].y), 0);
}

test('dangle: hangs straight down at rest and keeps its length', () => {
  const chain = new Dangle({ segments: 6, length: 12 });
  chain.reset(5, 5);
  chain.kick(3, 0);
  run(chain, 4, { x: 5, y: 5 });
  assert.ok(Math.abs(chain.tip.x - 5) < 0.6, 'tip under the base, got ' + chain.tip.x);
  assert.ok(Math.abs(chain.tip.y - 17) < 0.8, 'tip a length below, got ' + chain.tip.y);
  assert.ok(Math.abs(span(chain) - 12) < 0.8);
});

test('dangle: lags behind a moving base, streams back in wind, and never stretches', () => {
  const dragged = new Dangle({ segments: 6, length: 12 });
  dragged.reset(0, 0);
  run(dragged, 1, (t) => ({ x: t * 60, y: 0 }));
  assert.ok(dragged.tip.x < 60, 'the tip trails the base');
  assert.ok(span(dragged) < 13.5);

  const blown = new Dangle({ segments: 6, length: 12 });
  blown.reset(0, 0);
  run(blown, 2, { x: 0, y: 0 }, { wind: { x: -600, y: 0 } });
  assert.ok(blown.tip.x < -6, 'wind from the front blows it back, got ' + blown.tip.x);
});

test('dangle: with pull the tip reaches for a target, like a tentacle, and lets go again', () => {
  const reaching = new Dangle({ segments: 6, length: 12 });
  reaching.reset(0, 0);
  run(reaching, 1.5, { x: 0, y: 0 }, { target: { x: 8, y: -6 }, pull: 1 });
  assert.ok(
    Math.hypot(reaching.tip.x - 8, reaching.tip.y + 6) < 2.5,
    `tip at ${reaching.tip.x.toFixed(1)}, ${reaching.tip.y.toFixed(1)}`,
  );
  run(reaching, 4, { x: 0, y: 0 });
  assert.ok(reaching.tip.y > 10, 'hangs again once released');

  const floored = new Dangle({ segments: 6, length: 12 });
  floored.reset(0, 0);
  run(floored, 1, { x: 0, y: 0 }, { floor: 7 });
  assert.ok(
    floored.pts.every((point) => point.y <= 7.001),
    'stays above the floor',
  );
});
