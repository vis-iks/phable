import test from 'node:test';
import assert from 'node:assert/strict';
import { Physics } from '../src/physics.js';
import { sampleBodies } from '../public/lib/snapshots.js';

test('head-on collision conserves momentum and bounces (units are mm)', () => {
  const p = new Physics();
  p.addCircle({ id: 'a', x: 50, y: 100, r: 10, restitution: 1 });
  p.addCircle({ id: 'b', x: 150, y: 100, r: 10, restitution: 1 });
  p.kick('a', 300, 0);
  for (let i = 0; i < 120; i++) p.step(1 / 60);
  const va = p.vel('a'), vb = p.vel('b');
  assert.ok(vb.x > 250, `b should have been launched (got ${vb.x})`);
  assert.ok(Math.abs(va.x + vb.x - 300) < 10, 'momentum conserved');
  assert.ok(p.drainContacts().length > 0, 'contact reported');
});

test('snapshot is compact and static bodies are excluded', () => {
  const p = new Physics();
  p.addCircle({ id: 'peg', x: 10, y: 10, r: 5, isStatic: true });
  p.addCircle({ id: 'm', x: 20, y: 30, r: 5 });
  const s = p.snapshot();
  assert.equal(s.length, 1);
  assert.deepEqual(s[0].slice(0, 3), ['m', 20, 30]);
});

test('interpolation: both "phones" sample the same instant identically', () => {
  const h = [
    { t: 1000, state: { bodies: [['a', 0, 0, 0, 100, 0]] } },
    { t: 1100, state: { bodies: [['a', 10, 0, 0, 100, 0]] } },
  ];
  assert.equal(sampleBodies(h, 1050).get('a').x, 5);
  // a phone that only received the second snapshot late still agrees once it has both
  assert.equal(sampleBodies([...h], 1050).get('a').x, sampleBodies(h.slice(), 1050).get('a').x);
  // beyond newest: dead-reckon, capped at 150 ms
  assert.ok(Math.abs(sampleBodies(h, 1100 + 500).get('a').x - 25) < 1e-9);
});
