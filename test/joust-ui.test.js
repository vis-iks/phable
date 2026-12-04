import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GEAR_KEYS,
  LAB_KEYS,
  LOOK_KEYS,
  MAX_OPTIONS,
  SPECIES_KEYS,
  breed,
  starter,
  wildPartners,
} from '../public/shared/joust-model.js';
import { rng } from '../src/engine/rng.js';
import { ICON_ART, ICON_KEYS, ICON_SIZE, iconPixels } from '../public/games/joust-art/icons.js';
import {
  STAT_CHANGE,
  STAT_ICONS,
  SWIPE,
  TABS,
  carriedChips,
  dotPlaces,
  hit,
  panel,
  pointer,
  slideKind,
  statChanges,
  statTrend,
  swipeStep,
  sync,
  ui,
  wrapIndex,
} from '../public/games/joust.ui.js';

/** The screens the fitting room has to fit, in mm: an iPhone 13 in the browser, and a 320 by 568 phone. */
const SCREENS = [
  { name: '390x664', dw: 64.6, dh: 109.9 },
  { name: '320x568', dw: 53, dh: 94 },
];
/** A finger needs about this much to hit a button, mm. */
const TOUCH = 7;

/** The middle of a rectangle. */
const mid = (r) => [r.x + r.w / 2, r.y + r.h / 2];
/** Whether two rectangles overlap. */
const overlap = (a, b) =>
  a.x < b.x + b.w - 1e-9 && b.x < a.x + a.w - 1e-9 && a.y < b.y + b.h - 1e-9 && b.y < a.y + a.h - 1e-9;

/** The public state of a table of n players in a round, each on a different starting animal. */
function tableState(n, round) {
  const players = Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i, color: '#abcdef' }));
  const mounts = Object.fromEntries(players.map((p, i) => [p.id, starter(SPECIES_KEYS[i * 2])]));
  return {
    phase: 'setup',
    round,
    seed: 11,
    players,
    mounts,
    wild: wildPartners(rng(4), round, 3, Object.values(mounts)),
    lanes: [],
    picks: {},
    coins: { p0: 5 },
    gear: {},
    looks: {},
  };
}

/** A frame as the stage hands it to the fitting room, with a client that records what is sent. */
function frame(state, screen = SCREENS[0]) {
  const sent = [];
  return {
    sent,
    f: {
      state,
      me: 'p0',
      now: 0,
      surface: { view: { dw: screen.dw, dh: screen.dh } },
      client: { sendInput: (msg) => sent.push(msg) },
    },
  };
}

/** A fresh fitting room on a state. */
function open(state, screen) {
  ui.round = -1;
  ui.part = 0;
  const made = frame(state, screen);
  sync(made.f);
  return made;
}

/** A tap: the finger comes down and lifts in the same place. */
function tap(x, y, t = 1000) {
  const out = pointer({ type: 'down', lx: x, ly: y, t });
  return out ?? pointer({ type: 'up', lx: x, ly: y, t: t + 60 });
}

test('fitting room: everything fits on both phones, in every tab, with buttons a finger can hit', () => {
  for (const screen of SCREENS) {
    for (const tab of TABS) {
      const p = panel(screen.dw, screen.dh, tab);
      const where = `${screen.name} ${tab}`;
      const controls = [...p.tabs, p.lock, ...p.parts, ...p.shop];
      for (const r of [...controls, p.info, p.stage, p.timer, p.prev, p.next, p.strip]) {
        assert.ok(r.x >= 0 && r.x + r.w <= screen.dw + 1e-9, `${where}: inside the screen sideways`);
        assert.ok(r.y >= 0 && r.y + r.h <= screen.dh + 1e-9, `${where}: inside the screen up and down`);
      }
      // top to bottom: timer, carousel, what the tab adds, tabs, ride button
      assert.ok(p.timer.y + p.timer.h <= p.stage.y);
      assert.ok(p.stage.y + p.stage.h <= p.info.y);
      assert.ok(p.info.y + p.info.h <= p.tabs[0].y);
      assert.ok(p.tabs[0].y + p.tabs[0].h <= p.lock.y);
      for (const [i, a] of controls.entries()) {
        for (const b of controls.slice(i + 1)) assert.ok(!overlap(a, b), `${where}: buttons apart`);
      }
      // the carousel keeps room for a big animal, between arrows that do not cover its middle
      assert.ok(p.stage.h >= 34, `${where}: the carousel is ${p.stage.h.toFixed(1)} mm high`);
      assert.ok(p.floor > p.stage.y + 25 && p.floor < p.stage.y + p.stage.h);
      assert.ok(p.next.x - (p.prev.x + p.prev.w) >= screen.dw * 0.55, `${where}: room between the arrows`);
      assert.ok(!overlap(p.strip, p.prev) && !overlap(p.strip, p.next));
      assert.ok(p.name.y < p.dotsY && p.dotsY < p.stage.y + p.stage.h);
      // sizes a finger can hit
      assert.ok(p.lock.h >= 10 && p.lock.w >= screen.dw - 5, `${where}: a big ride button`);
      for (const r of [...p.tabs, p.prev, p.next, ...p.shop]) {
        assert.ok(r.w >= TOUCH && r.h >= TOUCH, `${where}: ${r.w.toFixed(1)} by ${r.h.toFixed(1)} mm`);
      }
      for (const r of p.parts) assert.ok(r.w >= TOUCH && r.h >= TOUCH, `${where}: part buttons`);
      assert.equal(p.tabs.length, 3);
      assert.equal(p.stats.length, tab === 'mount' ? 6 : 0);
      assert.equal(p.parts.length, tab === 'knight' ? LOOK_KEYS.length : 0);
      assert.deepEqual(
        p.shop.map((r) => r.k),
        tab === 'shop' ? GEAR_KEYS : [],
      );
      if (tab === 'mount') {
        for (const r of [...p.stats, p.carries]) {
          assert.ok(r.y >= p.info.y - 1e-9 && r.y + r.h <= p.info.y + p.info.h + 1e-9, `${where}: bars in`);
        }
      }
    }
  }
});

test('fitting room: a touch is on what is drawn there', () => {
  for (const screen of SCREENS) {
    for (const tab of TABS) {
      const p = panel(screen.dw, screen.dh, tab);
      for (const r of p.tabs) assert.deepEqual(hit(p, tab, ...mid(r)), { kind: 'tab', k: r.k });
      assert.deepEqual(hit(p, tab, ...mid(p.lock)), { kind: 'lock' });
      p.parts.forEach((r, i) => assert.deepEqual(hit(p, tab, ...mid(r)), { kind: 'part', i }));
      for (const r of p.shop) assert.deepEqual(hit(p, tab, ...mid(r)), { kind: 'gear', k: r.k });
      // the shop has nothing to turn: where the arrows would be is just the carousel
      assert.deepEqual(hit(p, tab, ...mid(p.prev)), { kind: tab === 'shop' ? 'stage' : 'prev' });
      assert.deepEqual(hit(p, tab, ...mid(p.next)), { kind: tab === 'shop' ? 'stage' : 'next' });
      assert.deepEqual(hit(p, tab, screen.dw / 2, p.floor - 10), { kind: 'stage' });
      assert.equal(hit(p, tab, screen.dw / 2, 3), null, 'the name at the top is no button');
    }
  }
  // a finger just beside an arrow still turns the carousel
  const p = panel(64.6, 109.9, 'mount');
  assert.deepEqual(hit(p, 'mount', p.prev.x + p.prev.w + 1.5, p.prev.y + 2), { kind: 'prev' });
});

test('fitting room: a swipe turns the carousel, a resting finger does not', () => {
  assert.equal(swipeStep(-SWIPE.far, 900), 1, 'far to the left: the next one');
  assert.equal(swipeStep(SWIPE.far, 900), -1, 'far to the right: the one before');
  assert.equal(swipeStep(-SWIPE.flick, SWIPE.flickMs), 1, 'a short quick flick counts');
  assert.equal(swipeStep(SWIPE.flick, 100), -1);
  assert.equal(swipeStep(-SWIPE.flick, SWIPE.flickMs + 50), 0, 'short and slow: a wobble');
  assert.equal(swipeStep(1, 50), 0);
  assert.equal(swipeStep(0, 0), 0);
  // the carousel goes round
  assert.equal(wrapIndex(5, 1, 6), 0);
  assert.equal(wrapIndex(0, -1, 6), 5);
  assert.equal(wrapIndex(2, 1, 6), 3);
  assert.equal(wrapIndex(0, 1, 0), 0);
});

test('fitting room: the dots of eleven slides fit on a small phone, in a centred row', () => {
  for (const screen of SCREENS) {
    for (const count of [1, 5, 6, MAX_OPTIONS]) {
      const dots = dotPlaces(screen.dw, count);
      assert.equal(dots.length, count);
      assert.ok(dots[0] > 4 && dots.at(-1) < screen.dw - 4);
      assert.ok(Math.abs(dots[0] + dots.at(-1) - screen.dw) < 1e-9, 'centred');
      for (let i = 1; i < count; i++) assert.ok(dots[i] - dots[i - 1] >= 2.5, 'apart enough to tell');
    }
  }
});

test('fitting room: the slide the carousel is on is the pick, and the server hears of it', () => {
  // round 1: six starting animals; the first slide is picked without a touch
  const first = open(tableState(2, 1));
  assert.equal(ui.active, true);
  assert.equal(ui.opts.length, 6);
  assert.ok(ui.opts.every((option) => slideKind(option) === 'start'));
  assert.deepEqual(
    first.sent.filter((m) => m.k === 'b'),
    [{ k: 'b', ph: ui.opts[0].key }],
  );
  sync(first.f);
  assert.equal(first.sent.filter((m) => m.k === 'b').length, 1, 'told once');

  const p = panel(64.6, 109.9, 'mount');
  // the big arrow
  assert.deepEqual(tap(...mid(p.next)), { k: 'b', ph: ui.opts[1].key });
  assert.equal(ui.index, 1);
  // a swipe to the left over the animal
  const y = p.floor - 12;
  assert.equal(pointer({ type: 'down', lx: 45, ly: y, t: 2000 }), null);
  assert.equal(pointer({ type: 'move', lx: 30, ly: y, t: 2100 }), null);
  assert.equal(ui.drag.dx, -15);
  assert.deepEqual(pointer({ type: 'up', lx: 30, ly: y, t: 2200 }), { k: 'b', ph: ui.opts[2].key });
  assert.equal(ui.slide.dir, 1);
  // back round the start
  for (let i = 0; i < 3; i++) tap(...mid(p.prev));
  assert.equal(ui.index, 5);
  // a tap on the animal changes nothing
  assert.equal(tap(30, y), null);
  assert.equal(ui.index, 5);
  // every message passes the server's filter: one letter, and a short payload
  for (const m of first.sent) assert.ok(m.k.length === 1 && (m.ph === undefined || m.ph.length < 8));

  // RIDE locks in, and then nothing answers
  assert.deepEqual(tap(...mid(p.lock)), { k: 'l' });
  assert.equal(ui.locked, true);
  assert.equal(tap(...mid(p.next)), null);
});

test('fitting room: later rounds offer keeping my mount, then partners; eight players make eleven slides', () => {
  const two = open(tableState(2, 3));
  assert.deepEqual(
    ui.opts.map(slideKind),
    ['keep', 'player', 'wild', 'wild', 'lab'],
    'keep mine first, the lab escapee last',
  );
  assert.deepEqual(two.sent, [{ k: 'b', ph: 'x' }], 'unless I swipe, I keep my mount');
  assert.equal(ui.opts[0].child, two.f.state.mounts.p0);

  const eight = open(tableState(8, 3), SCREENS[1]);
  assert.equal(ui.opts.length, MAX_OPTIONS);
  assert.deepEqual(ui.opts.map(slideKind), ['keep', ...Array(7).fill('player'), 'wild', 'wild', 'lab']);
  const p = panel(SCREENS[1].dw, SCREENS[1].dh, 'mount');
  const keys = new Set(['x']);
  for (let i = 1; i < MAX_OPTIONS; i++) keys.add(tap(...mid(p.next), 1000 * i).ph);
  assert.equal(keys.size, MAX_OPTIONS, 'the arrow reaches every slide');
  assert.deepEqual(tap(...mid(p.next)), { k: 'b', ph: 'x' }, 'and comes round again');
  assert.equal(eight.sent.length, 1);

  // a phone that comes back finds its pick and that it had locked in
  const state = tableState(2, 3);
  state.picks.p0 = 'w1';
  open(state);
  assert.equal(ui.sel, 'w1');
  assert.equal(ui.index, 3);
  state.lanes = [{ a: 'p0', b: 'p1', la: true, lb: false }];
  sync(frame(state).f);
  assert.equal(ui.locked, true);
  assert.equal(ui.active, false);
});

test('fitting room: knight and shop speak the same messages as before', () => {
  const made = open(tableState(2, 2));
  made.sent.length = 0;
  const at = (tab) => panel(64.6, 109.9, tab);
  // the knight tab: a tap on a part picks it, the arrows (or another tap) change it
  assert.equal(tap(...mid(at('mount').tabs[1])), null);
  assert.equal(ui.tab, 'knight');
  const knight = at('knight');
  assert.equal(tap(...mid(knight.parts[2])), null);
  assert.equal(ui.part, 2);
  assert.deepEqual(tap(...mid(knight.next)), { k: 'r', ph: `${LOOK_KEYS[2]}:1` });
  assert.deepEqual(tap(...mid(knight.parts[2])), { k: 'r', ph: `${LOOK_KEYS[2]}:1` });
  const back = tap(...mid(knight.prev));
  assert.equal(back.k, 'r');
  assert.ok(back.ph.startsWith(LOOK_KEYS[2] + ':') && back.ph.length < 8);
  // the shop: the first tap looks, the second buys; no arrows, no swipes
  tap(...mid(knight.tabs[2]));
  assert.equal(ui.tab, 'shop');
  const shop = at('shop');
  const cheap = shop.shop[0];
  assert.equal(tap(...mid(cheap)), null);
  assert.equal(ui.item, cheap.k);
  assert.deepEqual(tap(...mid(cheap)), { k: 'g', ph: cheap.k });
  pointer({ type: 'down', lx: 45, ly: shop.floor - 12, t: 5000 });
  assert.equal(pointer({ type: 'up', lx: 20, ly: shop.floor - 12, t: 5100 }), null);
  // what I own, or cannot pay for, is not asked for
  ui.gear = [cheap.k];
  assert.equal(tap(...mid(cheap)), null);
  ui.gear = [];
  ui.coins = 0;
  assert.equal(tap(...mid(cheap)), null);
  // back on the mount tab the pick is still there
  tap(...mid(shop.tabs[0]));
  assert.equal(ui.tab, 'mount');
  assert.equal(ui.sel, 'x');
});

test('fitting room: bars show what changes against my mount, hidden traits come as icons', () => {
  const mine = starter('pig');
  const child = breed(mine, starter('giraffe'), 3);
  const stats = statChanges(child, mine);
  assert.deepEqual(
    stats.map((stat) => stat.key),
    STAT_ICONS,
  );
  assert.ok(stats.every((stat) => stat.value >= 0 && stat.value <= 1 && stat.was !== null));
  assert.ok(
    stats.some((stat) => statTrend(stat) !== 0),
    'a giraffe changes a pig',
  );
  assert.ok(
    statChanges(mine, mine).every((stat) => statTrend(stat) === 0),
    'keeping: no markers',
  );
  assert.ok(
    statChanges(mine).every((stat) => stat.was === null && statTrend(stat) === 0),
    'round 1: none',
  );
  assert.equal(statTrend({ key: 'speed', value: 0.5 + STAT_CHANGE / 2, was: 0.5 }), 0, 'too little to show');
  assert.equal(statTrend({ key: 'speed', value: 0.6, was: 0.5 }), 1);
  assert.equal(statTrend({ key: 'speed', value: 0.4, was: 0.5 }), -1);

  // every icon the fitting room asks for is drawn
  const wanted = new Set([
    ...STAT_ICONS,
    ...GEAR_KEYS.map((key) => 'g_' + key),
    ...LOOK_KEYS.map((key) => 'l_' + key),
    ...['animal', 'knight', 'shop', 'coin', 'check', 'left', 'right', 'up', 'down', 'heart', 'wild', 'lab'],
    ...['ride', 'wait'],
  ]);
  // and one for everything an animal can carry hidden
  const keys = [...SPECIES_KEYS, ...LAB_KEYS];
  let colours = 0;
  for (let i = 0; i < 400; i++) {
    const a = starter(keys[i % keys.length]);
    const b = starter(keys[(i * 7 + 3) % keys.length]);
    const { chips, more } = carriedChips(breed(breed(a, b, i), breed(b, a, i + 1), i + 2));
    assert.equal(more, 0);
    for (const chip of chips) {
      if (chip.icon) wanted.add(chip.icon);
      else colours += /^#[0-9a-f]{6}$/i.test(chip.colour) ? 1 : NaN;
    }
  }
  assert.ok(colours > 0);
  for (const name of wanted) assert.ok(ICON_KEYS.includes(name), `an icon for ${name}`);
  assert.deepEqual(carriedChips(starter('pig')), { chips: [], more: 0 }, 'purebred: nothing hidden');
  const crowded = carriedChips(breed(starter('goose'), starter('tort'), 1), 2);
  assert.equal(crowded.chips.length, 2);
  assert.ok(crowded.more >= 1, 'what does not fit is counted');

  // the icons are pixel art drawn here: nine by nine with an ink rim, nothing loaded
  for (const name of ICON_KEYS) {
    assert.equal(ICON_ART[name].length, 9, name);
    assert.ok(
      ICON_ART[name].every((row) => row.length === 9),
      name,
    );
    const pixels = iconPixels(name);
    assert.equal(pixels.length, ICON_SIZE);
    assert.ok(
      pixels.every((row) => row.length === ICON_SIZE),
      name,
    );
  }
});
