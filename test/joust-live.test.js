import test from 'node:test';
import assert from 'node:assert/strict';
import { Spring } from '../public/lib/spring.js';
import { Bitmap, pack, SOLID, RIMMED, BEHIND, EDGED } from '../public/games/joust-live/raster.js';
import { chainWish, clawOpen, driveOf, flexAim, MOODS, SHOCK_MS } from '../public/games/joust-live/moods.js';
import { makeLive, setParts, stepLive, drawLive, turned } from '../public/games/joust.live.js';

/** The simulation runs at this many steps a second in these tests. */
const STEPS_PER_SECOND = 60;
/** The size of a mount frame, and the row its feet stand on. */
const WIDTH = 88;
const HEIGHT = 74;

/** Let `seconds` pass for a spring drawn to `target`. */
function run(spring, seconds, target = 0) {
  for (let i = 0; i < seconds * STEPS_PER_SECOND; i++) spring.step(1 / STEPS_PER_SECOND, target);
}

test('spring: stays at rest, settles on its target, and a lightly damped one overshoots on the way', () => {
  const still = new Spring({ stiffness: 900, damping: 9 });
  run(still, 2);
  assert.equal(still.value, 0, 'nothing moves a spring at rest');

  const wobbly = new Spring({ stiffness: 900, damping: 9 });
  let highest = 0;
  for (let i = 0; i < 2 * STEPS_PER_SECOND; i++) highest = Math.max(highest, wobbly.step(1 / STEPS_PER_SECOND, 1));
  assert.ok(highest > 1.3, `overshoots, got ${highest}`);
  run(wobbly, 3, 1);
  assert.ok(Math.abs(wobbly.value - 1) < 0.01, `settles, got ${wobbly.value}`);

  const firm = new Spring({ stiffness: 2500, damping: 100 });
  highest = 0;
  for (let i = 0; i < STEPS_PER_SECOND; i++) highest = Math.max(highest, firm.step(1 / STEPS_PER_SECOND, 1));
  assert.ok(highest < 1.02 && firm.value > 0.98, 'a well damped spring just goes there');

  const knocked = new Spring({ stiffness: 900, damping: 9 });
  knocked.kick(9);
  knocked.step(0.05);
  assert.ok(knocked.value > 0.2, 'a knock moves it');
  run(knocked, 3);
  assert.ok(Math.abs(knocked.value) < 0.01, 'and it comes back');
  knocked.step(10, 1);
  assert.ok(Number.isFinite(knocked.value), 'a very long step is cut short');
});

test('live raster: colours pack from both notations; dots, lines and polygons land on whole pixels', () => {
  assert.equal(pack('#ff8040'), 0xff4080ff);
  assert.equal(pack('rgb(255,128,64)'), pack('#ff8040'));

  const bitmap = new Bitmap(10, 10);
  const red = pack('#ff0000');
  bitmap.dot(2.5, 2.5, 1, red, SOLID);
  assert.equal(bitmap.tags.reduce((sum, tag) => sum + tag, 0), 1, 'a small dot is one pixel');
  assert.equal(bitmap.pixels[2 * 10 + 2], red);
  bitmap.clear();
  bitmap.dot(5, 5, 4, red, SOLID);
  const disc = bitmap.tags.reduce((sum, tag) => sum + tag, 0);
  assert.ok(disc >= 10 && disc <= 16, `a disc of width 4 covers ${disc} pixels`);
  assert.equal(bitmap.tags[0], 0, 'and not the corner');

  bitmap.clear();
  bitmap.line(
    [
      [1, 1.5],
      [9, 1.5],
    ],
    1,
    1,
    red,
    SOLID,
  );
  assert.deepEqual([...bitmap.tags.slice(10, 20)], [0, 1, 1, 1, 1, 1, 1, 1, 1, 1], 'a line is a row of pixels');
  assert.equal(bitmap.tags.reduce((sum, tag) => sum + tag, 0), 9, 'and nothing else');
  bitmap.line([[-20, -20]], 3, 3, red, SOLID); // off the picture: nothing happens

  bitmap.clear();
  bitmap.fill(
    [
      [2, 2],
      [8, 2],
      [8, 6],
      [2, 6],
    ],
    red,
    SOLID,
  );
  assert.equal(bitmap.tags.reduce((sum, tag) => sum + tag, 0), 24, 'a 6 by 4 rectangle');
});

test('live raster: the finish gives rimmed parts a rim, thin parts none, shades the underside and cuts parts behind the body', () => {
  const blue = pack('#4060ff');
  /** A 2 by 2 block at (4, 4) with this tag, finished. */
  const block = (tag, mask) => {
    const bitmap = new Bitmap(10, 10);
    bitmap.fill(
      [
        [4, 4],
        [6, 4],
        [6, 6],
        [4, 6],
      ],
      blue,
      tag,
    );
    bitmap.finish(mask);
    return bitmap;
  };
  const at = (x, y) => y * 10 + x;

  const thin = block(SOLID);
  assert.equal(thin.pixels.filter((pixel) => pixel !== 0).length, 4, 'no rim round a thin part');
  assert.equal(thin.pixels[at(4, 4)], blue);
  assert.notEqual(thin.pixels[at(4, 5)], blue, 'the bottom row is shaded');

  const rimmed = block(SOLID | RIMMED);
  assert.equal(rimmed.pixels.filter((pixel) => pixel !== 0).length, 12, 'a rim of eight pixels');
  assert.notEqual(rimmed.pixels[at(3, 4)], 0);
  assert.notEqual(rimmed.pixels[at(3, 4)], blue, 'in a darker shade');
  assert.equal(rimmed.tags[at(3, 4)], 0, 'the rim is not part of the shape');
  assert.equal(rimmed.pixels[at(3, 3)], 0, 'corners stay open');

  // the body covers the left half of the picture
  const body = new Uint8Array(100);
  for (let y = 0; y < 10; y++) for (let x = 0; x < 5; x++) body[at(x, y)] = 1;
  const behind = block(SOLID | RIMMED | BEHIND, body);
  assert.equal(behind.pixels[at(4, 4)], 0, 'behind the body: cut away');
  assert.notEqual(behind.pixels[at(5, 4)], 0);
  assert.notEqual(behind.pixels[at(6, 4)], 0, 'a rim on the free side');
  const front = block(SOLID | RIMMED, body);
  assert.equal(front.pixels[at(4, 4)], blue, 'in front of the body: all there');
  assert.equal(front.pixels[at(3, 4)], 0, 'but no rim on the body');
  const edged = block(SOLID | RIMMED | EDGED, body);
  assert.notEqual(edged.pixels[at(3, 4)], 0, 'an edged part (a trunk) has its rim on the body too');
  assert.notEqual(edged.pixels[at(6, 4)], 0, 'and on the free side');
  assert.equal(edged.tags[at(3, 4)], 0);
});

test('live moods: the hit comes first, then how the duel ended, then the charge', () => {
  assert.equal(driveOf({ now: 1000, shockT: 900, outcome: 'win', running: true }), 'shock');
  assert.equal(driveOf({ now: 900 + SHOCK_MS + 1, shockT: 900, outcome: 'win', running: true }), 'win');
  assert.equal(driveOf({ now: 5000, shockT: 900, outcome: 'loss' }), 'loss');
  assert.equal(driveOf({ now: 5000, shockT: -1e9, running: true }), 'run');
  assert.equal(driveOf({ now: 5000, shockT: -1e9 }), 'idle');
});

test('live moods: a trunk points ahead in the charge, trumpets straight up on the hit, waves after a win and droops after a loss', () => {
  const reach = { len: 18, ground: 30, t: 1234 };
  const ahead = chainWish('trunk', 'run', null, reach);
  assert.ok(ahead.x > 0.7 * reach.len && Math.abs(ahead.y) < 0.4 * reach.len, 'like a second lance');
  const up = chainWish('trunk', 'shock', null, reach);
  assert.ok(up.y === -reach.len && Math.abs(up.x) < 5 && up.pull === 1, 'straight up');
  assert.ok(chainWish('trunk', 'win', null, reach).y < -0.5 * reach.len, 'held high');
  assert.equal(chainWish('trunk', 'loss', null, reach), null, 'it just hangs');
  assert.equal(chainWish('trunk', 'idle', null, reach), null);
  assert.equal(chainWish('trunk', 'idle', 'sniff', reach).y, reach.ground, 'sniffing the grass');
  assert.equal(chainWish('trunk', 'idle', 'swing', reach), null, 'a swing is a shove, not a wish');
  assert.deepEqual(chainWish('trunk', 'run', 'sniff', reach), ahead, 'the charge beats a mood');

  // tails: straight out in a fright, wagging after a win, between the legs after a loss
  for (const kind of ['tail', 'catTail', 'thickTail']) {
    const fright = chainWish(kind, 'shock', null, reach);
    assert.ok(fright.x === -reach.len && Math.abs(fright.y) <= 2, `${kind} stands straight out`);
    const wags = [0, 100, 200, 300].map((t) => chainWish(kind, 'win', null, { ...reach, t }));
    assert.ok(new Set(wags.map((w) => `${w.x},${w.y}`)).size > 1, `${kind} wags`);
  }
  assert.ok(chainWish('tail', 'loss', null, reach).x > 0, 'tucked under');
  assert.equal(chainWish('tail', 'run', null, reach), null, 'at a run the wind does it');

  // an arm reaches like the trunk, and snaps its claw while it does
  assert.ok(chainWish('arm', 'run', null, reach).x > 0.8 * reach.len);
  assert.ok(chainWish('arm', 'shock', null, reach).y === -reach.len);
  assert.equal(clawOpen('shock', null, 0), 1);
  assert.equal(clawOpen('loss', null, 0), 0);
  const snaps = [0, 100, 200, 300].map((t) => clawOpen('idle', 'reach', t));
  assert.ok(Math.max(...snaps) - Math.min(...snaps) > 0.5);

  // every mood on the lists is either a wish, an aim or a known shove
  const shoves = ['swing', 'swish', 'twitch'];
  const chains = ['trunk', 'tail', 'catTail', 'thickTail', 'arm'];
  for (const [kind, moods] of Object.entries(MOODS)) {
    for (const mood of moods) {
      const known = chains.includes(kind)
        ? JSON.stringify(chainWish(kind, 'idle', mood, reach)) !== JSON.stringify(chainWish(kind, 'idle', null, reach))
        : [0, 50, 100].some((t) => flexAim(kind, 'idle', mood, t) !== 0);
      assert.ok(known || shoves.includes(mood), `${kind} ${mood}`);
    }
  }
});

test('live moods: horns and antlers are stiff at rest and droop after a loss; wings fold, beat in the charge and panic on the hit', () => {
  for (const kind of ['horn', 'antler', 'antenna']) {
    for (const drive of ['idle', 'run', 'shock']) assert.equal(flexAim(kind, drive, null, 777), 0, `${kind} ${drive}`);
    assert.ok(flexAim(kind, 'loss', null, 777) < -0.3, `${kind} droops`);
  }
  /** The lowest and the highest aim over a second. */
  const range = (kind, drive, mood = null) => {
    const aims = Array.from({ length: 60 }, (_, i) => flexAim(kind, drive, mood, i * 16.7));
    return [Math.min(...aims), Math.max(...aims)];
  };
  assert.deepEqual(range('wing', 'idle'), [0, 0], 'folded');
  const beat = range('wing', 'run');
  assert.ok(beat[0] < 0.2 && beat[1] > 1, `beats ${beat}`);
  const panic = range('wing', 'shock');
  assert.ok(panic[1] - panic[0] > beat[1] - beat[0], 'a panic flap is wider');
  assert.ok(range('wing', 'idle', 'stretch')[0] > 0.9, 'a stretch holds it up');
  assert.ok(range('batWing', 'run')[1] - range('batWing', 'run')[0] > 0.6);
  assert.ok(flexAim('ear', 'loss', null, 0) < -1, 'ears flat');
  assert.ok(range('ear', 'run')[1] < 0, 'ears laid back at a run');
  assert.deepEqual(range('flapEar', 'idle'), [0, 0]);
  assert.ok(range('flapEar', 'idle', 'flap')[1] > 0.9, 'an elephant flaps its ears');
});

test('live parts: at rest a part is as it was painted; a turn lifts a wing and bends a horn more at the tip', () => {
  for (const kind of ['horn', 'antler', 'ear', 'wing', 'batWing', 'flapEar', 'puff', 'antenna']) {
    assert.deepEqual(turned([-7, -3], 0, kind, 10), [-7, -3], kind);
  }
  const tip = turned([-10, 0], 1, 'wing', 10);
  assert.ok(tip[1] < -5, 'the tip of a raised wing is up');
  assert.ok(Math.hypot(...tip) > 10, 'and the wing is spread');
  const root = turned([0, -1], 0.5, 'horn', 10);
  const end = turned([0, -10], 0.5, 'horn', 10);
  assert.ok(Math.abs(root[0]) < 0.05 && end[0] > 4, 'a horn bends, it does not hinge');
  const fanned = turned([4, 10], 1, 'flapEar', 10);
  assert.ok(fanned[0] > 4 && fanned[1] < 10, 'an ear fans out');
});

/** Stands in for a Phaser scene: canvas textures that only keep their pixels. */
function fakeScene() {
  const context = {
    createImageData: (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
    putImageData() {},
  };
  const made = {};
  return {
    textures: {
      exists: (key) => key in made,
      get: (key) => made[key],
      createCanvas: (key) => (made[key] = { context, refreshed: 0, refresh() { this.refreshed++; } }),
    },
  };
}

/** A mount as the painter hands it over: an elephant's trunk and tail and a moose's antler, no body in the way. */
function testMount() {
  const anchors = (x, y) => Array.from({ length: 5 }, () => [x, y]);
  const masks = Array.from({ length: 5 }, () => new Uint8Array(WIDTH * HEIGHT));
  return {
    key: 'test',
    masks,
    parts: [
      { model: 'chain', kind: 'tail', behind: true, rim: false, anchors: anchors(25, 40), len: 12, w0: 2, w1: 2, colour: '#806040', tuft: '#402010', tuftSize: 3 },
      { model: 'flex', kind: 'antler', behind: false, rim: false, anchors: anchors(55, 30), len: 12, shapes: [{ points: [[0, 0], [-3, -8], [-8, -9]], colour: '#f6e3c0', width: 1.5 }] },
      { model: 'chain', kind: 'trunk', behind: false, rim: true, anchors: anchors(60, 35), len: 18, w0: 5, w1: 2.5, colour: 'rgb(143,140,186)' },
    ],
  };
}

test('live layer: a trunk hangs, points ahead in the charge and shoots up on the hit; a tail streams back; antlers wobble and come to rest', () => {
  const scene = fakeScene();
  const live = makeLive(scene, 'live');
  assert.equal(makeLive(scene, 'live').tex, live.tex, 'the texture is reused');
  stepLive(live, { now: 0, frame: 0, speed: 0 });
  drawLive(live);
  assert.equal(live.tex.refreshed, 0, 'no parts, no work');

  const mount = testMount();
  setParts(live, mount);
  const [tail, antler, trunk] = live.parts;
  setParts(live, mount);
  assert.equal(live.parts[2], trunk, 'the same mount again changes nothing');

  let now = 1000;
  /** Let `seconds` pass with the mount doing `doing`. */
  const pass = (seconds, doing) => {
    for (let i = 0; i < seconds * STEPS_PER_SECOND; i++) {
      now += 1000 / STEPS_PER_SECOND;
      // moods are random: keep them out of this test
      for (const part of live.parts) part.next = now + 1e6;
      stepLive(live, { now, dt: 1 / STEPS_PER_SECOND, frame: 0, speed: 0, ...doing, shock: !!doing.shock && i === 0 });
    }
  };

  pass(2, {});
  assert.ok(Math.abs(trunk.d.tip.x - 60) < 1.5 && trunk.d.tip.y > 35 + 15, 'at rest the trunk hangs straight down');
  assert.ok(Math.abs(antler.spring.value) < 0.001, 'and the antlers are stiff');
  drawLive(live);
  assert.equal(live.tex.refreshed, 1);
  const drawn = live.bitmap.tags.reduce((count, tag) => count + (tag ? 1 : 0), 0);
  assert.ok(drawn > 60 && drawn < 400, `${drawn} pixels of trunk, tail and antler`);
  assert.ok(live.bitmap.tags[50 * WIDTH + 60] & RIMMED, 'the trunk is where it hangs');

  pass(1, { running: true, speed: 90, frame: 2 });
  assert.equal(live.drive, 'run');
  assert.ok(trunk.d.tip.x > 60 + 8, `the trunk points ahead, tip at ${trunk.d.tip.x}`);
  assert.ok(tail.d.tip.x < 25 - 6, `the tail streams back, tip at ${tail.d.tip.x}`);

  pass(0.4, { shock: true, speed: 20 });
  assert.equal(live.drive, 'shock');
  assert.ok(trunk.d.tip.y < 35 - 12, `the trunk trumpets, tip at ${trunk.d.tip.y}`);
  assert.ok(tail.d.tip.x < 25 - 9 && Math.abs(tail.d.tip.y - 40) < 5, 'the tail stands straight out');
  let wobble = 0;
  for (let i = 0; i < 30; i++) {
    pass(1 / STEPS_PER_SECOND, {});
    wobble = Math.max(wobble, Math.abs(antler.spring.value));
  }
  assert.ok(wobble > 0.05 && wobble < 0.6, `the antlers wobble after the hit, by ${wobble}`);

  pass(3, { outcome: 'loss' });
  assert.ok(antler.spring.value < -0.3, 'after a loss the antlers droop');
  assert.ok(trunk.d.tip.y > 35 + 15, 'and so does the trunk');
  pass(3, {});
  assert.ok(Math.abs(antler.spring.value) < 0.01, 'at rest again they are as painted');

  // landing from a hop knocks the antlers; standing still does not
  pass(0.5, { lift: 12 });
  pass(1 / STEPS_PER_SECOND, { lift: 6 });
  pass(1 / STEPS_PER_SECOND, { lift: 0 });
  pass(1 / STEPS_PER_SECOND, { lift: 6 });
  assert.ok(Math.abs(antler.spring.value) > 0.02, 'a landing shows in the antlers');

  // at a run every footfall jolts them; trotting on the spot in the fitting room (not running) does not
  pass(6, {});
  pass(2 / STEPS_PER_SECOND, { frame: 1 });
  assert.ok(Math.abs(antler.spring.value) < 0.001, 'standing, a change of frame is not a footfall');
  pass(1 / STEPS_PER_SECOND, { running: true, frame: 1 });
  pass(2 / STEPS_PER_SECOND, { running: true, frame: 2 });
  assert.ok(Math.abs(antler.spring.value) > 0.02, 'a footfall shows in the antlers');

  // an animal without live parts wipes the layer
  setParts(live, { key: 'plain', parts: [], masks: mount.masks });
  assert.equal(live.bitmap.tags.reduce((sum, tag) => sum + tag, 0), 0);
});
