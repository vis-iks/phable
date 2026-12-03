import test from 'node:test';
import assert from 'node:assert/strict';
import { gridFor, Router, blockedFor, distanceField, routeCells, anchorFor, towerCenter } from '../public/shared/td-grid.js';

const G = gridFor({ w: 290, h: 140 });
const wall = (cx, from, to) => Array.from({ length: to - from }, (_, i) => ({ cx, cy: from + i * 2 }));
const len = (towers) => distanceField(G, blockedFor(G, towers))[G.sy * G.cols + G.sx];

test('td grid: enemies walk straight when nothing is in the way, and a wall with a gap makes the walk longer', () => {
  const open = len([]), gap = len(wall(20, 0, 10));          // tower column from the top, leaving the bottom rows free
  assert.ok(Math.abs(open - (G.cols - 1)) < 1e-9, 'straight line: one cell per column');
  assert.ok(gap > open + 3, `detour ${gap} vs ${open}`);
});

test('td grid: a complete wall closes the way and is detected', () => {
  const r = new Router(G);
  const full = wall(20, 0, Math.ceil(G.rows / 2));
  assert.equal(r.open(full), false);
  assert.equal(r.open(full.slice(0, -1)), true, 'one tower fewer leaves a gap');
});

test('td grid: no corner cutting between two diagonal towers', () => {
  const towers = [{ cx: 20, cy: G.sy - 2 }, { cx: 22, cy: G.sy }];       // two 2x2 towers touching only at a corner
  const b = blockedFor(G, towers), d = distanceField(G, b), cells = routeCells(G, b, d, G.sx, G.sy);
  for (let i = 1; i < cells.length; i++) {
    const [x0, y0] = cells[i - 1], [x1, y1] = cells[i];
    if (x0 !== x1 && y0 !== y1) { assert.equal(b[y0 * G.cols + x1], 0); assert.equal(b[y1 * G.cols + x0], 0); }
  }
});

test('td grid: server and phones get the same route from the same towers (deterministic), and enemy positions are closed-form', () => {
  const towers = [{ cx: 14, cy: 8 }, { cx: 18, cy: 12 }, { cx: 24, cy: 6 }];
  const a = new Router(G), b = new Router(G); a.set(towers); b.set([...towers].reverse().sort((p, q) => p.cx - q.cx));
  const e = { id: 1, tb: 1000, base: 0, spd: 20, x0: -5, y0: 69 };
  assert.deepEqual(a.pos(e, 4000), b.pos(e, 4000));
  assert.ok(a.pos(e, 4000).x > a.pos(e, 2000).x);
  assert.ok(a.total(e) > 0);
});

test('td grid: anchors snap so the tower centre sits on a grid line', () => {
  const [cx, cy] = anchorFor(G, 61, 40), [x, y] = towerCenter(G, cx, cy);
  assert.equal(x % G.cell, 0); assert.equal(y % G.cell, 0);
  assert.ok(Math.abs(x - 61) <= G.cell / 2 && Math.abs(y - 40) <= G.cell / 2);
});
