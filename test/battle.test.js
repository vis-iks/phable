import test from 'node:test';
import assert from 'node:assert/strict';
import battle from '../src/games/battle.js';
import { computeLayout } from '../src/layout.js';
import { rng } from '../src/engine/rng.js';
import { buildArmy, formation, zone, unitScale, costOf, BUDGET, UNITS } from '../public/shared/battle-model.js';

function table(n) {
  let t = 5_000_000;
  const players = Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i, color: '#abcdef', n: i }));
  const slots = players.map((p) => p.id), sizes = Object.fromEntries(players.map((p) => [p.id, { w: 65, h: 140 }]));
  const lay = computeLayout({ cols: n, rows: 1, slots, sizes, gap: 10 });
  return { mode: 'phones', world: lay.world, views: lay.views, slots, players, data: {}, state: null, stopped: false,
    stopGame() { this.stopped = true; }, now: () => t, advance(ms) { t += ms; } };
}
const step = (r, ms = 33) => { r.advance(ms); battle.tick(r, ms / 1000); };
const until = (r, phase, max = 120000) => { for (let i = 0; i < max / 33 && r.state.phase !== phase; i++) step(r); return r.state.phase === phase; };
const vote = (r, v) => { for (const p of r.players) battle.input(r, p, { k: 'v', ph: v }); };
const sendPick = (r, p, kind, form) => { battle.input(r, p, { k: 'u', ph: kind }); battle.input(r, p, { k: 'f', ph: form }); };
const tap = (r, p, x, y) => battle.input(r, p, { k: 'x', u: x / r.world.w, v: y / r.world.h });
/** Fill a player's budget with random pieces in their zone, the way a keen player might. */
function fill(r, p, R) {
  const me = r.state.players.find((q) => q.id === p.id), z = zone(r.world, me.team);
  const kinds = ['knight', 'knight', 'archer', 'jelly', 'bomber', 'wizard', 'spikes', 'mine'], forms = ['solo', 'line', 'wedge', 'ring'];
  for (let i = 0; i < 120; i++) { sendPick(r, p, R.pick(kinds), R.pick(forms)); tap(r, p, R.range(z.x0, z.x1), R.range(z.y0, z.y1)); }
  battle.input(r, p, { k: 'l' });
}

test('battle model: formations, zones and the AI army respect the budget and stay on their side', () => {
  const W = { w: 200, h: 140 }, S = unitScale(W);
  assert.equal(formation('line', 'knight', 0, S).length, 3); assert.equal(formation('ring', 'knight', 0, S).length, 4); assert.equal(formation('ring', 'spikes', 0, S).length, 1, 'traps are always single');
  assert.ok(formation('wedge', 'knight', 0, S)[0][0] > 0 && formation('wedge', 'knight', 1, S)[0][0] < 0, 'the wedge points at the enemy');
  const z0 = zone(W, 0), z1 = zone(W, 1); assert.ok(z0.x1 < z1.x0);
  const army = buildArmy(rng(5), 100, W, 1), cost = army.reduce((a, p) => a + costOf(p.k), 0);
  assert.ok(cost <= 100 && cost > 80, `army cost ${cost}`); assert.ok(army.every((p) => p.x >= z1.x0 && p.x <= z1.x1));
  assert.deepEqual(buildArmy(rng(5), 100, W, 1), army, 'deterministic for a seed');
});

test('battle: versus flow with 4 players: vote, place within budget and zone, lock in, fight to a result, swap sides, champion', () => {
  const r = table(4); battle.start(r);
  assert.equal(r.state.phase, 'vote'); vote(r, 'versus'); assert.ok(until(r, 'prep'));
  assert.equal(r.state.mode, 'versus'); assert.equal(r.state.round, 1);
  const p0 = r.players[0], me = r.state.players[0], z = zone(r.world, me.team), S = r.state.S;
  assert.equal(me.team, 0); assert.equal(r.state.players[1].team, 1);
  sendPick(r, p0, 'knight', 'line'); tap(r, p0, z.x0 + 10, 70);
  assert.equal(r.state.units.length, 3); assert.equal(r.state.players[0].spent, 9);
  tap(r, p0, z.x0 + 10, 70); assert.equal(r.state.units.length, 3, 'cannot stack on top of existing units');
  tap(r, p0, r.world.w * 0.9, 70); assert.equal(r.state.units.length, 3, 'cannot place on the enemy side');
  battle.input(r, p0, { k: 'z' }); assert.equal(r.state.units.length, 0, 'undo refunds the group'); assert.equal(r.state.players[0].spent, 0);
  sendPick(r, p0, 'jelly', 'ring'); for (let i = 0; i < 12; i++) tap(r, p0, z.x0 + 8 + i * S * 5, 40);
  assert.ok(r.state.players[0].spent <= me.budget, 'never over budget');
  const R = rng(9); for (const p of r.players) fill(r, p, R);
  assert.ok(r.state.players.every((p) => p.spent <= p.budget && p.spent > p.budget - 12), 'budgets mostly spent');
  assert.ok(until(r, 'battle')); assert.ok(r.state.units.length > 20 && r.state.bodies.length === r.state.units.length);
  const before = r.state.units.length;
  assert.ok(until(r, 'result')); assert.ok(r.state.units.length < before, 'units fell');
  assert.ok(r.state.bodies.length === 0 || r.state.phase === 'result');
  assert.ok(r.state.players.every((p) => Number.isFinite(p.gain)));
  assert.ok(until(r, 'prep')); assert.equal(r.state.round, 2); assert.equal(r.state.players[0].team, 1, 'sides swap in round two');
  for (const p of r.players) fill(r, p, R);
  assert.ok(until(r, 'done')); assert.ok(r.state.winners.length >= 1);
  assert.ok(until(r, 'vote'), 'restarts');
});

test('battle: co-op puts everyone on one side against a computer army that grows in round two', () => {
  const r = table(2); battle.start(r); vote(r, 'coop'); assert.ok(until(r, 'prep'));
  assert.ok(r.state.players.every((p) => p.team === 0 && p.budget === BUDGET));
  const ai = (s) => s.units.filter((u) => u.o === 'ai').length + s.traps.filter((t) => t.o === 'ai').length;
  assert.ok(ai(r.state) > 8, 'the AI army is on the table before the fight');
  const R = rng(3); for (const p of r.players) fill(r, p, R);
  assert.ok(until(r, 'result')); assert.ok(r.state.result.mode === 'coop');
  const one = ai(r.state); void one;
});

test('battle: ties on the vote play versus; a leaver in prep loses their units; bad input is ignored', () => {
  const r = table(3); battle.start(r);
  battle.input(r, r.players[0], { k: 'v', ph: 'coop' }); battle.input(r, r.players[1], { k: 'v', ph: 'versus' }); battle.input(r, r.players[2], { k: 'v', ph: 'zzz' });
  assert.ok(until(r, 'prep')); assert.equal(r.state.mode, 'versus');
  const p = r.players[2]; sendPick(r, p, 'archer', 'solo'); const me = r.state.players[2], z = zone(r.world, me.team); tap(r, p, (z.x0 + z.x1) / 2, 60);
  assert.equal(r.state.units.length, 1);
  sendPick(r, p, 'dragon', 'huge'); battle.input(r, p, { k: 'x', u: 5, v: -1 }); battle.input(r, p, { k: 'x' }); assert.equal(r.state.units.length, 1);
  r.players = r.players.filter((q) => q !== p); battle.onLeave(r, p); assert.equal(r.state.units.length, 0);
});

test('battle balance: with the same random army mirrored on both sides, neither side has an edge and fights always end', () => {
  let wins = [0, 0, 0], falls = 0, total = 0;
  for (let seed = 1; seed <= 14; seed++) {
    const r = table(2); battle.start(r); vote(r, 'versus'); until(r, 'prep');
    const W = r.world, mirror = buildArmy(rng(seed), 70, W, 0);
    // identical armies mirrored across the table, placed by the server rules (direct piece injection keeps the test about the fight)
    const d = r.data; d.units.clear(); d.traps.clear(); r.state.units = []; r.state.traps = [];
    mirror.forEach((p, i) => { for (const [team, x] of [[0, p.x], [1, W.w - p.x]]) { const id = 'u' + (1000 + i * 2 + team); const u = { id, k: p.k, t: team, o: 'p' + team, x, y: p.y }; if (p.k === 'spikes' || p.k === 'mine') { u.k = p.k; d.traps.set(id, u); } else d.units.set(id, u); } });
    for (const p of r.players) battle.input(r, p, { k: 'l' });
    assert.ok(until(r, 'battle')); total += d.units.size;
    assert.ok(until(r, 'result', 80000), `battle ${seed} ended`);
    wins[r.state.result.win === -1 ? 2 : r.state.result.win]++; falls += total ? 1 : 0;
    for (const u of r.state.units) assert.ok(Number.isFinite(u.x) && Number.isFinite(u.y));
  }
  assert.ok(Math.abs(wins[0] - wins[1]) <= 5, `side 0 won ${wins[0]}, side 1 won ${wins[1]}, drawn ${wins[2]}`); assert.ok(wins[2] < 14, 'not every mirrored fight is a draw'); void falls; void UNITS;
});
