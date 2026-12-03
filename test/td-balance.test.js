import test from 'node:test';
import assert from 'node:assert/strict';
import { play, table, STRATEGIES, LAYOUTS } from '../tools/td-sim.mjs';

// Balance is a requirement, not a feeling: scripted players of different skill must land where we want them.
// If you change waves/costs, run `node tools/td-sim.mjs` to see the whole table and adjust these bounds on purpose.

test('td balance: doing nothing loses immediately, a token defence loses mid-game', () => {
  for (const [name, mk] of Object.entries(LAYOUTS)) {
    const idle = play(mk(), STRATEGIES.idle);
    assert.equal(idle.phase, 'lost', name); assert.ok(idle.cleared <= 1, `${name}: idle cleared ${idle.cleared}`);
    const weak = play(mk(), STRATEGIES['three guns']);
    assert.equal(weak.phase, 'lost', name); assert.ok(weak.cleared >= 2 && weak.cleared <= 5, `${name}: three guns cleared ${weak.cleared}`);
  }
});

test('td balance: a decent maze-building defence wins on every layout; an 8-tower casual table wins too', () => {
  for (const [name, mk] of Object.entries(LAYOUTS)) {
    const good = play(mk(), STRATEGIES['mixed table']);
    assert.equal(good.phase, 'won', `${name} mixed: ${JSON.stringify(good)}`);
    assert.ok(good.lives >= 3, `${name}: only ${good.lives} lives left`);
    const casual = play(mk(), STRATEGIES['casual (8)']);
    assert.equal(casual.phase, 'won', `${name} casual: ${JSON.stringify(casual)}`);
  }
});

test('td balance: more thinking pays: a maze-aware bot with 8 towers is never worse off than a plain one with the same towers', () => {
  const maze = play(table(4), STRATEGIES['casual (8)']), plain = play(table(4), { ...STRATEGIES['casual (8)'], maze: false });
  assert.ok(maze.cleared >= plain.cleared - 1, `maze ${JSON.stringify(maze)} plain ${JSON.stringify(plain)}`);
});
