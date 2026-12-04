import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BODY_GENES,
  LAB_KEYS,
  PX,
  SHOULDER,
  SPECIES_KEYS,
  breed,
  geom,
  starter,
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
  RIG_SCALE,
  SEAT_HEIGHT,
  rigOf,
} from '../public/games/joust-art/rig.js';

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
  // a giraffe's knobs are below the threshold
  assert.equal(shownFeatures(starter('giraffe')).horns, 0);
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
  assert.ok(crowded.shell > 0 && crowded.wing === 0 && crowded.spike === 0, 'back: the shell alone');
  assert.ok(crowded.arm > 0 && crowded.claw === 0, 'shoulder: the arm alone');

  // every place of every bred animal holds one feature at most
  for (const genome of bredHerd()) {
    const shown = shownFeatures(genome);
    for (const [place, wanting] of Object.entries(PLACES)) {
      const drawn = wanting.filter((feature) => shown[feature] > 0);
      const elephantTusk = place === 'face' && shown.elephant && drawn.length === 2 && drawn.includes('tusk');
      assert.ok(drawn.length <= 1 || elephantTusk, `${genome.name}: ${place} holds ${drawn.join(' and ')}`);
    }
    for (const feature of FEATURES) {
      assert.ok(shown[feature] === 0 || shown[feature] >= Math.min(SHOW[feature].least, TUCKED_EARS));
    }
  }
});

test('places: the second positions', () => {
  // ears next to horns are tucked; alone they are as long as the gene says
  assert.equal(shownFeatures(starter('rabbit')).ears, 1);
  assert.equal(shownFeatures(mutant('rabbit', { horns: 0.5 })).ears, TUCKED_EARS);
  // a tusk stays beside an elephant's trunk, and goes when a nose horn has the face
  assert.ok(shownFeatures(starter('eleph')).tusk > 0);
  const horned = shownFeatures(mutant('rhino', { tusk: 0.6, trunk: 0.5 }));
  assert.ok(horned.nose > 0 && horned.tusk === 0 && horned.trunk === 0);
  assert.ok(!horned.elephant, 'no elephant head without the trunk');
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
    assert.ok(space.top > seatY + 15 * KNIGHT_SCALE, `${key}: room for the knight`);
  }
  const space = { front: 10 };
  assert.equal(leanClearOf(20, 4, space), 4, 'far in front of the knight: as it likes');
  assert.equal(leanClearOf(12, 4, space), 2, 'close: only up to his space');
  assert.equal(leanClearOf(8, 4, space), 0, 'beside him: straight up');
  assert.equal(leanClearOf(20, 0, space), 0);
});

test('rig: saddle, knight, lance and banner sit where the duel has them, the knight drawn smaller', () => {
  assert.deepEqual(RIG_ORDER.slice().sort(), Object.keys(RIG_CANVAS).sort());
  assert.ok(RIG_ORDER.indexOf('lance') < RIG_ORDER.indexOf('mount'), 'the lance passes behind the mount');
  assert.ok(RIG_ORDER.indexOf('live') === RIG_ORDER.indexOf('mount') + 1, 'live parts lie on the mount');
  assert.ok(RIG_ORDER.indexOf('banner') < RIG_ORDER.indexOf('rider'), 'the banner stands behind the knight');
  assert.deepEqual(RIG_SCALE.mount, [1, 1]);
  assert.equal(RIG_SCALE.lance[0], 1, 'the lance keeps the length the duel gives it');
  assert.ok(KNIGHT_SCALE < 1 && RIG_SCALE.rider[0] === KNIGHT_SCALE);

  for (const key of SPECIES_KEYS) {
    const genome = starter(key);
    const { seatX, seatY } = geom(genome);
    const rig = rigOf(genome);
    assert.deepEqual(rig.mount, [0, 0]);
    assert.deepEqual(rig.live, rig.mount);
    assert.deepEqual(rig.saddle, [seatX, seatY]);
    assert.equal(rig.rider[0], seatX);
    assert.ok(Math.abs(rig.rider[1] - (seatY + SEAT_HEIGHT * PX * KNIGHT_SCALE)) < 1e-9, key);
    assert.ok(Math.abs(rig.lance[1] - (seatY + SHOULDER * PX * KNIGHT_SCALE)) < 1e-9, key);
    assert.ok(rig.banner[0] < rig.rider[0] && rig.banner[1] < rig.rider[1], 'behind and below his middle');
    // the duel may hold the knight higher (a hop is added by the stage, a fall is drawn without the rig)
    const lifted = rigOf(genome, seatY / PX + SEAT_HEIGHT + 1);
    assert.ok(Math.abs(lifted.rider[1] - rig.rider[1] - PX * KNIGHT_SCALE) < 1e-9);
    assert.deepEqual(lifted.saddle, rig.saddle);
  }
});
