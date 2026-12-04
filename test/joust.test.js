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
  GENES,
  PARTS,
  SPECIES_KEYS,
  PX,
  GEAR,
  COINS,
  LOOK,
  LOOK_KEYS,
} from '../public/shared/joust-model.js';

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

test('joust model: a child is deterministic, stays in range, sits between its parents apart from one jump, and takes parts from a parent', () => {
  const goose = starter('goose');
  const goat = starter('goat');
  const child = breed(goose, goat, 11);
  assert.deepEqual(child, breed(goose, goat, 11));
  assert.notDeepEqual(child, breed(goose, goat, 12));
  assert.equal(child.gen, 2);
  assert.equal(child.name, blendName('Goose', 'Goat'));
  let outside = 0;
  for (const gene of GENES) {
    assert.ok(child[gene] >= 0 && child[gene] <= 1, gene);
    const low = Math.min(goose[gene], goat[gene]) - 0.08;
    const high = Math.max(goose[gene], goat[gene]) + 0.08;
    if (child[gene] < low || child[gene] > high) outside++;
  }
  assert.ok(outside <= 1, `${outside} genes jumped`);
  for (const part of Object.keys(PARTS)) {
    assert.ok(child[part] === goose[part] || child[part] === goat[part], part);
  }
  assert.match(child.c1, /^#[0-9a-f]{6}$/);

  // thirty generations stay sane
  let descendant = goose;
  for (let i = 0; i < 30; i++) descendant = breed(descendant, starter(SPECIES_KEYS[i % 20]), i);
  assert.deepEqual(cleanGenome(descendant), descendant);
  assert.ok(descendant.name.length <= 9);
  assert.ok(geom(descendant).top < 67, 'fits the sprite');
});

test('joust model: genomes from anywhere are cleaned; stats follow the genes (legs: tall and fast, shell: slow, horns: gore)', () => {
  const junk = cleanGenome({ legs: 9, neck: 'x', head: 'dragon', c1: 'red', name: 'A'.repeat(40) });
  assert.equal(junk.legs, 1);
  assert.equal(junk.neck, 0);
  assert.equal(junk.head, 'beak');
  assert.equal(junk.c1, '#cccccc');
  assert.equal(junk.name.length, 9);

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

test('joust balance: every starting animal wins a fair share, no gene decides everything, and plenty of duels end with someone on the ground', () => {
  const report = survey(6000);
  for (const [species, share] of Object.entries(report.starter)) {
    assert.ok(share > 20 && share < 66, `${species} scores ${share}% of the points`);
  }
  for (const [gene, share] of Object.entries(report.gene)) {
    assert.ok(share > 30 && share < 62, `mounts with a lot of ${gene} score ${share}%`);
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
    assert.ok(
      room.state.wild.every((wild) => wild.gen === round - 1),
      'wild partners get one generation deeper every round',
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
