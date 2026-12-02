import test from 'node:test';
import assert from 'node:assert/strict';
import { computeLayout } from '../src/layout.js';
import { buildArena, getArena } from '../src/arena.js';
import hockey from '../src/games/hockey.js';
import bumper from '../src/games/bumper.js';
import curling from '../src/games/curling.js';

const P = { w: 65, h: 140 }, L = { w: 140, h: 65 };
/** Fake phones-mode room from a list of {size, rot} in a row, or from a free placement. */
function room(devs, { free = null, cols = devs.length, rows = 1 } = {}) {
  let t = 1e6;
  const ids = devs.map((_, i) => 'p' + i);
  const lay = computeLayout({ cols, rows, slots: ids, sizes: Object.fromEntries(ids.map((id, i) => [id, devs[i].size])), rots: Object.fromEntries(ids.map((id, i) => [id, devs[i].rot || 0])), gap: 10, free });
  return {
    mode: 'phones', world: lay.world, views: lay.views, layout: { cols, rows }, slots: ids, data: {}, state: null, layoutVersion: 1, now: () => t, adv(ms) { t += ms; },
    players: ids.map((id, i) => ({ id, name: id, color: '#fff', n: i })), notify() {},
    pointInViews(x, y, m = 0) { return Object.values(this.views).some((v) => x >= v.x + m && x <= v.x + v.w - m && y >= v.y + m && y <= v.y + v.h - m); },
  };
}
const MIXES = { 'portrait, landscape, portrait': [{ size: P }, { size: L }, { size: P }], 'landscape, portrait, landscape': [{ size: L }, { size: P }, { size: L }], 'portrait turned 90° beside portrait': [{ size: P, rot: 90 }, { size: P }] };

test('arena: dead space is detected, gaps between phones stay open', () => {
  const r = room(MIXES['portrait, landscape, portrait']);                 // world 290 x 140; the landscape phone leaves bands above and below
  const a = getArena(r);
  assert.ok(a.open(10, 70), 'inside a phone'); assert.ok(a.open(70, 70), 'the bezel gap between phones is traversable');
  assert.ok(!a.open(150, 10), 'blank band above the landscape phone is dead'); assert.ok(!a.open(150, 130));
  assert.ok(a.openFraction > 0.5 && a.openFraction < 0.9, `open fraction ${a.openFraction}`);
  const full = getArena(room([{ size: P }, { size: P }, { size: P }]));
  assert.ok(full.openFraction > 0.99, 'a uniform row has no dead space');
  assert.equal(full.deadBoxes().length, 0);
});

test('arena: dead boxes cover every dead cell and no open cell', () => {
  const r = room(MIXES['landscape, portrait, landscape']), a = getArena(r), boxes = a.deadBoxes();
  assert.ok(boxes.length > 0 && boxes.length < 12, `${boxes.length} boxes`);
  for (let y = 1.25; y < r.world.h; y += 2.5) for (let x = 1.25; x < r.world.w; x += 2.5) {
    const inBox = boxes.some((b) => Math.abs(x - b.x) < b.w / 2 && Math.abs(y - b.y) < b.h / 2);
    assert.equal(inBox, !a.open(x, y), `cell ${x},${y}`);
  }
  const kept = a.deadBoxes([{ x: 0, y: 0, w: r.world.w, h: r.world.h }]);
  assert.equal(kept.length, 0, 'keepClear removes boxes');
});

test('arena: nearestOpen and lane', () => {
  const r = room(MIXES['portrait, landscape, portrait']), a = getArena(r);
  const q = a.nearestOpen(150, 5); assert.ok(a.open(q.x, q.y)); assert.ok(q.y > 30);
  const lane = a.lane(r.world.h / 2); assert.ok(lane > 38 && lane < 103, `lane ${lane} runs through all three phones`);
  const L2 = room([{ size: P }, { size: P }], { free: { p0: { x: 0, y: 0 }, p1: { x: 75, y: 100 } } }), la = getArena(L2).lane(70);
  assert.ok(la >= 0 && la <= L2.world.h);
});

test('arena: big gaps are not bridged (blank table between far apart phones is dead)', () => {
  const r = room([{ size: P }, { size: P }, { size: P }], { free: { p0: { x: 0, y: 0 }, p1: { x: 75, y: 0 }, p2: { x: 400, y: 0 } } });
  const a = getArena(r);
  assert.ok(a.open(70, 70)); assert.ok(!a.open(300, 70), 'middle of a 260 mm blank gap');
});

for (const [name, devs] of Object.entries(MIXES)) {
  test(`hockey on ${name}: the puck never sits where no screen shows it`, () => {
    const r = room(devs); hockey.start(r);
    const a = getArena(r), d = r.data, W = r.world;
    for (let i = 0; i < 220; i++) { r.adv(16); hockey.tick(r, 0.016); }          // countdown
    let bad = 0, seen = 0;
    for (let i = 0; i < 60 * 40; i++) {                                       // 40 s of violent play
      if (i % 90 === 0) { const q = a.nearestOpen(W.w * (0.2 + 0.6 * ((i / 90) % 3) / 2), W.h * 0.5); d.phys.setPos('puck', q.x, q.y, (Math.random() - 0.5) * 1800, (Math.random() - 0.5) * 1800); }
      r.adv(16); hockey.tick(r, 0.016);
      const p = d.phys.pos('puck'); if (!p) continue;
      if (p.x < 0 || p.x > W.w) { continue; }                          // left through a goal mouth
      seen++; if (!a.open(p.x, p.y)) bad++;
    }
    assert.ok(seen > 1000);
    assert.ok(bad / seen < 0.01, `${bad}/${seen} ticks with the puck in dead space`);
  });

  test(`bumper on ${name}: spawns and pegs are on screens`, () => {
    const r = room(devs); bumper.start(r); const a = getArena(r);
    for (const sp of Object.values(r.data.spawns)) assert.ok(a.open(sp.x, sp.y), `spawn ${sp.x},${sp.y}`);
    for (const p of r.data.statics) assert.ok(a.open(p.x, p.y), `peg ${p.x},${p.y}`);
  });

  test(`curling on ${name}: the lane runs through open space`, () => {
    const r = room(devs); curling.start(r); const g = r.data.geo, a = getArena(r);
    assert.ok(a.open(g.hack, g.hy) && a.open(g.hx, g.hy), `hack/house at y=${g.hy}`);
  });
}

test('buildArena without screens is all open (tests, screen mode)', () => {
  const a = buildArena({ w: 100, h: 100 }, []); assert.ok(a.open(5, 5)); assert.equal(a.deadBoxes().length, 0);
});
