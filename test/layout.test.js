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

import { viewMatrix, apply, invert, localToWorldVec, footprint, ROTS } from '../public/shared/xform.js';
import { chainOrder } from '../src/layout.js';

test('rotation swaps the footprint; a phone turned 90° is a landscape tile in a portrait row', () => {
  const { world, views } = computeLayout({ cols: 2, rows: 1, slots: ['a', 'b'], sizes: sz, gap: 10, rots: { b: 90 } });
  assert.equal(views.b.w, 140); assert.equal(views.b.h, 65);
  assert.equal(views.b.dw, 65); assert.equal(views.b.dh, 140); assert.equal(views.b.rot, 90);
  assert.equal(world.w, 70 + 10 + 140);
  assert.equal(footprint({ w: 3, h: 7 }, 270).w, 7);
});

test('alignment: start / center / end inside a taller row', () => {
  const at = (align) => computeLayout({ cols: 2, rows: 1, slots: ['a', 'd'], sizes: sz, gap: 10, align }).views.d.y;
  assert.equal(at('start'), 0); assert.equal(at('center'), 10); assert.equal(at('end'), 20);
});

test('free placement: explicit positions, real gaps, normalised to the origin, newcomer lands to the right', () => {
  const free = { a: { x: 500, y: 300 }, b: { x: 600, y: 300 } };
  const { world, views } = computeLayout({ cols: 1, rows: 1, slots: ['a', 'b', 'c'], sizes: sz, gap: 10, free });
  assert.equal(views.a.x, 0); assert.equal(views.a.y, 0);
  assert.equal(views.b.x, 100);                                         // user's own gap of 30 mm kept, not the 10 mm grid gap
  assert.ok(views.c.x >= views.b.x + views.b.w, 'new phone does not overlap');
  assert.equal(world.w, views.c.x + views.c.w);
  const l = computeLayout({ cols: 1, rows: 1, slots: ['a', 'b', 'c'], sizes: sz, gap: 10, free: { a: { x: 0, y: 0 }, b: { x: 0, y: 160 }, c: { x: 80, y: 160 } } });
  assert.equal(l.world.h, 160 + 150); assert.equal(l.views.c.y, 160);   // an L shape
});

test('view matrix: every rotation maps the footprint exactly onto the phone screen, and inverts back', () => {
  for (const rot of ROTS) {
    const size = { w: 65, h: 140 }, fp = footprint(size, rot), view = { x: 30, y: 12, w: fp.w, h: fp.h, rot };
    const m = viewMatrix(view);
    const corners = [[view.x, view.y], [view.x + fp.w, view.y], [view.x, view.y + fp.h], [view.x + fp.w, view.y + fp.h]].map(([x, y]) => apply(m, x, y));
    const xs = corners.map((c) => c.x), ys = corners.map((c) => c.y);
    assert.ok(Math.abs(Math.min(...xs)) < 1e-9 && Math.abs(Math.max(...xs) - size.w) < 1e-9, `rot ${rot} x range`);
    assert.ok(Math.abs(Math.min(...ys)) < 1e-9 && Math.abs(Math.max(...ys) - size.h) < 1e-9, `rot ${rot} y range`);
    const inv = invert(m), p = apply(inv, apply(m, 41, 77).x, apply(m, 41, 77).y);
    assert.ok(Math.abs(p.x - 41) < 1e-9 && Math.abs(p.y - 77) < 1e-9, `rot ${rot} round trip`);
  }
});

test('view matrix: the phone turned 180° shows the world upside down; turned 90° its top edge points east', () => {
  const v0 = { x: 0, y: 0, w: 65, h: 140, rot: 0 }, v180 = { ...v0, rot: 180 };
  const nw = apply(viewMatrix(v0), 0, 0), flipped = apply(viewMatrix(v180), 0, 0);
  assert.deepEqual([nw.x, nw.y], [0, 0]); assert.deepEqual([flipped.x, flipped.y], [65, 140]);   // world top-left lands bottom-right
  const v90 = { x: 0, y: 0, w: 140, h: 65, rot: 90 };                                             // footprint of a portrait phone turned clockwise
  const east = localToWorldVec(v90, 0, -1);                                                       // the screen's "up" direction in world axes
  assert.ok(Math.abs(east.x - 1) < 1e-9 && Math.abs(east.y) < 1e-9, 'screen-up points east');
});

test('chainOrder walks neighbours instead of jumping across the table', () => {
  const views = { a: { x: 0, y: 0, w: 60, h: 60 }, b: { x: 200, y: 0, w: 60, h: 60 }, c: { x: 70, y: 0, w: 60, h: 60 }, d: { x: 70, y: 70, w: 60, h: 60 } };
  assert.deepEqual(chainOrder(views).slice(0, 2), ['a', 'c']);
  assert.equal(chainOrder(views).length, 4);
});
