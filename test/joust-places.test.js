import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BODY_GENES,
  LANCE,
  LAB_KEYS,
  PX,
  SPECIES_KEYS,
  breed,
  geom,
  spiralShell,
  starter,
  stats,
} from '../public/shared/joust-model.js';
import {
  ELEPHANT_TRUNK,
  PLACES,
  SHOW,
  TUCKED_EARS,
  leanClearOf,
  riderSpace,
  shownFeatures,
  shownSize,
  winnerOf,
} from '../public/games/joust-art/places.js';
import {
  KNIGHT_SCALE,
  RIG_CANVAS,
  RIG_ORDER,
  SEAT_HEIGHT,
  handHeight,
  knightScale,
  rigOf,
  rigScale,
} from '../public/games/joust-art/rig.js';
import { handOf } from '../public/games/joust-art/knight.js';
import { LANCE_CARRY, LANCE_CARRY_LEAST, carryAngle, lanceAngle } from '../public/games/joust.ui.js';

/** A starting animal with some genes changed. */
const mutant = (key, genes) => ({ ...starter(key), ...genes });
const FEATURES = Object.keys(SHOW);

/** A few hundred bred animals, lab blood included. */
function bredHerd() {
  let herd = [...SPECIES_KEYS, ...LAB_KEYS].map(starter);
  const all = [...herd];
  for (let generation = 2; generation <= 6; generation++) {
    herd = herd.map((genome, i) => breed(genome, herd[(i + generation) % herd.length], generation * 100 + i));
    all.push(...herd);
  }
  return all;
}

test('places: a feature is not drawn below its threshold and never drawn as a stub', () => {
  for (const feature of FEATURES) {
    const { from, least } = SHOW[feature];
    assert.ok(least >= from, `${feature} is drawn at least as big as where it starts`);
    assert.equal(shownSize(feature, 0), 0);
    assert.equal(shownSize(feature, from - 0.01), 0, `${feature} just below its threshold`);
    assert.ok(shownSize(feature, from) >= least, `${feature} at its threshold has a size to be seen`);
    assert.equal(shownSize(feature, 1), 1, `a full ${feature} is drawn full`);
    // more gene never means a smaller picture
    for (let gene = 0; gene < 1; gene += 0.05) {
      assert.ok(shownSize(feature, gene + 0.05) >= shownSize(feature, gene), `${feature} grows with its gene`);
    }
  }
  // a short trunk is a snout; from an elephant's on it hangs, and is drawn long enough to see that
  assert.ok(shownSize('trunk', 0.25) <= ELEPHANT_TRUNK);
  assert.ok(shownSize('trunk', ELEPHANT_TRUNK + 0.01) >= 0.6);
});

test('places: the starting animals keep what they are known for', () => {
  const known = {
    goose: ['wing'],
    goat: ['horns', 'ears'],
    rhino: ['nose'],
    snail: ['shell'],
    tort: ['shell'],
    eleph: ['trunk', 'tusk', 'ears'],
    moose: ['antler'],
    hedge: ['spike'],
    croc: ['spike'],
    crab: ['claw'],
    bat: ['wing', 'ears'],
    rabbit: ['ears'],
    tapir: ['trunk'],
    chicken: ['wing'],
    ostrich: ['wing'],
    rgoat: ['horns'],
    jetpig: ['jet'],
    armtort: ['arm', 'shell'],
  };
  for (const [key, features] of Object.entries(known)) {
    const shown = shownFeatures(starter(key));
    for (const feature of features) assert.ok(shown[feature] > 0, `${key} shows its ${feature}`);
  }
  // full-size features are drawn at exactly their gene: the starters look as they did
  assert.equal(shownFeatures(starter('eleph')).trunk, 1);
  assert.equal(shownFeatures(starter('goat')).horns, 0.85);
  assert.ok(shownFeatures(starter('eleph')).elephant);
  assert.ok(!shownFeatures(starter('tapir')).elephant, "a tapir's snout does not hang");
  // a giraffe's knobs are small, and drawn at the least size horns have
  assert.equal(shownFeatures(starter('giraffe')).horns, SHOW.horns.least);
  // legs, wheels and springs
  assert.equal(shownFeatures(starter('rgoat')).under, 'wheels');
  assert.equal(shownFeatures(starter('pogobun')).under, 'springs');
  assert.equal(shownFeatures(starter('snail')).under, 'none');
  assert.equal(shownFeatures(starter('pig')).under, 'legs');
  assert.equal(shownFeatures(mutant('rgoat', { spring: 1 })).under, 'wheels', 'wheels come before springs');
});

test('places: one feature per place, the strongest gene first', () => {
  assert.equal(winnerOf(mutant('goat', { horns: 0.5, antler: 0.7 }), PLACES.headTop), 'antler');
  assert.equal(winnerOf(mutant('goat', { horns: 0.7, antler: 0.7 }), PLACES.headTop), 'horns', 'a tie: the first listed');
  assert.equal(winnerOf(mutant('goat', { horns: 0.1, antler: 0.1 }), PLACES.headTop), null);
  // a feature below its threshold does not take part
  assert.equal(winnerOf(mutant('goat', { horns: 0.21, antler: 0.3 }), PLACES.headTop), 'antler');

  const crowded = shownFeatures(
    mutant('moose', { horns: 0.6, antler: 0.9, shell: 0.8, wing: 0.5, spike: 0.7, claw: 0.4, arm: 0.9 }),
  );
  assert.ok(crowded.antler > 0 && crowded.horns === 0, 'head top: antlers, no horns');
  const horned = shownFeatures(mutant('goat', { horns: 0.8, antler: 0.7 }));
  assert.ok(horned.horns === 0.8 && horned.antler === 0, 'no second place on top of the head');
  assert.ok(crowded.shell > 0 && crowded.wing === 0 && crowded.spike === 0, 'back: the shell alone');
  assert.ok(crowded.arm > 0 && crowded.claw === 0, 'shoulder: the arm alone');

  // every place of every bred animal holds one feature at most
  for (const genome of bredHerd()) {
    const shown = shownFeatures(genome);
    for (const [place, wanting] of Object.entries(PLACES)) {
      const drawn = wanting.filter((feature) => shown[feature] > 0);
      // the second positions: a tusk beside an elephant's trunk, and tusk and nose horn beside each other
      const pair = drawn.slice().sort().join('+');
      const second = (pair === 'trunk+tusk' && shown.elephant) || pair === 'nose+tusk';
      assert.ok(drawn.length <= 1 || second, `${genome.name}: ${place} holds ${drawn.join(' and ')}`);
    }
    for (const feature of FEATURES) {
      const least = feature === 'ears' ? Math.min(SHOW.ears.least, TUCKED_EARS) : SHOW[feature].least;
      assert.ok(shown[feature] === 0 || shown[feature] >= least, `${genome.name}: a stub of ${feature}`);
    }
  }
});

test('places: the second positions', () => {
  // ears next to horns are tucked; alone they are as long as the gene says
  assert.equal(shownFeatures(starter('rabbit')).ears, 1);
  assert.equal(shownFeatures(mutant('rabbit', { horns: 0.5 })).ears, TUCKED_EARS);
  // a tusk stays beside an elephant's trunk and beside a nose horn; a trunk that loses the face goes
  assert.ok(shownFeatures(starter('eleph')).tusk > 0);
  const horned = shownFeatures(mutant('rhino', { tusk: 0.6, trunk: 0.5 }));
  assert.ok(horned.nose > 0 && horned.tusk > 0 && horned.trunk === 0);
  assert.ok(!horned.elephant, 'no elephant head without the trunk');
  const tusked = shownFeatures(mutant('pig', { tusk: 0.8, nose: 0.4 }));
  assert.ok(tusked.tusk === 0.8 && tusked.nose > 0, 'and a nose horn beside a tusk');
  const snouted = shownFeatures(mutant('tapir', { trunk: 0.38, tusk: 0.3, nose: 0.3 }));
  assert.ok(snouted.trunk > 0 && snouted.tusk === 0 && snouted.nose === 0, 'a snout has the face alone');
  assert.equal(shownFeatures(mutant('eleph', { nose: 0.5 })).nose, 0, 'no horn on a trunk');
  // under a booster a tail on top of the rump goes, a hanging one stays
  assert.equal(shownFeatures(starter('jetpig')).tail, 'none');
  assert.equal(shownFeatures(mutant('eleph', { jet: 1 })).tail, 'long');
  assert.equal(shownFeatures(starter('pig')).tail, 'curl');
  // the antenna needs a free head
  assert.ok(shownFeatures(starter('armtort')).antenna);
  assert.ok(!shownFeatures(starter('rgoat')).antenna, 'horns are in the way');
  assert.ok(!shownFeatures(starter('pogobun')).antenna, 'long ears are in the way');
  assert.ok(!shownFeatures(starter('tort')).antenna, 'not a machine');
});

test('places: breeding makes no stubs: a bred animal has a feature whole, as an ancestor had it, or not at all', () => {
  const founders = [...SPECIES_KEYS, ...LAB_KEYS].map(starter);
  for (const genome of bredHerd()) {
    const shown = shownFeatures(genome);
    for (const feature of FEATURES) {
      const size = genome[feature];
      if (shown[feature] > 0) assert.ok(size > 0, `${genome.name}: ${feature} from nothing`);
      if (size === 0) continue;
      // the size of a founder, or of a mutation (never small)
      const inherited = founders.some((founder) => founder[feature] === size);
      assert.ok(inherited || size >= 0.5, `${genome.name} has ${size} of ${feature}`);
    }
  }
  // what is written down small on purpose is still not drawn
  assert.equal(shownFeatures(mutant('zebra', { horns: 0.15 })).horns, 0);
  assert.equal(shownFeatures(mutant('eleph', { horns: 0.2 })).horns, 0);
});

test('places: the knight sits on top of a spiral shell, and that shell is always drawn', () => {
  const snail = starter('snail');
  const spiral = spiralShell(snail);
  const { seatX, seatY } = geom(snail);
  assert.ok(spiral);
  assert.equal(seatX, spiral.x, 'over the middle of the shell');
  assert.ok(seatY > spiral.y + spiral.radius - 2 && seatY <= spiral.y + spiral.radius, 'on its top');
  assert.ok(spiral.y - spiral.radius >= 0, 'the shell stands on the ground');
  assert.ok(stats(snail).h < stats(starter('goose')).h, 'still a low seat');
  // the shell under the saddle has the back, whatever else wants it
  const winged = mutant('snail', { shell: 0.3, wing: 0.9 });
  assert.ok(shownFeatures(winged).shell >= SHOW.shell.least && shownFeatures(winged).wing === 0);
  // a spiral too small to sit on is not there: not in the model, and not kept in the picture
  const bare = mutant('snail', { shell: 0.2 });
  assert.equal(spiralShell(bare), null);
  assert.equal(shownFeatures(bare).shell, 0);
  assert.ok(geom(bare).seatY < 8, 'the knight is back on the slug');
  // a crab with a shell carries a spiral too; a tortoise has a dome and its seat is where it was
  assert.ok(spiralShell(mutant('crab', { shell: 0.6 })));
  assert.equal(spiralShell(starter('tort')), null);
  for (const key of [...SPECIES_KEYS, ...LAB_KEYS]) {
    const genome = starter(key);
    const bred = spiralShell(genome);
    if (!bred) assert.ok(geom(genome).seatX === -1 + genome.shell * 5, key);
  }
});

test('places: what shows depends on the genes alone, and no body gene is forgotten', () => {
  const genome = breed(starter('goat'), starter('jetpig'), 7);
  assert.deepEqual(shownFeatures(genome), shownFeatures({ ...genome, name: 'Other', gen: 9 }));
  // every gene that is a feature is a gene of the model
  for (const feature of FEATURES) assert.equal(typeof starter('goose')[feature], 'number', feature);
  assert.ok(FEATURES.filter((feature) => BODY_GENES.includes(feature)).length >= 10);
});

test('places: the knight has his own space, and what stands on the head leans clear of it', () => {
  for (const key of [...SPECIES_KEYS, ...LAB_KEYS]) {
    const genome = starter(key);
    const { seatX, seatY } = geom(genome);
    const space = riderSpace(genome);
    assert.ok(space.back < seatX && seatX < space.front, key);
    assert.equal(space.bottom, seatY);
    assert.ok(space.top > seatY + 15 * knightScale(genome), `${key}: room for the knight`);
  }
  const space = { front: 10 };
  assert.equal(leanClearOf(20, 4, space), 4, 'far in front of the knight: as it likes');
  assert.equal(leanClearOf(12, 4, space), 2, 'close: only up to his space');
  assert.equal(leanClearOf(8, 4, space), 0, 'beside him: straight up');
  assert.equal(leanClearOf(20, 0, space), 0);
});

test('rig: the knight is as big as his mount can carry', () => {
  const scale = (key) => knightScale(starter(key));
  for (const key of [...SPECIES_KEYS, ...LAB_KEYS]) {
    assert.ok(scale(key) >= KNIGHT_SCALE.least && scale(key) <= KNIGHT_SCALE.most, key);
  }
  for (const genome of bredHerd()) {
    const size = knightScale(genome);
    assert.ok(size >= KNIGHT_SCALE.least && size <= KNIGHT_SCALE.most, genome.name);
    assert.equal(size, knightScale({ ...genome, name: 'Other', gen: 9 }), 'the shape alone decides');
  }
  assert.equal(scale('eleph'), KNIGHT_SCALE.most);
  assert.equal(scale('giraffe'), KNIGHT_SCALE.most);
  for (const small of ['frog', 'hedge', 'rabbit', 'bat']) {
    assert.ok(scale(small) < KNIGHT_SCALE.least + 0.1, `${small} carries a tiny knight`);
  }
  assert.ok(scale('pig') > scale('rabbit') && scale('pig') < scale('eleph'));
  // more leg or more body never means a smaller knight
  assert.ok(knightScale(mutant('pig', { legs: 0.9 })) >= scale('pig'));
  assert.ok(knightScale(mutant('rabbit', { bulk: 1, len: 1 })) > scale('rabbit'));
});

test('rig: saddle, knight and lance sit where the duel has them, at the size of the knight', () => {
  assert.deepEqual(RIG_ORDER.slice().sort(), Object.keys(RIG_CANVAS).sort());
  assert.ok(RIG_ORDER.indexOf('lance') < RIG_ORDER.indexOf('mount'), 'the lance passes behind the mount');
  assert.equal(RIG_ORDER.at(-1), 'grip', 'the hand and the near end of the lance lie over the knight');
  assert.ok(RIG_ORDER.indexOf('live') === RIG_ORDER.indexOf('mount') + 1, 'live parts lie on the mount');
  assert.ok(!RIG_ORDER.includes('banner'), 'no banner pole: the pennant is part of the lance');

  for (const key of SPECIES_KEYS) {
    const genome = starter(key);
    const { seatX, seatY } = geom(genome);
    const rig = rigOf(genome);
    const scales = rigScale(genome);
    const knight = knightScale(genome);
    assert.deepEqual(scales.mount, [1, 1]);
    assert.deepEqual(scales.live, [1, 1]);
    assert.deepEqual(scales.rider, [knight, knight]);
    assert.deepEqual(scales.saddle, scales.rider, 'the saddle fits the knight');
    assert.equal(scales.lance[0], 1, 'the lance keeps the length the duel gives it');
    assert.ok(scales.lance[1] >= knight && scales.lance[1] <= KNIGHT_SCALE.most, 'thin, but to be seen');
    assert.deepEqual(rig.mount, [0, 0]);
    assert.deepEqual(rig.live, rig.mount);
    assert.deepEqual(rig.saddle, [seatX, seatY]);
    assert.equal(rig.rider[0], seatX);
    assert.ok(Math.abs(rig.rider[1] - (seatY + SEAT_HEIGHT * PX * knight)) < 1e-9, key);
    // the grip of the lance is in his hand, and the hand drawn over it is in the same place
    const [handX, handY] = handOf('up');
    assert.ok(Math.abs(rig.lance[0] - (seatX + handX * knight)) < 1e-9, key);
    assert.ok(Math.abs(rig.lance[1] - (rig.rider[1] + handY * knight)) < 1e-9, key);
    assert.deepEqual(rig.grip, rig.lance);
    assert.deepEqual(scales.grip, scales.lance);
    assert.ok(Math.abs(handHeight(genome) - rig.lance[1] / PX) < 1e-9);
    // the duel may hold the knight higher (a hop is added by the stage, a fall is drawn without the rig)
    const lifted = rigOf(genome, seatY / PX + SEAT_HEIGHT + 1);
    assert.ok(Math.abs(lifted.rider[1] - rig.rider[1] - PX * knight) < 1e-9);
    assert.ok(Math.abs(lifted.lance[1] - rig.lance[1] - PX * knight) < 1e-9, 'the lance goes up with him');
    assert.deepEqual(lifted.saddle, rig.saddle);
  }
});

test('lance: carried as upright as the lane allows, its tip never above the lane', () => {
  assert.equal(carryAngle(3, 100), LANCE_CARRY, 'room enough: upright');
  assert.equal(carryAngle(3, 3), LANCE_CARRY_LEAST, 'no room at all: still carried, not couched');
  for (let hand = 1; hand <= 8; hand += 0.5) {
    for (let room = hand; room <= 20; room += 0.25) {
      const angle = carryAngle(hand, room);
      assert.ok(angle >= LANCE_CARRY_LEAST && angle <= LANCE_CARRY);
      assert.ok(angle >= carryAngle(hand, room - 0.25), 'more room never lowers it');
      // the tip: from the grip, the reach of the lance (a little over LANCE with the steel point)
      const tip = hand + Math.sin((angle * Math.PI) / 180) * (LANCE + 0.5);
      if (angle > LANCE_CARRY_LEAST) assert.ok(tip <= room + 1e-9, `hand ${hand}, room ${room}`);
    }
  }
});

test('lance: carried upright until it is couched, at the aim once it is, and an arm that is tired wobbles', () => {
  const still = { c: 0, down: false, auto: false, touched: false, setFor: -500 };
  const set = { c: 1, down: true, auto: false, touched: true, setFor: 100 };
  assert.ok(LANCE_CARRY > 60 && LANCE_CARRY < 90, 'upright, tipped forward');
  for (const aim of [-14, 0, 14]) {
    assert.equal(lanceAngle(aim, still, 0), LANCE_CARRY, 'waiting');
    assert.equal(lanceAngle(aim, set, 0), aim, 'down when it is couched');
    // it only ever comes down while it is being lowered
    for (let c = 0; c < 1; c += 0.02) {
      const now = lanceAngle(aim, { ...still, c }, 0);
      assert.ok(lanceAngle(aim, { ...still, c: c + 0.02 }, 0) <= now + 1e-9);
    }
    // held too long, the tip starts to wander
    const tired = [0, 40, 80, 120, 160].map((now) => lanceAngle(aim, { ...set, setFor: 2400 }, now));
    assert.ok(Math.max(...tired) - Math.min(...tired) > 1);
    assert.ok(tired.every((angle) => Math.abs(angle - aim) < 8));
  }
});
