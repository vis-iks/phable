import test from 'node:test';
import assert from 'node:assert/strict';
import joust, { JOUST } from '../src/games/joust.js';
import { computeLayout } from '../src/layout.js';
import { survey } from '../tools/joust-sim.mjs';
import { resolveDuel, pairings, duelPoints, breed, starter, cleanGenome, stats, geom, options, chosen, blendName, kitOf, runX, GENES, PARTS, SPECIES_KEYS, PX } from '../public/shared/joust-model.js';

function table(n) {
  let t = 9_000_000;
  const players = Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i, color: '#abcdef', n: i }));
  const slots = players.map((p) => p.id), sizes = Object.fromEntries(players.map((p) => [p.id, { w: 65, h: 140 }]));
  const lay = computeLayout({ cols: n, rows: 1, slots, sizes, gap: 10 });
  return { mode: 'phones', world: lay.world, views: lay.views, layout: { cols: n, rows: 1 }, slots, players, data: {}, state: null, stopped: false,
    stopGame() { this.stopped = true; }, now: () => t, advance(ms) { t += ms; } };
}
const step = (r, ms = 50) => { r.advance(ms); joust.tick(r); };
const until = (r, phase, max = 90000) => { for (let i = 0; i < max / 50 && r.state.phase !== phase; i++) step(r); return r.state.phase === phase; };

test('joust model: a child is deterministic, stays in range, sits between its parents apart from one jump, and takes parts from a parent', () => {
  const a = starter('goose'), b = starter('goat'), c = breed(a, b, 11);
  assert.deepEqual(c, breed(a, b, 11)); assert.notDeepEqual(c, breed(a, b, 12));
  assert.equal(c.gen, 2); assert.equal(c.name, blendName('Goose', 'Goat'));
  let outside = 0;
  for (const k of GENES) { assert.ok(c[k] >= 0 && c[k] <= 1, k); if (c[k] < Math.min(a[k], b[k]) - 0.08 || c[k] > Math.max(a[k], b[k]) + 0.08) outside++; }
  assert.ok(outside <= 1, `${outside} genes jumped`);
  for (const k of Object.keys(PARTS)) assert.ok(c[k] === a[k] || c[k] === b[k], k);
  assert.match(c.c1, /^#[0-9a-f]{6}$/);
  let g = a; for (let i = 0; i < 30; i++) g = breed(g, starter(SPECIES_KEYS[i % 20]), i);                  // thirty generations stay sane
  assert.deepEqual(cleanGenome(g), g); assert.ok(g.name.length <= 9); assert.ok(geom(g).top < 67, 'fits the sprite');
});

test('joust model: genomes from anywhere are cleaned; stats follow the genes (legs: tall and fast, shell: slow, horns: gore)', () => {
  const junk = cleanGenome({ legs: 9, neck: 'x', head: 'dragon', c1: 'red', name: 'A'.repeat(40) });
  assert.equal(junk.legs, 1); assert.equal(junk.neck, 0); assert.equal(junk.head, 'beak'); assert.equal(junk.c1, '#cccccc'); assert.equal(junk.name.length, 9);
  const s = Object.fromEntries(SPECIES_KEYS.map((k) => [k, stats(starter(k))]));
  assert.ok(s.llama.h > s.goose.h && s.goose.h > s.snail.h); assert.ok(s.goose.vmax > 2 * s.snail.vmax);
  assert.ok(s.goat.gore > 0.5 && s.pig.gore === 0); assert.ok(s.frog.hop > 2 && s.snail.armour > 0.4);
  assert.equal(s.llama.h, Math.round((geom(starter('llama')).seatY / PX) * 100) / 100, 'the saddle in the picture is the saddle in the rules');
  assert.ok(runX(kitOf(starter('goose')), 2) > 2 * runX(kitOf(starter('snail')), 2));
});

test('joust model: duels are deterministic for a seed; horns can unseat without the lance; a duel ends in a sensible time', () => {
  const a = starter('llama'), b = starter('pig');
  assert.deepEqual(resolveDuel(a, b, 42), resolveDuel(a, b, 42));
  const r = resolveDuel(a, b, 42); assert.ok(r.impactT > 0.5 && r.impactT < 10, `impact at ${r.impactT}`); assert.ok(Math.abs(r.a.aim) <= 14);
  let gored = 0; for (let s = 1; s <= 60; s++) { const d = resolveDuel(starter('goat'), starter('goose'), s); assert.ok(d.a.gored && !d.b.gored); if (d.b.falls) gored++; }
  assert.ok(gored > 10, `goat unseated the goose ${gored}/60`);
  assert.ok(resolveDuel(starter('snail'), starter('snail'), 3).impactT < 12);
});

test('joust model: points, pairings (nobody meets the same opponent while there is a choice; odd one out gets a bye)', () => {
  assert.deepEqual(duelPoints('a'), [3, 0]); assert.deepEqual(duelPoints('tie'), [1, 1]); assert.deepEqual(duelPoints('clashB'), [0, 2]);
  const ids = ['a', 'b', 'c', 'd'], seen = new Set();
  for (let r = 0; r < 3; r++) for (const l of pairings(ids, r)) { const k = [l.a, l.b].sort().join('-'); assert.ok(!seen.has(k), `rematch ${k} in round ${r}`); seen.add(k); }
  const odd = pairings(['a', 'b', 'c'], 0); assert.equal(odd.length, 2); assert.equal(odd.filter((l) => l.b === null).length, 1);
});

test('joust model: options. Round 1 offers the animals; later rounds offer keeping, every other player\'s mount and the wild ones, each with its child', () => {
  const players = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }];
  const hand = options({ round: 1, seed: 3, players, mounts: {} }, 'a').map((o) => o.key);
  assert.equal(hand.length, 6); assert.equal(new Set(hand).size, 6); assert.ok(hand.every((k) => SPECIES_KEYS.includes(k) && k.length < 8));
  assert.notDeepEqual(hand, options({ round: 1, seed: 3, players, mounts: {} }, 'b').map((o) => o.key), 'everyone gets a different hand');
  assert.equal(SPECIES_KEYS.length, 20);
  const s = { round: 2, seed: 5, players, mounts: { a: starter('goose'), b: starter('pig'), c: starter('frog') }, wild: [starter('goat'), starter('snail')] };
  const o = options(s, 'a'); assert.deepEqual(o.map((q) => q.key), ['x', 'p1', 'p2', 'w0', 'w1']);
  assert.deepEqual(o[0].child, s.mounts.a); assert.deepEqual(chosen(s, 'a', 'p1'), o[1].child); assert.deepEqual(chosen(s, 'a', 'nope'), s.mounts.a);
  assert.notDeepEqual(chosen(s, 'a', 'p1'), chosen(s, 'b', 'p0'), 'the same pair gives each of them a different child');
  for (const q of o) assert.ok(q.key.length < 8, 'fits the input filter');
});

test('joust balance: every starting animal wins a fair share, no gene decides everything, and plenty of duels end with someone on the ground', () => {
  const r = survey(6000);
  for (const [k, v] of Object.entries(r.starter)) assert.ok(v > 20 && v < 66, `${k} scores ${v}% of the points`);
  for (const [k, v] of Object.entries(r.gene)) assert.ok(v > 30 && v < 62, `mounts with a lot of ${k} score ${v}%`);
  const falls = r.outcome.a + r.outcome.b + r.outcome.tie;
  assert.ok(falls > 35 && falls < 80, `${falls}% of duels unseat someone`); assert.ok(r.outcome.pass < 25, `${r.outcome.pass}% pass without a touch`);
});

test('joust: a full game, 4 players: pick an animal, joust, breed with a neighbour, the child rides next; points add up; there is a champion', () => {
  const r = table(4); joust.start(r);
  assert.ok(until(r, 'setup')); assert.equal(r.state.lanes.length, 2); assert.equal(Object.keys(r.state.mounts).length, 4);
  const [p0, p1] = r.players;
  const h0 = options(r.state, 'p0'), h1 = options(r.state, 'p1');
  joust.input(r, p0, { k: 'b', ph: h0[2].key }); joust.input(r, p0, { k: 'l' });
  assert.equal(r.state.phase, 'setup', 'waits for everyone');
  joust.input(r, p0, { k: 'b', ph: h0[3].key });                                           // locked: ignored
  joust.input(r, p1, { k: 'b', ph: 'dragon' }); joust.input(r, p1, { k: 'b', ph: h1[4].key });
  for (const p of r.players.slice(1)) joust.input(r, p, { k: 'l' });
  assert.ok(until(r, 'charge')); assert.equal(r.state.mounts.p0.name, h0[2].label); assert.equal(r.state.mounts.p1.name, h1[4].label);
  assert.ok(r.state.lanes.every((l) => l.duel.ga && l.duel.gb));
  assert.ok(until(r, 'result')); assert.ok(r.state.players.some((p) => p.gain > 0));
  assert.ok(until(r, 'setup')); assert.equal(r.state.round, 2); assert.equal(r.state.wild.length, JOUST.wild); assert.ok(r.state.wild.every((w) => w.gen === 1), 'round 2: plain animals');
  const want = chosen(r.state, 'p0', 'p1'), before = r.state.mounts.p1;
  joust.input(r, p0, { k: 'b', ph: 'p1' }); joust.input(r, p1, { k: 'b', ph: 'w0' });
  assert.ok(until(r, 'charge'), 'the timer locks everyone in');
  assert.deepEqual(r.state.mounts.p0, want); assert.equal(r.state.mounts.p0.gen, 2); assert.notDeepEqual(r.state.mounts.p1, before);
  assert.equal(r.state.mounts.p2.gen, 1, 'no pick: keeps the mount');
  for (let round = 3; round <= JOUST.rounds; round++) { assert.ok(until(r, 'setup')); assert.equal(r.state.round, round); assert.ok(r.state.wild.every((w) => w.gen === round - 1), 'wild partners get one generation deeper every round'); until(r, 'result'); }
  assert.ok(until(r, 'done')); assert.ok(r.state.winners.length >= 1);
  assert.ok(r.state.players.reduce((a, p) => a + p.score, 0) >= 2 * JOUST.rounds);
  assert.ok(until(r, 'intro'), 'restarts for another go'); assert.equal(r.state.round, 1);
});

test('joust: an odd player gets a bye (2 points) but still breeds; someone leaving gives their opponent a bye; bad input is ignored', () => {
  const r = table(3); joust.start(r);
  until(r, 'setup'); const bye = r.state.lanes.find((l) => l.b === null), duel = r.state.lanes.find((l) => l.b);
  const pick = options(r.state, bye.a)[1];
  joust.input(r, r.players.find((p) => p.id === bye.a), { k: 'b', ph: pick.key });
  joust.input(r, { id: 'ghost' }, { k: 'l' }); joust.input(r, r.players[0], { k: 'b' }); joust.input(r, r.players[0], { k: 'b', ph: 7 });
  r.players = r.players.filter((p) => p.id !== duel.b); joust.onLeave(r, { id: duel.b });
  assert.equal(r.state.lanes.find((l) => l.a === duel.a).b, null, 'abandoned opponent becomes a bye');
  until(r, 'result'); assert.equal(r.state.players.find((p) => p.id === bye.a).gain, 2); assert.equal(r.state.mounts[bye.a].name, pick.label);
});

test('joust shop: coins buy gear once, armour changes the duel, a banner adds a point to a win, coins come in every round', async () => {
  const { GEAR, canBuy, COINS } = await import('../public/shared/joust-model.js');
  assert.ok(canBuy(3, [], 'helm')); assert.ok(!canBuy(2, [], 'helm')); assert.ok(!canBuy(9, ['helm'], 'helm')); assert.ok(!canBuy(9, [], 'crown'));
  let bare = 0, clad = 0;
  for (let s = 1; s <= 300; s++) { if (resolveDuel(starter('goat'), starter('goose'), s).b.falls) bare++; if (resolveDuel(starter('goat'), starter('goose'), s, [], ['helm', 'plate', 'shield']).b.falls) clad++; }
  assert.ok(clad < bare * 0.85, `armoured goose fell ${clad} times, bare ${bare}`);
  const r = table(2); joust.start(r); until(r, 'setup');
  const [p0, p1] = r.players; assert.equal(r.state.coins.p0, COINS.start);
  joust.input(r, p0, { k: 'g', ph: 'plume' }); joust.input(r, p0, { k: 'g', ph: 'plume' }); joust.input(r, p0, { k: 'g', ph: 'plate' }); joust.input(r, p0, { k: 'g', ph: 'crown' });
  assert.deepEqual(r.state.gear.p0, ['plume']); assert.equal(r.state.coins.p0, COINS.start - GEAR.plume.cost);
  joust.input(r, p0, { k: 'l' }); joust.input(r, p0, { k: 'g', ph: 'cape' }); assert.deepEqual(r.state.gear.p0, ['plume'], 'locked in: the shop is closed');
  r.state.gear.p1 = ['banner']; joust.input(r, p1, { k: 'l' });
  until(r, 'result');
  const out = r.state.lanes[0].duel.outcome, base = duelPoints(out)[1], g1 = r.state.players.find((p) => p.id === 'p1').gain;
  assert.equal(g1, base >= 2 ? base + 1 : base, `outcome ${out}`);
  assert.equal(r.state.coins.p1, COINS.start + COINS.round + g1);
});

test('joust knight editor: a look is a part and an index, cleaned and bounded; it is set during setup and kept for the game', async () => {
  const { LOOK, LOOK_KEYS, cleanLook, parseLook } = await import('../public/shared/joust-model.js');
  assert.deepEqual(parseLook('visor:2'), ['visor', 2]); assert.equal(parseLook('visor:9'), null); assert.equal(parseLook('nose:1'), null); assert.equal(parseLook('helm'), null);
  assert.deepEqual(cleanLook({ helm: 99, visor: 'x', crest: 2 }), { ...cleanLook(), crest: 2 });
  for (const k of LOOK_KEYS) assert.ok(`${k}:${LOOK[k].length - 1}`.length < 8, `${k} fits the input filter`);
  const r = table(2); joust.start(r); until(r, 'setup');
  joust.input(r, r.players[0], { k: 'r', ph: 'helm:3' }); joust.input(r, r.players[0], { k: 'r', ph: 'metal:2' }); joust.input(r, r.players[0], { k: 'r', ph: 'helm:7' });
  assert.deepEqual(r.state.looks.p0, { ...cleanLook(), helm: 3, metal: 2 }); assert.deepEqual(r.state.looks.p1, cleanLook());
  until(r, 'result'); until(r, 'setup'); assert.equal(r.state.looks.p0.helm, 3);
});
