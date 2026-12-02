import test from 'node:test';
import assert from 'node:assert/strict';
import { computeLayout } from '../src/layout.js';

const sz = { a: { w: 70, h: 150 }, b: { w: 65, h: 140 }, c: { w: 70, h: 150 }, d: { w: 60, h: 130 } };

test('n x 1 row: views are side by side separated by the gap', () => {
  const { world, views } = computeLayout({ cols: 3, rows: 1, slots: ['a', 'b', 'c'], sizes: sz, gap: 10 });
  assert.equal(world.w, 70 + 65 + 70 + 20);
  assert.equal(views.b.x, 80);                       // 70 + gap
  assert.equal(views.b.y, 5);                        // shorter phone centred vertically
  assert.equal(views.c.x, 80 + 65 + 10);
});

test('2 x 2 grid', () => {
  const { world, views } = computeLayout({ cols: 2, rows: 2, slots: ['a', 'b', 'c', 'd'], sizes: sz, gap: 10 });
  assert.equal(views.c.row, 1); assert.equal(views.c.col, 0);
  assert.equal(world.h, 150 + 10 + 150);
  assert.equal(views.d.y, 160 + 10);
});

test('empty slot keeps its place in the world', () => {
  const { views } = computeLayout({ cols: 3, rows: 1, slots: ['a', null, 'c'], sizes: sz, gap: 10 });
  assert.ok(views.c.x > 70 + 10 + 60);
});
