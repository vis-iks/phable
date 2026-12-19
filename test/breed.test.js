import test from 'node:test';
import assert from 'node:assert/strict';
import { rng } from '../src/engine/rng.js';
import { DNA_LENGTH, decodeDna } from '../public/shared/joust-genes.js';
import { SPECIES_KEYS, bionic, cleanGenome, starter } from '../public/shared/joust-model.js';
import { ICON_KEYS } from '../public/games/joust-art/icons.js';
import {
  DECK_SIZE,
  HAND_SIZE,
  LAB_GENERATION,
  MAX_LINEAGE,
  beginRun,
  breedStep,
  dealDeck,
  deckMix,
  deckOf,
  decodeShare,
  encodeShare,
  inheritance,
  loadRun,
  looksOf,
  profile,
  redeal,
  saveRun,
  startHand,
  traitsOf,
} from '../public/breed/logic.js';

/** A run that picks a random partner from every deck, for so many generations. */
function randomRun(seed, generations) {
  const R = rng(seed);
  let run = beginRun(seed, R.pick(startHand(seed)));
  for (let i = 1; i < generations; i++) run = breedStep(run, R.pick(deckOf(run)).genome);
  return run;
}

test('breed page: a hand of different starting animals', () => {
  for (let seed = 1; seed <= 50; seed++) {
    const hand = startHand(seed);
    assert.equal(hand.length, HAND_SIZE);
    assert.equal(new Set(hand.map((animal) => animal.name)).size, HAND_SIZE);
    for (const animal of hand) {
      assert.equal(animal.gen, 1);
      assert.equal(bionic(animal), 0, 'nobody starts on a lab escapee');
    }
  }
  assert.notDeepEqual(
    startHand(1).map((animal) => animal.name),
    startHand(2).map((animal) => animal.name),
  );
});

test('breed page: every deck is full, valid and the same for the same seed', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const mine = starter(SPECIES_KEYS[seed % SPECIES_KEYS.length]);
    for (const generation of [1, 2, 3, 4, 6, 12, 99]) {
      const deck = dealDeck(mine, generation, seed);
      assert.equal(deck.length, DECK_SIZE, `generation ${generation}`);
      for (const { genome, kind, line } of deck) {
        assert.ok(decodeDna(genome.dna), `${genome.name} has dna`);
        assert.deepEqual(cleanGenome(genome), { ...genome, gen: cleanGenome(genome).gen });
        assert.ok(['plain', 'wild', 'bred', 'lab'].includes(kind));
        assert.ok(line.length > 8 && line.length < 60, line);
        assert.ok(!line.includes('undefined'), line);
      }
      assert.deepEqual(dealDeck(mine, generation, seed), deck);
    }
  }
});

test('breed page: later generations get more exotic partners', () => {
  /** How many partners of 30 decks of a generation are of these kinds. */
  const count = (generation, kinds) => {
    let n = 0;
    for (let seed = 1; seed <= 30; seed++) {
      n += dealDeck(starter('goose'), generation, seed).filter(({ kind }) => kinds.includes(kind)).length;
    }
    return n;
  };
  const exotic = [1, 2, 3, 4, 6].map((generation) => count(generation, ['wild', 'bred', 'lab']));
  for (let i = 1; i < exotic.length; i++) assert.ok(exotic[i] >= exotic[i - 1], exotic.join(' '));
  assert.ok(exotic[4] > exotic[0]);
  // bred animals (two recessive features and a rare coat) from generation 3, lab escapees from 4, two from 6
  assert.equal(count(2, ['bred', 'lab']), 0);
  assert.ok(count(3, ['bred']) > 0);
  assert.equal(count(LAB_GENERATION - 1, ['lab']), 0);
  assert.equal(count(LAB_GENERATION, ['lab']), 30);
  assert.equal(count(6, ['lab']), 60);
  // there is always an ordinary animal in the deck, and the lab animals are the only ones with machine parts
  for (const generation of [1, 5, 50]) {
    assert.ok(deckMix(generation).plain >= 1);
    for (const { genome, kind } of dealDeck(starter('pig'), generation, 7)) {
      assert.equal(bionic(genome) > 0, kind === 'lab', `${genome.name} in generation ${generation}`);
    }
  }
  // the bred ones show recessive features with both copies
  const shows = (genome) => ['wing', 'shell', 'trunk', 'spike'].filter((key) => genome[key] > 0).length;
  const bred = dealDeck(starter('goose'), 5, 3).filter(({ kind }) => kind === 'bred');
  assert.ok(bred.every(({ genome }) => shows(genome) >= 1));
});

test('breed page: a deck that ran dry is dealt again, never a dead end', () => {
  let run = beginRun(5, starter('frog'));
  const names = new Set();
  for (let i = 0; i < 25; i++) {
    const deck = deckOf(run);
    assert.equal(deck.length, DECK_SIZE);
    assert.deepEqual(deckOf(run), deck, 'the deck on the table stays until the run moves on');
    names.add(deck.map(({ genome }) => genome.name).join());
    run = redeal(run);
    assert.equal(run.deals, i + 1);
    assert.equal(run.generation, 1);
  }
  assert.ok(names.size > 20, 'fresh faces every time');
});

test('breed page: every breeding step gives a valid child, and the lineage grows', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const R = rng(seed * 7);
    let run = beginRun(seed, R.pick(startHand(seed)));
    assert.equal(run.lineage.length, 1);
    for (let generation = 2; generation <= 14; generation++) {
      const before = run;
      const partner = R.pick(deckOf(run)).genome;
      run = breedStep(run, partner);
      const child = run.mine;
      assert.equal(run.generation, generation);
      assert.equal(child.gen, generation);
      assert.equal(run.deals, 0);
      assert.equal(child.dna.length, DNA_LENGTH);
      assert.deepEqual(cleanGenome(child), child, 'what shows follows from the dna');
      assert.match(child.name, /^[A-Za-z]{2,9}$/);
      assert.equal(run.lineage.length, generation);
      assert.deepEqual(run.lineage.at(-1), { animal: child, partner });
      assert.deepEqual(run.lineage.slice(0, -1), before.lineage);
      assert.deepEqual(breedStep(before, partner), run, 'same run and partner, same child');
    }
  }
});

test('breed page: a long run keeps counting and drops the oldest ancestors', () => {
  let run = beginRun(3, starter('goat'));
  for (let i = 0; i < 130; i++) run = breedStep(run, deckOf(run)[i % DECK_SIZE].genome);
  assert.equal(run.generation, 99);
  assert.equal(run.lineage.length, MAX_LINEAGE);
  assert.deepEqual(loadRun(JSON.parse(JSON.stringify(saveRun(run)))), run);
});

test('breed page: what a child shows, and from whom', () => {
  let mutations = 0;
  let fromEach = 0;
  for (let seed = 1; seed <= 80; seed++) {
    const run = randomRun(seed, 6);
    const [{ animal: parent }, { animal: child, partner }] = run.lineage.slice(-2);
    const { traits, mutation } = inheritance(parent, partner, child);
    assert.deepEqual(
      traits.map(({ from, ...trait }) => trait),
      looksOf(child),
    );
    for (const trait of traits) {
      assert.ok(['a', 'b', 'both', 'new'].includes(trait.from));
      assert.ok(trait.label && !trait.label.includes('undefined'));
      if (trait.icon) assert.ok(ICON_KEYS.includes(trait.icon), `an icon for ${trait.icon}`);
      else assert.match(trait.colour, /^#[0-9a-f]{6}$/);
      // a trait from one parent alone is one that parent has a copy of
      if (trait.kind === 'feature' && (trait.from === 'a' || trait.from === 'b')) {
        const giver = decodeDna((trait.from === 'a' ? parent : partner).dna);
        assert.ok(giver[trait.key].some((copy) => copy > 0), `${trait.label} from ${trait.from}`);
      }
    }
    if (traits.some((trait) => trait.from === 'new')) assert.ok(mutation);
    if (mutation) {
      mutations++;
      assert.ok(mutation.label && !mutation.label.includes('undefined'));
    }
    if (traits.some((trait) => trait.from === 'a') && traits.some((trait) => trait.from === 'b')) fromEach++;
  }
  assert.ok(mutations > 2 && mutations < 30, `${mutations} mutations in 80 children`);
  assert.ok(fromEach > 20, 'most children have something from each parent');

  // goose and goat: the horns are the goat's, the beak-coloured second colour is somebody's, wings stay hidden
  const child = breedStep(beginRun(1, starter('goose')), starter('goat')).mine;
  const { traits } = inheritance(starter('goose'), starter('goat'), child);
  assert.equal(traits.find((trait) => trait.key === 'horns')?.from, 'b');
  assert.equal(
    traits.find((trait) => trait.key === 'wing'),
    undefined,
  );
});

test('breed page: every feature a starting animal or a lab escapee shows has an icon and a word', () => {
  for (let seed = 1; seed <= 30; seed++) {
    for (const generation of [1, 4, 8]) {
      for (const { genome } of dealDeck(starter('goose'), generation, seed)) {
        for (const trait of traitsOf(genome)) {
          if (trait.icon) assert.ok(ICON_KEYS.includes(trait.icon), `an icon for ${trait.icon}`);
          assert.ok(trait.label);
        }
      }
    }
  }
  assert.deepEqual(
    traitsOf(starter('goose')).map((trait) => trait.label),
    ['wings', 'white', 'orange'],
  );
});

test('breed page: a dating profile is a short line about the animal', () => {
  const lines = new Set();
  for (let seed = 1; seed <= 200; seed++) {
    const R = rng(seed);
    const animal = starter(R.pick(SPECIES_KEYS));
    const line = profile(animal, 'plain', R);
    assert.ok(line.length > 8 && line.length < 60, line);
    assert.ok(!/undefined|NaN/.test(line), line);
    lines.add(line);
  }
  assert.ok(lines.size > 60, 'plenty of different lines');
});

test('breed page: a share link carries an animal there and back, and garbage is turned away', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const run = randomRun(seed, 1 + (seed % 9));
    const hash = encodeShare(run.mine, run.generation);
    assert.match(hash, /^[A-Za-z]+\.\d+\.[0-9a-z]+$/);
    assert.deepEqual(decodeShare(hash), { animal: run.mine, generation: run.generation });
    assert.deepEqual(decodeShare('#' + hash), { animal: run.mine, generation: run.generation });
  }
  const good = encodeShare(starter('goat'), 3);
  const dna = starter('goat').dna;
  const garbage = [
    '',
    '#',
    'hello',
    null,
    undefined,
    42,
    {},
    'Goat.3',
    `Goat.3.${dna}.extra`,
    `Goat.3.${dna.slice(1)}`,
    `Goat.3.${dna.slice(0, -1)}!`,
    `Goat.3.${'z'.repeat(DNA_LENGTH)}`,
    `Goat.0.${dna}`,
    `Goat.100.${dna}`,
    `Goat.1e1.${dna}`,
    `Goat.x.${dna}`,
    `.3.${dna}`,
    `<b>.3.${dna}`,
    `Goatgoatgoat.3.${dna}`,
    good.toUpperCase(),
    `${good}%20`,
  ];
  for (const hash of garbage) assert.equal(decodeShare(hash), null, String(hash));
  // the dna is the truth: a link cannot claim looks its dna does not give
  assert.deepEqual(decodeShare(good)?.animal, { ...starter('goat'), gen: 3 });
});

test('breed page: a saved run comes back as it was, and broken data starts afresh', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const run = redeal(randomRun(seed, 1 + (seed % 8)));
    const saved = JSON.parse(JSON.stringify(saveRun(run)));
    assert.deepEqual(loadRun(saved), run);
    assert.deepEqual(deckOf(loadRun(saved)), deckOf(run), 'and deals the same deck');
  }
  const saved = saveRun(randomRun(9, 4));
  const broken = [
    null,
    undefined,
    'run',
    [],
    {},
    { ...saved, v: 2 },
    { ...saved, lineage: [] },
    { ...saved, lineage: 'x' },
    { ...saved, lineage: [null] },
    { ...saved, lineage: [[['Goat', 1, 'nope'], null]] },
    { ...saved, lineage: [...saved.lineage.slice(0, -1), [saved.lineage.at(-1)[0], ['Bad!', 1, 'x']]] },
    { ...saved, seed: 'x' },
    { ...saved, seed: -1 },
    { ...saved, deals: 1.5 },
    { ...saved, generation: saved.generation + 1 },
  ];
  for (const data of broken) assert.equal(loadRun(data), null, JSON.stringify(data)?.slice(0, 60));
});
