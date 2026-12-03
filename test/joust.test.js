import test from 'node:test';
import assert from 'node:assert/strict';
import joust, { JOUST } from '../src/games/joust.js';
import { computeLayout } from '../src/layout.js';
import { survey } from '../tools/joust-sim.mjs';
import { resolveDuel, cleanKit, pairings, runX, duelPoints, tipHeight, torsoHeight, MOUNT_KEYS, TRACK } from '../public/shared/joust-model.js';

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
const set = (r, p, kit) => { joust.input(r, p, { k: 'm', ph: kit.mount }); joust.input(r, p, { k: 's', ph: kit.stance }); joust.input(r, p, { k: 'a', u: (kit.angle + 35) / 70 }); joust.input(r, p, { k: 'p', u: (kit.speed - 0.5) / 5 }); joust.input(r, p, { k: 'l' }); };

test('joust model: kits from untrusted input are cleaned; unknown names fall back, numbers clamp', () => {
  assert.deepEqual(cleanKit({ mount: 'dragon', stance: 'x', angle: 999, speed: -4 }), { mount: 'goose', stance: 'up', angle: 35, speed: 1 });
  assert.deepEqual(cleanKit(), cleanKit({}));
});

test('joust model: faster kit covers more ground, the snail is slow, duels are deterministic for a seed', () => {
  const fast = cleanKit({ mount: 'goose', speed: 5 }), slow = cleanKit({ mount: 'snail', speed: 1 });
  assert.ok(runX(fast, 2) > 3 * runX(slow, 2));
  const a = cleanKit({ mount: 'llama', angle: 5 }), b = cleanKit({ mount: 'pig', stance: 'lean', angle: -10 });
  assert.deepEqual(resolveDuel(a, b, 42), resolveDuel(a, b, 42));
  const r = resolveDuel(a, b, 42);
  assert.ok(r.impactT > 0.5 && r.impactT < 10, `impact at ${r.impactT}`);
});

test('joust model: height matters. A level lance sails over a ducking snail rider; aiming low connects', () => {
  const snail = cleanKit({ mount: 'snail', stance: 'duck', speed: 3 });
  const high = cleanKit({ mount: 'goose', stance: 'up', angle: 0, speed: 5 }), low = cleanKit({ mount: 'goose', stance: 'up', angle: -35, speed: 5 });
  assert.ok(tipHeight(high) - torsoHeight(snail) > 3, 'above the target');
  let missed = 0, hit = 0;
  for (let s = 1; s <= 40; s++) { if (!resolveDuel(high, snail, s).a.hit) missed++; if (resolveDuel(low, snail, s).a.hit) hit++; }
  assert.ok(missed >= 36, `level lance missed ${missed}/40`); assert.ok(hit >= 30, `low lance hit ${hit}/40`);
});

test('joust model: points, pairings (nobody meets the same opponent while there is a choice; odd one out gets a bye)', () => {
  assert.deepEqual(duelPoints('a'), [3, 0]); assert.deepEqual(duelPoints('tie'), [1, 1]); assert.deepEqual(duelPoints('clashB'), [0, 2]);
  const ids = ['a', 'b', 'c', 'd'], seen = new Set();
  for (let r = 0; r < 3; r++) for (const l of pairings(ids, r)) { const k = [l.a, l.b].sort().join('-'); assert.ok(!seen.has(k), `rematch ${k} in round ${r}`); seen.add(k); }
  const odd = pairings(['a', 'b', 'c'], 0); assert.equal(odd.length, 2); assert.equal(odd.filter((l) => l.b === null).length, 1);
  assert.deepEqual(pairings(['a', 'b'], 2), [{ a: 'a', b: 'b' }]);
});

test('joust balance: every mount and stance wins a fair share under random play, and a good number of duels end with someone on the ground', () => {
  const r = survey(6000);
  for (const [k, v] of Object.entries({ ...r.mount, ...r.stance })) assert.ok(v > 28 && v < 52, `${k} scores ${v}% of the points`);
  const falls = r.outcome.a + r.outcome.b + r.outcome.tie;
  assert.ok(falls > 35 && falls < 75, `${falls}% of duels unseat someone`); assert.ok(r.outcome.pass < 30, `${r.outcome.pass}% pass without a touch`);
  assert.equal(MOUNT_KEYS.length, 5); assert.ok(TRACK === 100);
});

test('joust: a full game, 4 players: lanes pair everyone, kits are secret until the charge, points add up, there is a champion', () => {
  const r = table(4); joust.start(r);
  assert.ok(until(r, 'setup')); assert.equal(r.state.lanes.length, 2);
  assert.ok(r.state.lanes.every((l) => l.a && l.b && !l.duel), 'no kit is in the state before the charge');
  assert.equal(JSON.stringify(r.state).includes('goose'), false);
  set(r, r.players[0], cleanKit({ mount: 'goose', stance: 'lean', speed: 5 }));
  assert.equal(r.state.phase, 'setup', 'waits for everyone');
  joust.input(r, r.players[0], { k: 'm', ph: 'pig' });                                     // locked: ignored
  for (const p of r.players.slice(1)) set(r, p, cleanKit());
  assert.ok(until(r, 'charge')); assert.equal(r.state.lanes[0].duel.ka.mount, 'goose');
  assert.ok(until(r, 'result'));
  assert.ok(r.state.players.some((p) => p.gain > 0));
  const total = () => r.state.players.reduce((a, p) => a + p.score, 0);
  assert.ok(total() >= 4, 'two duels were scored');
  for (let round = 2; round <= JOUST.rounds; round++) { assert.ok(until(r, 'setup')); assert.equal(r.state.round, round); assert.ok(until(r, 'charge'), 'auto-locks when the timer runs out'); until(r, 'result'); }
  assert.ok(until(r, 'done')); assert.ok(r.state.winners.length >= 1);
  assert.ok(until(r, 'intro'), 'restarts for another go'); assert.equal(r.state.round, 1);
});

test('joust: an odd player gets a bye (2 points); someone leaving gives their opponent a bye; bad input is ignored', () => {
  const r = table(3); joust.start(r);
  until(r, 'setup'); const bye = r.state.lanes.find((l) => l.b === null);
  assert.ok(bye); joust.input(r, r.players.find((p) => p.id === bye.a), { k: 'l' });
  const duel = r.state.lanes.find((l) => l.b);
  joust.input(r, r.players.find((p) => p.id === duel.a), { k: 'm', ph: 'dragon' }); joust.input(r, { id: 'ghost' }, { k: 'l' }); joust.input(r, r.players[0], { k: 'a' });
  r.players = r.players.filter((p) => p.id !== duel.b); joust.onLeave(r, { id: duel.b });
  assert.equal(r.state.lanes.find((l) => l.a === duel.a).b, null, 'abandoned opponent becomes a bye');
  until(r, 'result'); assert.equal(r.state.players.find((p) => p.id === bye.a).gain, 2);
});
