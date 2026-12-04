import test from 'node:test';
import assert from 'node:assert/strict';
import joust, { JOUST } from '../src/games/joust.js';
import { computeLayout } from '../src/layout.js';
import { survey } from '../tools/joust-sim.mjs';
import {
  resolveDuel,
  pairings,
  duelPoints,
  breed,
  starter,
  cleanGenome,
  stats,
  geom,
  options,
  chosen,
  blendName,
  kitOf,
  runX,
  canBuy,
  cleanLook,
  parseLook,
  bars,
  wildPartners,
  RARE_TRAITS,
  showsTrait,
  bionic,
  GENES,
  BIONIC_GENES,
  PARTS,
  SPECIES,
  SPECIES_KEYS,
  carriedBy,
  LAB,
  LAB_KEYS,
  LAB_ROUND,
  PX,
  GEAR,
  COINS,
  LOOK,
  LOOK_KEYS,
} from '../public/shared/joust-model.js';
import {
  COAT_COLOURS,
  SECOND_COLOURS,
  DOMINANCE,
  DNA_LENGTH,
  FEATURE_GENES as FEATURES,
  decodeDna,
  express,
} from '../public/shared/joust-genes.js';
import { carriedChips } from '../public/games/joust.ui.js';
import { DEMO_PAIRS, inheritanceDemo } from '../public/games/joust-art/sheet.js';
import { rng } from '../src/engine/rng.js';

/** Server time advances by this much per tick in these tests, ms. */
const TICK_MS = 50;

/** A room as the engine sees it: n phones in a row, and a clock the test turns by hand. */
function table(n) {
  let time = 9_000_000;
  const players = Array.from({ length: n }, (_, i) => ({
    id: 'p' + i,
    name: 'P' + i,
    color: '#abcdef',
    n: i,
  }));
  const slots = players.map((p) => p.id);
  const sizes = Object.fromEntries(players.map((p) => [p.id, { w: 65, h: 140 }]));
  const layout = computeLayout({ cols: n, rows: 1, slots, sizes, gap: 10 });
  return {
    mode: 'phones',
    world: layout.world,
    views: layout.views,
    layout: { cols: n, rows: 1 },
    slots,
    players,
    data: {},
    state: null,
    stopped: false,
    stopGame() {
      this.stopped = true;
    },
    now: () => time,
    advance(ms) {
      time += ms;
    },
  };
}

/** Let one tick of server time pass. */
function step(room, ms = TICK_MS) {
  room.advance(ms);
  joust.tick(room);
}

/** Run the game until it is in `phase` (or `max` ms have passed). Returns whether it got there. */
function until(room, phase, max = 90000) {
  for (let i = 0; i < max / TICK_MS && room.state.phase !== phase; i++) step(room);
  return room.state.phase === phase;
}

/** Whether a mount shows a feature. */
const has = (genome, gene) => genome[gene] > 0;
/** The labels of what a mount carries hidden. */
const carriedLabels = (genome) => carriedBy(genome).map((trait) => trait.label);
/** Children of two mounts, one per seed. */
const litter = (a, b, count, firstSeed = 1) =>
  Array.from({ length: count }, (_, i) => breed(a, b, firstSeed + i));

test('joust inheritance: starting animals and lab escapees are purebred, and a child is deterministic and named after both parents', () => {
  for (const key of [...SPECIES_KEYS, ...LAB_KEYS]) {
    const genome = starter(key);
    const alleles = decodeDna(genome.dna);
    assert.equal(genome.dna.length, DNA_LENGTH);
    for (const [gene, [first, second]] of Object.entries(alleles))
      assert.equal(first, second, `${key}: ${gene}`);
    assert.deepEqual(carriedBy(genome), [], `${key} carries nothing hidden`);
    // what shows is exactly what the dna says, and what the species was written down as
    assert.deepEqual(cleanGenome(genome), genome);
    assert.deepEqual({ ...express(alleles), name: genome.name }, { ...(SPECIES[key] || LAB[key]) });
  }

  const goose = starter('goose');
  const goat = starter('goat');
  const child = breed(goose, goat, 11);
  assert.deepEqual(child, breed(goose, goat, 11));
  assert.notDeepEqual(child, breed(goose, goat, 12));
  assert.equal(child.gen, 2);
  assert.equal(child.name, blendName('Goose', 'Goat'));
  assert.deepEqual(breed(child, starter('pig'), 3).gen, 3);

  // thirty generations stay sane, and small on the wire
  let descendant = goose;
  for (let i = 0; i < 30; i++)
    descendant = breed(descendant, starter(SPECIES_KEYS[i % SPECIES_KEYS.length]), i);
  assert.deepEqual(cleanGenome(descendant), descendant);
  assert.ok(descendant.name.length <= 9);
  assert.ok(geom(descendant).top < 67, 'fits the sprite');
  assert.match(descendant.c1, /^#[0-9a-f]{6}$/);
  assert.ok(JSON.stringify(descendant).length < 520, 'a mount stays small in the public state');
});

test('joust inheritance: a first cross shows the dominant traits and carries the recessive ones', () => {
  // a goose has wings (recessive), a white coat (recessive) and a beak (dominant); a goat has horns (dominant)
  const children = litter(starter('goose'), starter('goat'), 300);
  // the first cross is uniform: apart from the body shape, which varies a little, and the odd mutation,
  // the children are all alike
  const looks = (genome) =>
    JSON.stringify([FEATURES.map((gene) => genome[gene]), genome.head, genome.c1, carriedLabels(genome)]);
  const tally = new Map();
  for (const child of children) tally.set(looks(child), (tally.get(looks(child)) || 0) + 1);
  const [commonest, count] = [...tally].sort((a, b) => b[1] - a[1])[0];
  assert.ok(count > 240, `${count}/300 first crosses look the same`);
  const typical = children.find((child) => looks(child) === commonest);
  assert.equal(typical.horns, 0.85, 'the horns are whole: the size the goat had');
  assert.equal(typical.wing, 0, 'no wings');
  assert.ok(carriedLabels(typical).includes('wings'), 'but it carries them');
  assert.equal(typical.head, 'beak');
  assert.equal(typical.quad, 1);
  assert.equal(typical.c1, starter('goat').c1, 'silver over white, and no mix of the two');
  assert.ok(carriedLabels(typical).includes('muzzle head'));
  assert.ok(
    carriedBy(typical).some((trait) => trait.key === 'c1' && trait.label === 'white' && trait.colour),
  );

  // body shape blends: the legs are between the parents', near the middle (and a little toward the longer)
  for (const child of children) {
    assert.ok(child.legs >= 0.4 && child.legs <= 0.55, `legs ${child.legs}`);
    for (const gene of GENES) assert.ok(child[gene] >= 0 && child[gene] <= 1, gene);
  }

  // stripes and plain: plain shows, stripes ride along; black over brown
  const mule = breed(starter('zebra'), starter('moose'), 3);
  assert.equal(mule.coat, 'plain');
  assert.equal(mule.c1, starter('moose').c1);
  assert.ok(carriedLabels(mule).includes('stripes'));
  assert.equal(breed(starter('ostrich'), starter('moose'), 3).c1, starter('ostrich').c1);
});

test('joust inheritance: two carriers have the hidden trait back in about a quarter of their children', () => {
  const first = litter(starter('goose'), starter('goat'), 40, 500).filter(
    (child) => carriedLabels(child).includes('wings') && has(child, 'horns'),
  );
  let winged = 0;
  let hornless = 0;
  let white = 0;
  const count = 2000;
  for (let i = 0; i < count; i++) {
    const grandchild = breed(first[i % first.length], first[(i * 7 + 1) % first.length], i);
    if (has(grandchild, 'wing')) winged++;
    if (!has(grandchild, 'horns')) hornless++;
    if (grandchild.c1 === starter('goose').c1) white++;
    if (has(grandchild, 'wing')) assert.equal(grandchild.wing, 0.9, 'back whole, as the goose had them');
  }
  for (const [what, n] of Object.entries({ winged, hornless, white })) {
    assert.ok(n > count * 0.2 && n < count * 0.3, `${n}/${count} grandchildren are ${what}`);
  }

  // a purebred partner without the trait cannot bring it out, however many times you try
  for (const child of litter(first[0], starter('goat'), 200))
    assert.equal(child.wing, 0, 'wings from one copy');
});

test('joust inheritance: what a mount looks like follows from its dna, wherever the mount comes from', () => {
  const child = breed(starter('goose'), starter('goat'), 5);
  // a client that claims wings, a jet and another colour for the same dna gets the real animal back
  const forged = { ...child, wing: 1, jet: 1, horns: 0, c1: '#000000', head: 'jaw' };
  assert.deepEqual(cleanGenome(forged), child);
  // and its children are the children of the real animal
  assert.deepEqual(breed(forged, starter('pig'), 9), breed(child, starter('pig'), 9));

  // broken dna is not trusted either: the mount becomes a purebred of the looks it claims, made safe
  for (const dna of [
    undefined,
    7,
    '',
    'zz',
    child.dna.slice(1),
    child.dna + '0',
    child.dna.replace(/^../, 'ff'),
  ]) {
    const repaired = cleanGenome({ ...child, dna });
    assert.equal(decodeDna(dna), null);
    assert.deepEqual(carriedBy(repaired), [], 'a purebred');
    assert.equal(repaired.horns, child.horns);
    assert.deepEqual(cleanGenome(repaired), repaired);
  }
  const outOfRange = child.dna.slice(0, -1) + 'z';
  assert.equal(decodeDna(outOfRange), null, 'a colour that does not exist');

  const junk = cleanGenome({
    legs: 9,
    neck: 'x',
    head: 'dragon',
    c1: 'red',
    c2: '#3e3555',
    name: 'A'.repeat(40),
  });
  assert.equal(junk.legs, 1);
  assert.equal(junk.neck, 0);
  assert.equal(junk.head, 'beak');
  assert.ok(Object.values(COAT_COLOURS).includes(junk.c1), 'a coat colour from the palette');
  assert.equal(junk.c2, SECOND_COLOURS.dark, 'the nearest named colour');
  assert.equal(junk.name.length, 9);
  assert.equal(junk.gen, 1);
  assert.equal(junk.dna.length, DNA_LENGTH);

  // the duel reads only what shows: a hidden copy changes nothing
  const carrier = litter(starter('tort'), starter('pig'), 50).find((genome) =>
    carriedLabels(genome).includes('shell'),
  );
  assert.equal(carrier.shell, 0);
  assert.equal(stats(carrier).armour, 0);
});

test('joust inheritance: the fitting room shows what a mount carries as chips, cut to the room there is; the demonstration row is clean', () => {
  assert.deepEqual(carriedChips(starter('goose')), { chips: [], more: 0 });
  const child = breed(starter('goose'), starter('zebra'), 3);
  // an icon per hidden feature, coat and part, features first, and the hidden colours last, as dots
  const all = carriedChips(child);
  assert.deepEqual(
    all.chips.slice(0, 2).map((chip) => chip.icon),
    ['wing', 'stripe'],
  );
  assert.equal(all.more, 0);
  assert.deepEqual(all.chips.at(-1), { colour: SECOND_COLOURS.orange, label: 'orange' });
  assert.ok(all.chips.every((chip) => !!chip.icon !== !!chip.colour, 'an icon or a dot'));
  // what does not fit is counted
  const few = carriedChips(child, 2);
  assert.deepEqual(
    few.chips.map((chip) => chip.icon),
    ['wing', 'stripe'],
  );
  assert.equal(few.more, all.chips.length - 2);
  assert.deepEqual(carriedChips(child, 0), { chips: [], more: all.chips.length });

  for (const [a, b] of DEMO_PAIRS) {
    const { parents, first, second } = inheritanceDemo(a, b);
    const looks = (genome) => JSON.stringify({ ...genome, legs: 0, neck: 0, bulk: 0, len: 0, dna: '' });
    assert.deepEqual(parents.map(carriedBy), [[], []]);
    for (const child of first)
      assert.equal(looks(child), looks(first[0]), `${a} x ${b}: a uniform first cross`);
    assert.ok(new Set(second.map(looks)).size >= 5, `${a} x ${b}: the grandchildren differ`);
  }
});

test('joust inheritance: the dominance table covers every gene, part and colour once', () => {
  assert.deepEqual(
    [...DOMINANCE.dominant, ...DOMINANCE.recessive].sort(),
    [...FEATURES, ...BIONIC_GENES].sort(),
  );
  for (const gene of BIONIC_GENES) assert.ok(DOMINANCE.dominant.includes(gene), `${gene} spreads`);
  for (const gene of ['wing', 'shell', 'trunk']) assert.ok(DOMINANCE.recessive.includes(gene));
  for (const [part, values] of Object.entries(PARTS))
    assert.deepEqual([...DOMINANCE[part]].sort(), [...values].sort(), part);
  assert.equal(DOMINANCE.coat[0], 'plain');
  assert.equal(DOMINANCE.coat.at(-1), 'stripe');
  assert.equal(DOMINANCE.c1.at(-1), 'white');
  assert.ok(DOMINANCE.c1.indexOf('black') < DOMINANCE.c1.indexOf('brown'));
  assert.ok(DOMINANCE.c1.indexOf('brown') < DOMINANCE.c1.indexOf('tan'));
  assert.ok(DOMINANCE.c1.indexOf('tan') < DOMINANCE.c1.indexOf('ginger'));
  // every starting animal has a coat colour and a second colour of its own palette
  for (const key of SPECIES_KEYS) {
    assert.ok(Object.values(COAT_COLOURS).includes(SPECIES[key].c1), key);
    assert.ok(Object.values(SECOND_COLOURS).includes(SPECIES[key].c2), key);
  }
});

test('joust model: stats follow the genes (legs: tall and fast, shell: slow, horns: gore)', () => {
  const of = Object.fromEntries(SPECIES_KEYS.map((key) => [key, stats(starter(key))]));
  assert.ok(of.llama.h > of.goose.h && of.goose.h > of.snail.h);
  assert.ok(of.goose.vmax > 2 * of.snail.vmax);
  assert.ok(of.goat.gore > 0.5 && of.pig.gore === 0);
  assert.ok(of.frog.hop > 2 && of.snail.armour > 0.4);
  assert.equal(
    of.llama.h,
    Math.round((geom(starter('llama')).seatY / PX) * 100) / 100,
    'the saddle in the picture is the saddle in the rules',
  );
  assert.ok(runX(kitOf(starter('goose')), 2) > 2 * runX(kitOf(starter('snail')), 2));
});

test('joust model: duels are deterministic for a seed; horns can unseat without the lance; a duel ends in a sensible time', () => {
  const llama = starter('llama');
  const pig = starter('pig');
  assert.deepEqual(resolveDuel(llama, pig, 42), resolveDuel(llama, pig, 42));
  const result = resolveDuel(llama, pig, 42);
  assert.ok(result.impactT > 0.5 && result.impactT < 10, `impact at ${result.impactT}`);
  assert.ok(Math.abs(result.a.aim) <= 14);

  let gored = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const duel = resolveDuel(starter('goat'), starter('goose'), seed);
    assert.ok(duel.a.gored && !duel.b.gored);
    if (duel.b.falls) gored++;
  }
  assert.ok(gored > 10, `goat unseated the goose ${gored}/60`);
  assert.ok(resolveDuel(starter('snail'), starter('snail'), 3).impactT < 12);
});

test('joust model: points, pairings (nobody meets the same opponent while there is a choice; odd one out gets a bye)', () => {
  assert.deepEqual(duelPoints('a'), [3, 0]);
  assert.deepEqual(duelPoints('tie'), [1, 1]);
  assert.deepEqual(duelPoints('clashB'), [0, 2]);

  const ids = ['a', 'b', 'c', 'd'];
  const met = new Set();
  for (let round = 0; round < 3; round++) {
    for (const pair of pairings(ids, round)) {
      const key = [pair.a, pair.b].sort().join('-');
      assert.ok(!met.has(key), `rematch ${key} in round ${round}`);
      met.add(key);
    }
  }
  const odd = pairings(['a', 'b', 'c'], 0);
  assert.equal(odd.length, 2);
  assert.equal(odd.filter((pair) => pair.b === null).length, 1);
});

test("joust model: options. Round 1 offers the animals; later rounds offer keeping, every other player's mount and the wild ones, each with its child", () => {
  const players = [
    { id: 'a', name: 'A' },
    { id: 'b', name: 'B' },
    { id: 'c', name: 'C' },
  ];
  const hand = options({ round: 1, seed: 3, players, mounts: {} }, 'a').map((option) => option.key);
  assert.equal(hand.length, 6);
  assert.equal(new Set(hand).size, 6);
  assert.ok(hand.every((key) => SPECIES_KEYS.includes(key) && key.length < 8));
  assert.notDeepEqual(
    hand,
    options({ round: 1, seed: 3, players, mounts: {} }, 'b').map((option) => option.key),
    'everyone gets a different hand',
  );
  assert.ok(SPECIES_KEYS.length >= 20);

  const state = {
    round: 2,
    seed: 5,
    players,
    mounts: { a: starter('goose'), b: starter('pig'), c: starter('frog') },
    wild: [starter('goat'), starter('snail')],
  };
  const offered = options(state, 'a');
  assert.deepEqual(
    offered.map((option) => option.key),
    ['x', 'p1', 'p2', 'w0', 'w1'],
  );
  assert.deepEqual(offered[0].child, state.mounts.a);
  assert.deepEqual(chosen(state, 'a', 'p1'), offered[1].child);
  assert.deepEqual(chosen(state, 'a', 'nope'), state.mounts.a);
  assert.notDeepEqual(
    chosen(state, 'a', 'p1'),
    chosen(state, 'b', 'p0'),
    'the same pair gives each of them a different child',
  );
  for (const option of offered) assert.ok(option.key.length < 8, 'fits the input filter');
});

test('joust lab escapees: nobody starts on one; from round 3 on exactly one of the wild partners is one', () => {
  for (const key of LAB_KEYS) {
    assert.ok(key.length < 8, `${key} fits the input filter`);
    assert.ok(LAB[key].name.length <= 9, LAB[key].name);
    assert.ok(!SPECIES_KEYS.includes(key));
    assert.ok(bionic(starter(key)) > 0.5, `${key} is a machine`);
  }
  for (const key of SPECIES_KEYS) assert.equal(bionic(starter(key)), 0, `${key} is flesh and bone`);

  const players = Array.from({ length: 8 }, (_, i) => ({ id: 'p' + i, name: 'P' + i }));
  for (let seed = 1; seed <= 200; seed++) {
    for (const player of players) {
      for (const option of options({ round: 1, seed, players, mounts: {} }, player.id)) {
        assert.ok(SPECIES_KEYS.includes(option.key), `${option.key} in a round-1 hand`);
        assert.equal(bionic(option.child), 0);
      }
    }
  }

  const labNames = LAB_KEYS.map((key) => LAB[key].name);
  for (let seed = 1; seed <= 100; seed++) {
    assert.deepEqual(wildPartners(rng(seed), 1, 3), []);
    for (let round = 2; round <= 5; round++) {
      const wild = wildPartners(rng(seed), round, 3);
      assert.equal(wild.length, 3);
      const escapees = wild.filter((g) => bionic(g) > 0);
      if (round < LAB_ROUND) {
        assert.equal(escapees.length, 0, `no machine parts on offer in round ${round}`);
      } else {
        assert.deepEqual(escapees, [wild[2]]);
        assert.ok(labNames.includes(wild[2].name));
      }
    }
  }
  const state = { round: 3, seed: 1, players, mounts: { p0: starter('goose') }, wild: [starter('jetpig')] };
  assert.equal(options(state, 'p0').at(-1).label, 'Lab Jetpig');
});

test('joust wild partners: they are the route to the recessive traits. Round 2 offers purebred animals that show one, later rounds bred animals that show several with both copies', () => {
  const traitsOf = (kind) => RARE_TRAITS.filter((trait) => trait.kind === kind);
  const shows = (genome, kind) => traitsOf(kind).filter((trait) => showsTrait(genome, trait));
  const copies = (genome, trait) => decodeDna(genome.dna)[trait.gene];
  assert.deepEqual(
    traitsOf('feature').map((trait) => trait.gene),
    DOMINANCE.recessive,
    'every recessive feature is a rare trait',
  );
  assert.ok(RARE_TRAITS.every((trait) => SPECIES_KEYS.some((key) => showsTrait(starter(key), trait))));

  const offered = { 2: new Set(), late: new Set() };
  const tables = new Set();
  for (let seed = 1; seed <= 60; seed++) {
    // round 2: three different starting animals, one for a recessive feature, one for a rare coat, one for
    // a light colour
    const first = wildPartners(rng(seed), 2, 3);
    assert.equal(new Set(first.map((g) => g.name)).size, 3);
    for (const [i, kind] of ['feature', 'coat', 'colour'].entries()) {
      assert.equal(first[i].gen, 1);
      assert.deepEqual(carriedBy(first[i]), [], 'purebred');
      assert.ok(shows(first[i], kind).length >= 1, `${first[i].name} shows a rare ${kind}`);
      offered[2].add(first[i].name);
    }

    for (let round = LAB_ROUND; round <= 5; round++) {
      const bred = wildPartners(rng(seed * 7 + round), round, 3).slice(0, 2);
      const features = bred.map((g) => shows(g, 'feature'));
      for (const [i, g] of bred.entries()) {
        // a real cross, several generations deep, without machine parts
        assert.ok(g.gen >= 3, `${g.name} is generation ${g.gen}`);
        assert.equal(bionic(g), 0);
        assert.deepEqual(cleanGenome(g), g, 'what it shows follows from its dna');
        assert.ok(!SPECIES_KEYS.some((key) => starter(key).name === g.name), `${g.name} is a cross`);
        // two recessive features and a rare coat, each with both copies: it hands every one of them on
        assert.equal(features[i].length >= 2, true, `${g.name} shows ${features[i].length} features`);
        for (const trait of features[i]) {
          assert.ok(
            copies(g, trait).every((copy) => copy > 0),
            `both copies of ${trait.key}`,
          );
        }
        const coats = shows(g, 'coat');
        assert.equal(coats.length, 1, `${g.name} has a rare coat`);
        assert.deepEqual(copies(g, coats[0]), [coats[0].value, coats[0].value]);
        offered.late.add(coats[0].key);
      }
      // the two of a round differ: between them they show all four recessive features, on different coats
      const both = new Set(features.flat().map((trait) => trait.key));
      assert.deepEqual([...both].sort(), [...DOMINANCE.recessive].sort());
      assert.notEqual(bred[0].coat, bred[1].coat);
      tables.add(bred.map((g) => g.name + g.coat + features[0].map((trait) => trait.key)).join());
    }
  }
  assert.ok(offered[2].size >= 12, `round 2 offers ${offered[2].size} different animals`);
  assert.equal(offered.late.size, 5, 'every rare coat turns up');
  assert.ok(tables.size >= 150, `${tables.size} different pairs of bred partners in 180 rounds`);

  // deterministic for the game's random numbers, and it does not need the table
  assert.deepEqual(wildPartners(rng(5), 4, 3), wildPartners(rng(5), 4, 3));
  // a carrier meets its match: about half the children of a carrier and a bred partner show the trait
  const carrier = breed(starter('snail'), starter('pig'), 2);
  assert.equal(carrier.shell, 0);
  let matched = 0;
  let shown = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const partner = wildPartners(rng(seed), 3, 3, [carrier]).find((g) => g.shell > 0);
    assert.ok(partner, 'one of the two has a shell');
    for (const child of litter(carrier, partner, 10, seed * 100)) {
      matched++;
      if (child.shell > 0) shown++;
    }
  }
  assert.ok(shown / matched > 0.4 && shown / matched < 0.6, `${shown} of ${matched} children have the shell`);

  // rare coats and colours that mounts at the table have a copy of come up more often
  const zebras = Array.from({ length: 6 }, () => starter('zebra'));
  const count = (mounts) => {
    let striped = 0;
    for (let seed = 1; seed <= 200; seed++) {
      if (wildPartners(rng(seed), 3, 3, mounts).some((g) => g.coat === 'stripe')) striped++;
    }
    return striped;
  };
  assert.ok(count(zebras) > count([]) + 40, `${count(zebras)} against ${count([])} of 200 rounds`);
});

test('joust wild partners: a full table of eight still sees all of them, eleven slides in all', () => {
  const players = Array.from({ length: 8 }, (_, i) => ({ id: 'p' + i, name: 'P' + i }));
  const mounts = Object.fromEntries(players.map((p, i) => [p.id, starter(SPECIES_KEYS[i])]));
  const wild = wildPartners(rng(3), 3, JOUST.wild, Object.values(mounts));
  const offered = options({ round: 3, seed: 9, players, mounts, wild }, 'p0');
  assert.deepEqual(
    offered.map((option) => option.key),
    ['x', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'w0', 'w1', 'w2'],
  );
  for (const option of offered) assert.ok(option.key.length < 8, 'fits the input filter');
});

test('joust bionic genes: they only come from a bionic parent, never from a mutation, and then they are dominant', () => {
  // flesh and bone: two thousand children over four generations, and not a bolt among them, shown or hidden
  let herd = SPECIES_KEYS.map(starter);
  for (let generation = 2; generation <= 5; generation++) {
    herd = herd.flatMap((genome, i) =>
      [1, 2, 3, 4].map((k) =>
        breed(genome, herd[(i + k * generation) % herd.length], generation * 1000 + i * 7 + k),
      ),
    );
    herd = herd.slice(0, 500);
    for (const child of herd) {
      const alleles = decodeDna(child.dna);
      for (const gene of BIONIC_GENES) {
        assert.equal(child[gene], 0, `${child.name} sprouted a ${gene}`);
        assert.deepEqual(alleles[gene], [0, 0], `${child.name} carries a ${gene}`);
      }
    }
  }

  // a genome from before dna and before the bionic genes existed breeds as a purebred with none
  const old = { ...starter('pig') };
  delete old.dna;
  for (const gene of BIONIC_GENES) delete old[gene];
  assert.deepEqual(breed(old, starter('goat'), 5), breed(starter('pig'), starter('goat'), 5));

  // one bionic parent: every child has its part, whole, and only that part
  const jetpig = starter('jetpig');
  const goose = starter('goose');
  for (const child of litter(jetpig, goose, 200)) {
    assert.equal(child.jet, 1);
    assert.equal(child.wheel + child.spring + child.arm, 0, 'only the part the parent has');
  }
  // the next generation: one copy is enough, so about half the children of a carrier and a plain animal
  const half = breed(jetpig, goose, 1);
  const boosted = litter(half, starter('goat'), 400).filter((child) => child.jet === 1).length;
  assert.ok(boosted > 160 && boosted < 240, `${boosted}/400 grandchildren of a jet pig have the booster`);
});

test('joust bionic genes: without them stats and duels are what they were; each one moves the stats it should', () => {
  // pinned from before the bionic genes existed
  assert.deepEqual(stats(starter('pig')), {
    h: 4.61,
    head: 3.06,
    vmax: 20.21,
    acc: 28.29,
    mass: 2.17,
    stab: 1.36,
    hop: 0,
    guard: 0,
    gore: 0,
    trip: 0,
    armour: 0,
  });
  assert.deepEqual(stats(starter('rabbit')).hop, 2.1);
  const duel = resolveDuel(starter('llama'), starter('pig'), 42);
  assert.deepEqual([duel.impactT, duel.outcome, duel.a.power, duel.b.power], [2.04, 'clashA', 73.77, 53.84]);

  const pig = starter('pig');
  const base = stats(pig);
  const barsOf = (genome) => Object.fromEntries(bars(genome));

  const jet = stats({ ...pig, jet: 1 });
  assert.ok(
    jet.vmax > base.vmax + 5 && jet.acc / jet.vmax > base.acc / base.vmax,
    'a jet is speed and a harder start',
  );
  assert.ok(jet.stab < base.stab, 'and a seat that is hard to keep');
  assert.ok(barsOf({ ...pig, jet: 1 }).SPEED > barsOf(pig).SPEED);
  assert.ok(barsOf({ ...pig, jet: 1 }).GRIP < barsOf(pig).GRIP);

  const frog = starter('frog');
  const wheels = stats({ ...frog, wheel: 1 });
  assert.ok(wheels.vmax > stats(frog).vmax + 4 && wheels.stab < stats(frog).stab, 'wheels are fast and slip');
  assert.equal(wheels.hop, 0, 'wheels do not hop');
  assert.equal(barsOf({ ...frog, wheel: 1 }).HOP, 0);
  assert.deepEqual(stats({ ...frog, wheel: 0.3 }), stats(frog), 'a little wheel is no wheel');

  const spring = stats({ ...pig, spring: 1 });
  assert.ok(spring.hop > 2 && spring.hop > base.hop, 'pogo legs hop high');
  assert.ok(stats({ ...frog, spring: 1 }).hop > stats(frog).hop);
  assert.ok(barsOf({ ...pig, spring: 1 }).HOP > 0.7);

  const arm = stats({ ...pig, arm: 1 });
  assert.ok(arm.trip > 0.5 && base.trip === 0, 'a claw arm trips like a pincer');
  assert.ok(arm.vmax < base.vmax && arm.mass > base.mass, 'and it is heavy');
  assert.ok(barsOf({ ...pig, arm: 1 }).WEAPONS > barsOf(pig).WEAPONS);
  let tripped = 0;
  for (let seed = 1; seed <= 100; seed++) {
    if (resolveDuel({ ...pig, arm: 1 }, starter('goose'), seed).a.gored) tripped++;
  }
  assert.equal(tripped, 100, 'the arm always reaches');
});

test('joust balance: every starting animal wins a fair share, no gene decides everything, and plenty of duels end with someone on the ground', () => {
  const report = survey(6000);
  for (const [species, share] of Object.entries(report.starter)) {
    assert.ok(share > 20 && share < 66, `${species} scores ${share}% of the points`);
  }
  // a gene that few mounts show (a recessive one, mostly) is too noisy to judge over this few duels
  for (const [gene, share] of Object.entries(report.gene)) {
    if (report.samples[gene] < 150) continue;
    assert.ok(share > 30 && share < 62, `mounts with a lot of ${gene} score ${share}%`);
  }
  for (const gene of ['wing', 'shell', 'hop', 'horns']) assert.ok(report.samples[gene] >= 150, gene);
  for (const gene of BIONIC_GENES) assert.ok(gene in report.gene, `${gene} is in the survey`);
  assert.deepEqual(Object.keys(report.lab).sort(), [...LAB_KEYS].sort());
  for (const [lab, share] of Object.entries(report.lab)) {
    assert.ok(share > 20 && share < 66, `descendants of ${lab} score ${share}% of the points`);
  }
  const falls = report.outcome.a + report.outcome.b + report.outcome.tie;
  assert.ok(falls > 35 && falls < 80, `${falls}% of duels unseat someone`);
  assert.ok(report.outcome.pass < 25, `${report.outcome.pass}% pass without a touch`);
});

test('joust: a full game, 4 players: pick an animal, joust, breed with a neighbour, the child rides next; points add up; there is a champion', () => {
  const room = table(4);
  joust.start(room);
  assert.ok(until(room, 'setup'));
  assert.equal(room.state.lanes.length, 2);
  assert.equal(Object.keys(room.state.mounts).length, 4);

  // round 1: p0 and p1 pick an animal; a locked player and a made-up animal are ignored
  const [p0, p1] = room.players;
  const hand0 = options(room.state, 'p0');
  const hand1 = options(room.state, 'p1');
  joust.input(room, p0, { k: 'b', ph: hand0[2].key });
  joust.input(room, p0, { k: 'l' });
  assert.equal(room.state.phase, 'setup', 'waits for everyone');
  joust.input(room, p0, { k: 'b', ph: hand0[3].key }); // locked: ignored
  joust.input(room, p1, { k: 'b', ph: 'dragon' });
  joust.input(room, p1, { k: 'b', ph: hand1[4].key });
  for (const player of room.players.slice(1)) joust.input(room, player, { k: 'l' });
  assert.ok(until(room, 'charge'));
  assert.equal(room.state.mounts.p0.name, hand0[2].label);
  assert.equal(room.state.mounts.p1.name, hand1[4].label);
  assert.ok(room.state.lanes.every((lane) => lane.duel.ga && lane.duel.gb));
  assert.ok(until(room, 'result'));
  assert.ok(room.state.players.some((p) => p.gain > 0));

  // round 2: breeding; nobody locks in, so the timer does
  assert.ok(until(room, 'setup'));
  assert.equal(room.state.round, 2);
  assert.equal(room.state.wild.length, JOUST.wild);
  assert.ok(
    room.state.wild.every((wild) => wild.gen === 1),
    'round 2: plain animals',
  );
  const expected = chosen(room.state, 'p0', 'p1');
  const before = room.state.mounts.p1;
  joust.input(room, p0, { k: 'b', ph: 'p1' });
  joust.input(room, p1, { k: 'b', ph: 'w0' });
  assert.ok(until(room, 'charge'), 'the timer locks everyone in');
  assert.deepEqual(room.state.mounts.p0, expected);
  assert.equal(room.state.mounts.p0.gen, 2);
  assert.notDeepEqual(room.state.mounts.p1, before);
  assert.equal(room.state.mounts.p2.gen, 1, 'no pick: keeps the mount');

  // the rest of the game
  for (let round = 3; round <= JOUST.rounds; round++) {
    assert.ok(until(room, 'setup'));
    assert.equal(room.state.round, round);
    const escapees = room.state.wild.filter((wild) => bionic(wild) > 0);
    assert.equal(escapees.length, 1, 'one lab escapee among the wild partners from round 3 on');
    assert.ok(
      room.state.wild.every((wild) => wild === escapees[0] || wild.gen >= 3),
      'the other wild partners are bred animals, several generations deep',
    );
    until(room, 'result');
  }
  assert.ok(until(room, 'done'));
  assert.ok(room.state.winners.length >= 1);
  assert.ok(room.state.players.reduce((sum, p) => sum + p.score, 0) >= 2 * JOUST.rounds);
  assert.ok(until(room, 'intro'), 'restarts for another go');
  assert.equal(room.state.round, 1);
});

test('joust: an odd player gets a bye (2 points) but still breeds; someone leaving gives their opponent a bye; bad input is ignored', () => {
  const room = table(3);
  joust.start(room);
  until(room, 'setup');
  const bye = room.state.lanes.find((lane) => lane.b === null);
  const duel = room.state.lanes.find((lane) => lane.b);
  const pick = options(room.state, bye.a)[1];
  const byePlayer = room.players.find((p) => p.id === bye.a);
  joust.input(room, byePlayer, { k: 'b', ph: pick.key });
  // none of these may do anything: a stranger, a pick without a key, a pick that is not a string
  joust.input(room, { id: 'ghost' }, { k: 'l' });
  joust.input(room, room.players[0], { k: 'b' });
  joust.input(room, room.players[0], { k: 'b', ph: 7 });

  room.players = room.players.filter((p) => p.id !== duel.b);
  joust.onLeave(room, { id: duel.b });
  const abandoned = room.state.lanes.find((lane) => lane.a === duel.a);
  assert.equal(abandoned.b, null, 'abandoned opponent becomes a bye');
  until(room, 'result');
  assert.equal(room.state.players.find((p) => p.id === bye.a).gain, 2);
  assert.equal(room.state.mounts[bye.a].name, pick.label);
});

test('joust shop: coins buy gear once, armour changes the duel, a banner adds a point to a win, coins come in every round', () => {
  assert.ok(canBuy(3, [], 'helm'));
  assert.ok(!canBuy(2, [], 'helm'));
  assert.ok(!canBuy(9, ['helm'], 'helm'));
  assert.ok(!canBuy(9, [], 'crown'));

  let bareFalls = 0;
  let armouredFalls = 0;
  for (let seed = 1; seed <= 300; seed++) {
    if (resolveDuel(starter('goat'), starter('goose'), seed).b.falls) bareFalls++;
    const armour = ['helm', 'plate', 'shield'];
    if (resolveDuel(starter('goat'), starter('goose'), seed, [], armour).b.falls) armouredFalls++;
  }
  assert.ok(
    armouredFalls < bareFalls * 0.85,
    `armoured goose fell ${armouredFalls} times, bare ${bareFalls}`,
  );

  const room = table(2);
  joust.start(room);
  until(room, 'setup');
  const [p0, p1] = room.players;
  assert.equal(room.state.coins.p0, COINS.start);
  joust.input(room, p0, { k: 'g', ph: 'plume' });
  joust.input(room, p0, { k: 'g', ph: 'plume' }); // already owned
  joust.input(room, p0, { k: 'g', ph: 'plate' }); // too dear
  joust.input(room, p0, { k: 'g', ph: 'crown' }); // not in the shop
  assert.deepEqual(room.state.gear.p0, ['plume']);
  assert.equal(room.state.coins.p0, COINS.start - GEAR.plume.cost);
  joust.input(room, p0, { k: 'l' });
  joust.input(room, p0, { k: 'g', ph: 'cape' });
  assert.deepEqual(room.state.gear.p0, ['plume'], 'locked in: the shop is closed');

  room.state.gear.p1 = ['banner'];
  joust.input(room, p1, { k: 'l' });
  until(room, 'result');
  const outcome = room.state.lanes[0].duel.outcome;
  const base = duelPoints(outcome)[1];
  const gain = room.state.players.find((p) => p.id === 'p1').gain;
  assert.equal(gain, base >= 2 ? base + 1 : base, `outcome ${outcome}`);
  assert.equal(room.state.coins.p1, COINS.start + COINS.round + gain);
});

test('joust knight editor: a look is a part and an index, cleaned and bounded; it is set during setup and kept for the game', () => {
  assert.deepEqual(parseLook('visor:2'), ['visor', 2]);
  assert.equal(parseLook('visor:9'), null);
  assert.equal(parseLook('nose:1'), null);
  assert.equal(parseLook('helm'), null);
  assert.deepEqual(cleanLook({ helm: 99, visor: 'x', crest: 2 }), { ...cleanLook(), crest: 2 });
  for (const part of LOOK_KEYS) {
    assert.ok(`${part}:${LOOK[part].length - 1}`.length < 8, `${part} fits the input filter`);
  }

  const room = table(2);
  joust.start(room);
  until(room, 'setup');
  joust.input(room, room.players[0], { k: 'r', ph: 'helm:3' });
  joust.input(room, room.players[0], { k: 'r', ph: 'metal:2' });
  joust.input(room, room.players[0], { k: 'r', ph: 'helm:7' });
  assert.deepEqual(room.state.looks.p0, { ...cleanLook(), helm: 3, metal: 2 });
  assert.deepEqual(room.state.looks.p1, cleanLook());
  until(room, 'result');
  until(room, 'setup');
  assert.equal(room.state.looks.p0.helm, 3);
});
