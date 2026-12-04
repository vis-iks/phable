import test from 'node:test';
import assert from 'node:assert/strict';
import joust, { JOUST } from '../src/games/joust.js';
import { computeLayout } from '../src/layout.js';
import {
  COUCH,
  MAX_HOLD_EVENTS,
  MAX_MARKS,
  PRESS_WINDOWS,
  QUINTAIN,
  SPECIES_KEYS,
  STRIKES,
  TRACK,
  couchAt,
  laneNeed,
  resolveDuel,
  starter,
  stats,
  strikeOf,
} from '../public/shared/joust-model.js';
import { CUE_MS, MEET_WIDTH, READABLE_UNIT, cueOf, lanePlaces, meetOf, pose, trackLayout, TRACK_MARGIN } from '../public/games/joust.ui.js';
import { MAX_STAINS, spatter, stains } from '../public/games/joust.blood.js';

/** Server time advances by this much per tick in these tests, ms. */
const TICK_MS = 25;
/** When the knights of the made-up duels of these tests meet, ms. */
const MEET = 100_000;

/** A room as the engine sees it: n phones in a row, and a clock the test turns by hand. */
function table(n, cols = n, rows = 1) {
  let time = 9_000_000;
  const players = Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i, color: '#abcdef', n: i }));
  const slots = players.map((p) => p.id);
  const sizes = Object.fromEntries(players.map((p) => [p.id, { w: 65, h: 140 }]));
  const layout = computeLayout({ cols, rows, slots, sizes, gap: 10 });
  return {
    mode: 'phones',
    world: layout.world,
    views: layout.views,
    layout: { cols, rows },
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

/** Run the game until `done(state)` (or `max` ms have passed). Returns whether it got there. */
function until(room, done, max = 90000) {
  const test = typeof done === 'string' ? (s) => s.phase === done : done;
  for (let i = 0; i < max / TICK_MS && !test(room.state); i++) step(room);
  return test(room.state);
}

/** Everybody locks in, and the game runs on to the charge. */
function rideOut(room) {
  assert.ok(until(room, 'setup'));
  for (const player of room.players) joust.input(room, player, { k: 'l' });
  assert.ok(until(room, 'charge'));
}

/** A press this many ms before the meet, held from then on. */
const pressed = (lead) => [[MEET - lead, 1]];

test('joust timing: no touch is a weak blow the knight makes himself; the windows are as documented', () => {
  const none = strikeOf([], MEET);
  assert.equal(none.q, 'auto');
  assert.ok(none.hit, 'a player who does nothing still strikes');
  assert.equal(none.power, STRIKES.late.power);
  assert.ok(none.power < 1 && none.wobble > 1, 'worse than a plain strike');

  // the perfect window: the lance is set between 40 ms after and 200 ms before the meet
  const [perfectFrom, perfectTo] = PRESS_WINDOWS.perfect;
  assert.equal(perfectFrom - perfectTo, 240, 'a quarter of a second');
  for (let lead = perfectTo; lead <= perfectFrom; lead += 20) assert.equal(strikeOf(pressed(lead), MEET).q, 'perfect');
  for (let lead = perfectFrom + 20; lead <= PRESS_WINDOWS.good[0]; lead += 20) {
    assert.equal(strikeOf(pressed(lead), MEET).q, 'good');
  }
  assert.equal(strikeOf(pressed(perfectTo - 20), MEET).q, 'late');
  assert.equal(strikeOf(pressed(PRESS_WINDOWS.good[0] + 20), MEET).q, 'early');

  // better timing never makes the strike worse
  const perfect = strikeOf(pressed(580), MEET);
  const good = strikeOf(pressed(1000), MEET);
  const early = strikeOf(pressed(1600), MEET);
  const tired = strikeOf(pressed(6000), MEET);
  const late = strikeOf(pressed(300), MEET);
  assert.ok(perfect.power > good.power && good.power > early.power && early.power >= tired.power);
  assert.ok(perfect.wobble < good.wobble && good.wobble < early.wobble && early.wobble < tired.wobble);
  assert.ok(tired.power >= 0.85, 'an arm that is tired is weaker, not useless');
  assert.ok(late.hit && late.power < none.power + 1e-9, 'late: glancing');
  // the knight has lowered it himself by then: pressing later than that is no worse than not pressing
  assert.equal(strikeOf(pressed(40), MEET).power, none.power);

  // letting go raises the lance again: a lance that is up at the meet misses
  const letGo = strikeOf(
    [
      [MEET - 1500, 1],
      [MEET - 300, 0],
    ],
    MEET,
  );
  assert.equal(letGo.hit, false);
  assert.equal(letGo.q, 'late');
  // letting go earlier leaves it to the knight, and he is never better than late
  for (let lead = 450; lead < 1400; lead += 50) {
    const left = strikeOf(
      [
        [MEET - 1500, 1],
        [MEET - lead, 0],
      ],
      MEET,
    );
    assert.equal(left.q, 'late', `let go ${lead} ms before`);
    assert.ok(left.power <= none.power);
  }
});

test('joust timing: the lance swings down in half a second and up again; the cue marks the same windows', () => {
  assert.equal(couchAt(pressed(1000), MEET - 1000, MEET).c, 0);
  assert.ok(Math.abs(couchAt(pressed(1000), MEET - 750, MEET).c - 0.5) < 1e-9);
  assert.equal(couchAt(pressed(1000), MEET - 500, MEET).c, 1);
  assert.equal(couchAt([], MEET - COUCH.autoMs - 1, MEET).c, 0, 'upright until the knight lowers it himself');
  assert.ok(couchAt([], MEET, MEET).c < 1, 'which is too late to set it');

  // whoever presses while the cue says good or perfect gets at least that
  assert.ok(CUE_MS > PRESS_WINDOWS.good[0], 'the ring starts closing before the window opens');
  for (let lead = 0; lead <= 3000; lead += 10) {
    const cue = cueOf(MEET - lead, MEET);
    const q = strikeOf(pressed(lead), MEET).q;
    if (cue.zone === 'perfect') assert.equal(q, 'perfect', `lead ${lead}`);
    if (cue.zone === 'good') assert.equal(q, 'good', `lead ${lead}`);
    if (cue.zone === 'late') assert.equal(q, 'late', `lead ${lead}`);
    assert.ok(cue.ring >= 0 && cue.ring <= 1);
  }
  // the cue is in time, so it is the same for the fastest and the slowest mount
  assert.deepEqual(cueOf(5000 - 800, 5000).good, cueOf(90000 - 800, 90000).good);
});

test('joust skill: the lance follows timing, the mount does not; a better strike wins more often', () => {
  const [ga, gb] = [starter('goose'), starter('goose')];
  let better = 0;
  let worse = 0;
  for (let seed = 1; seed <= 400; seed++) {
    const perfect = strikeOf(pressed(580), MEET);
    const absent = strikeOf([], MEET);
    const duel = resolveDuel(ga, gb, seed, [], [], { a: perfect, b: absent });
    assert.equal(duel.a.q, 'perfect');
    assert.equal(duel.b.q, 'auto');
    if (duel.outcome === 'a' || duel.outcome === 'clashA') better++;
    if (duel.outcome === 'b' || duel.outcome === 'clashB') worse++;
    // the same seed and the same strikes: the same duel, whoever works it out
    assert.deepEqual(resolveDuel(ga, gb, seed, [], [], { a: perfect, b: absent }), duel);
  }
  assert.ok(better > worse * 1.3, `perfect ${better} : absent ${worse}`);
  assert.ok(worse > 20, 'the absent player still wins some');
});

test('joust server: a duel is decided when its knights meet, from the touches the server has', () => {
  const room = table(2);
  joust.start(room);
  assert.equal(room.state.phase, 'howto');
  rideOut(room);
  const [p0, p1] = room.players;
  const lane = room.state.lanes[0];
  const duel = lane.duel;
  assert.ok(duel.ga && duel.gb && duel.impactT > 0 && duel.aims, 'the approach is fixed when the charge starts');
  assert.equal(duel.outcome, undefined, 'the outcome is not');
  assert.deepEqual(duel.holds, { a: [], b: [] });
  const meet = duel.t0 + duel.impactT * 1000;
  const who = { a: lane.a === 'p0' ? p0 : p1, b: lane.b === 'p0' ? p0 : p1 };

  // a presses in the perfect window; b says he pressed long ago, and a second ago in the future: both bounded
  assert.ok(until(room, () => room.now() >= meet - 600));
  joust.input(room, who.a, { k: 'h', down: true, t: room.now() - 20 });
  joust.input(room, who.b, { k: 'h', down: true, t: room.now() - 5000 });
  let holds = room.state.lanes[0].duel.holds;
  assert.equal(holds.a[0][0], room.now() - 20, 'a touch is credited at the time the phone says, a little back');
  assert.equal(holds.b[0][0], room.now() - COUCH.creditMs, 'but never further back than the credit');
  joust.input(room, who.b, { k: 'h', down: true, t: room.now() }); // down twice: ignored
  joust.input(room, who.b, { k: 'h', up: true, t: room.now() + 1000 });
  holds = room.state.lanes[0].duel.holds;
  assert.equal(holds.b.length, 2);
  assert.equal(holds.b[1][0], room.now(), 'and never in the future');
  joust.input(room, { id: 'ghost' }, { k: 'h', down: true });
  for (let i = 0; i < 3 * MAX_HOLD_EVENTS; i++) joust.input(room, who.b, { k: 'h', down: i % 2 === 0, up: i % 2 === 1 });
  assert.ok(room.state.lanes[0].duel.holds.b.length <= MAX_HOLD_EVENTS, 'a phone cannot fill the state');

  assert.ok(until(room, () => room.now() >= meet - TICK_MS));
  assert.equal(room.state.lanes[0].duel.outcome, undefined, 'not before they meet');
  assert.ok(until(room, (s) => !!s.lanes[0].duel.outcome, 1000));
  assert.ok(room.now() >= meet + COUCH.settleMs && room.now() <= meet + COUCH.settleMs + 2 * TICK_MS);
  const decided = room.state.lanes[0].duel;
  assert.equal(decided.a.q, 'perfect');
  // what the server decided is what anybody gets from the same touches
  const again = resolveDuel(decided.ga, decided.gb, decided.seed, [], [], {
    a: strikeOf(decided.holds.a, meet),
    b: strikeOf(decided.holds.b, meet),
  });
  assert.deepEqual([decided.a, decided.b, decided.outcome], [again.a, again.b, again.outcome]);
  // a touch after the decision changes nothing
  const before = JSON.stringify(decided);
  joust.input(room, who.a, { k: 'h', up: true });
  assert.equal(JSON.stringify(room.state.lanes[0].duel), before);
  assert.equal(room.state.marks.length, 1, 'and the duel has left its mark on the field');

  // every phone draws the duel from the same state: the picture depends on nothing else
  const copy = JSON.parse(before);
  for (const t of [meet - 300, meet + 100, meet + 900]) {
    assert.deepEqual(pose(copy, 'a', t), pose(decided, 'a', t));
    assert.deepEqual(pose(copy, 'b', t), pose(decided, 'b', t));
  }
  assert.ok(until(room, 'result'));
  assert.ok(room.state.players.every((p) => p.coin >= 2));
});

test('joust server: players who never touch their phone still joust; the game cannot stall', () => {
  const room = table(4);
  joust.start(room);
  assert.ok(until(room, 'result', 60000), 'how-to, fitting room and charge all run out by themselves');
  for (const lane of room.state.lanes) {
    assert.equal(lane.duel.a.q, 'auto');
    assert.equal(lane.duel.b.q, 'auto');
    assert.ok(lane.duel.outcome);
  }
});

test('joust loop: the how-to is shown once per room and can be tapped away; AGAIN starts a new game from zero', () => {
  const room = table(2);
  joust.start(room);
  assert.equal(room.state.phase, 'howto');
  joust.input(room, room.players[0], { k: 's' });
  step(room);
  assert.equal(room.state.phase, 'howto', 'waits for both');
  assert.deepEqual(room.state.skipped, ['p0']);
  joust.input(room, room.players[1], { k: 's' });
  step(room);
  assert.equal(room.state.phase, 'intro');
  for (let round = 1; round <= JOUST.rounds; round++) {
    assert.ok(until(room, (s) => s.phase === 'vs' && s.round === round));
    assert.ok(until(room, 'charge'));
    assert.ok(until(room, 'result'));
  }
  assert.ok(until(room, 'done'));
  assert.equal(room.state.marks.length, JOUST.rounds, 'one mark per duel');
  assert.ok(room.state.podium.length === 2 && room.state.winners.length >= 1);
  const total = room.state.players.reduce((sum, p) => sum + p.score, 0);
  assert.ok(total > 0);
  // AGAIN is not taken before the ceremony has been seen, and needs everybody
  for (const player of room.players) joust.input(room, player, { k: 'a' });
  step(room);
  assert.equal(room.state.phase, 'done');
  assert.ok(until(room, (s) => s.phase !== 'done', JOUST.againMs + 500));
  assert.ok(until(room, 'intro', 500), 'no how-to the second time');
  assert.equal(room.state.round, 1);
  assert.deepEqual(room.state.marks, [], 'a clean field');
  assert.ok(room.state.players.every((p) => p.score === 0));
});

test('joust solo: a player alone rides against a bot that is not a phone', () => {
  const room = table(1);
  joust.start(room);
  assert.ok(until(room, 'setup'));
  assert.equal(room.players.length, 1, 'the bot is not a device');
  const bot = room.state.players.find((p) => p.bot);
  assert.ok(bot && bot.name === 'BOT');
  assert.equal(room.state.players.length, 2);
  assert.deepEqual([room.state.lanes.length, room.state.lanes[0].a, room.state.lanes[0].b], [1, 'p0', bot.id]);
  joust.input(room, room.players[0], { k: 'l' });
  assert.ok(until(room, 'charge', JOUST.setupMs), 'the bot locks in by itself');
  assert.ok(until(room, 'result'));
  const duel = room.state.lanes[0].duel;
  assert.ok(duel.holds.b.length >= 1, 'the bot holds too');
  assert.notEqual(duel.b.q, 'auto');
  assert.ok(until(room, 'done', 400000));
  assert.ok(room.state.podium.includes(bot.id));
  // somebody joins: the bot goes
  room.players.push({ id: 'p9', name: 'P9', color: '#123456', n: 1 });
  joust.input(room, room.players[0], { k: 'a' });
  joust.input(room, room.players[1], { k: 'a' });
  assert.ok(until(room, 'setup'));
  assert.ok(room.state.players.every((p) => !p.bot));
});

test('joust bye: the odd player rides at the quintain, with the same hold, for coins', () => {
  const room = table(3);
  joust.start(room);
  rideOut(room);
  const index = room.state.lanes.findIndex((lane) => lane.b === null);
  const lane = room.state.lanes[index];
  assert.equal(lane.duel.gb, null);
  assert.deepEqual(meetOf(lane.duel).b, QUINTAIN.x);
  const meet = lane.duel.t0 + lane.duel.impactT * 1000;
  assert.ok(until(room, () => room.now() >= meet - 580));
  const rider = room.players.find((p) => p.id === lane.a);
  joust.input(room, rider, { k: 'h', down: true });
  assert.ok(until(room, 'result'));
  const duel = room.state.lanes[index].duel;
  assert.equal(duel.outcome, 'practice');
  assert.equal(duel.a.q, 'perfect');
  const mine = room.state.players.find((p) => p.id === lane.a);
  assert.equal(mine.gain, 2, 'a bye is worth what it always was');
  if (duel.a.hit) assert.equal(duel.coins, QUINTAIN.coins.perfect);
  assert.equal(mine.coin, 2 + mine.gain + (duel.coins || 0));
  assert.equal(room.state.marks.length, 1, 'a quintain does not bleed');
});

test('joust leaving: somebody leaving in the middle of a charge does not stall the round', () => {
  const room = table(4);
  joust.start(room);
  rideOut(room);
  const gone = room.state.lanes[0].b;
  room.players = room.players.filter((p) => p.id !== gone);
  joust.onLeave(room, { id: gone });
  assert.ok(until(room, 'result'));
  assert.ok(room.state.lanes.every((lane) => !lane.duel || lane.duel.outcome));
  assert.ok(until(room, 'setup'));
  assert.equal(room.state.round, 2);
  assert.ok(!room.state.players.some((p) => p.id === gone));
  // and all but one leaving leaves a game for one, with a bot
  for (const player of room.players.slice(1)) joust.onLeave(room, player);
  room.players = room.players.slice(0, 1);
  assert.ok(until(room, (s) => s.phase === 'setup' && s.round === 3));
  assert.ok(room.state.players.some((p) => p.bot));
});

/** The tables the lanes have to fit: 2 to 8 phones in a row and in a column. */
const TABLES = [2, 3, 4, 5, 6, 7, 8].flatMap((n) => [
  { name: `row of ${n}`, n, cols: n, rows: 1 },
  { name: `column of ${n}`, n, cols: 1, rows: n },
]);

test('joust lanes: the tallest mount with its knight, an upright lance and its hop fits its lane on every table', () => {
  const mounts = SPECIES_KEYS.map((key) => starter(key));
  const need = laneNeed(mounts);
  const tallest = Math.max(...mounts.map((g) => stats(g).h + stats(g).hop));
  assert.ok(need > tallest + 5, 'the knight and his lance are counted');
  for (const t of TABLES) {
    const room = table(t.n, t.cols, t.rows);
    const lanes = Math.ceil(t.n / 2);
    const layout = trackLayout(room.world, lanes, need);
    for (let lane = 0; lane < lanes; lane++) {
      const top = layout.groundY(lane) - need * layout.unit;
      assert.ok(top >= lane * layout.laneHeight - 1e-6, `${t.name}: lane ${lane} is high enough`);
      assert.ok(layout.groundY(lane) < layout.bottomY(lane));
    }
    // never bigger than the table allows: its length, or on a narrow table the width of the meeting
    const wide = Math.max(layout.full, Math.min(READABLE_UNIT, (room.world.w - 2 * TRACK_MARGIN) / MEET_WIDTH));
    assert.ok(layout.unit <= wide + 1e-9, t.name);
    if (t.cols > 1) assert.ok(layout.unit <= layout.full + 1e-9, `${t.name}: a row is as it was`);
    assert.ok(layout.unit > 0);

    // the knights start at the ends of the table and meet true to scale, so that the lances reach
    const [ga, gb] = [starter('goose'), starter('snail')];
    for (const seed of [1, 2, 3]) {
      const duel = { ...resolveDuel(ga, gb, seed), ga, gb, t0: 0, holds: { a: [], b: [] } };
      const meet = meetOf(duel);
      const places = lanePlaces(layout, meet);
      assert.ok(Math.abs(places.x('a', 0) - TRACK_MARGIN) < 1e-6, t.name);
      assert.ok(Math.abs(places.x('b', TRACK) - (room.world.w - TRACK_MARGIN)) < 1e-6, t.name);
      assert.ok(places.x('a', meet.a) >= TRACK_MARGIN && places.x('b', meet.b) <= room.world.w - TRACK_MARGIN);
      const gap = places.x('b', meet.b) - places.x('a', meet.a);
      assert.ok(Math.abs(gap - (meet.b - meet.a) * layout.unit) < 1e-6, `${t.name}: they meet`);
      // each knight only ever rides forward
      assert.ok(places.x('a', meet.a) > places.x('a', 0) && places.x('b', meet.b) < places.x('b', TRACK));
    }
  }
});

/** A made-up mark: a clean hit both ways with a fall on each side. */
const markOf = (round, lane, seed) => [round, lane, 4, 22, seed, 44 + (seed % 9), 5, 7, 3, 2, 30, 80];

test('joust stains: the same mark gives the same stains on every phone, inside the field, and never too many', () => {
  const mark = markOf(1, 2, 4711);
  assert.deepEqual(spatter(mark), spatter([...mark]));
  assert.notDeepEqual(spatter(mark), spatter(markOf(1, 2, 4712)));
  assert.ok(spatter(mark).length > spatter([1, 2, 4, 22, 4711, 50, 5, 7, 1, 0, -1, -1]).length, 'by how hard the hit was');
  assert.equal(spatter([1, 2, 4, 22, 4711, 50, 5, 7, 0, 0, -1, -1]).length, 0, 'a miss leaves nothing');

  for (const t of TABLES) {
    const { world } = table(t.n, t.cols, t.rows);
    const marks = [markOf(1, 0, 5), markOf(2, 1, 6), markOf(3, 3, 7)];
    const field = stains(marks, world, 3);
    assert.deepEqual(field, stains(JSON.parse(JSON.stringify(marks)), { ...world }, 3));
    assert.ok(field.length > 20);
    for (const stain of field) {
      assert.ok(stain.x >= 0 && stain.x <= world.w && stain.y >= 0 && stain.y <= world.h, t.name);
    }
    // a stain stays in the lane of its duel
    const laneHeight = world.h / 4;
    for (const stain of stains([marks[1]], world, 3)) {
      assert.ok(stain.y >= laneHeight && stain.y <= 2 * laneHeight, t.name);
    }
    // older stains have dried
    assert.ok(field.some((stain) => stain.age === 2) && field.some((stain) => stain.age === 0));
  }

  const { world } = table(8);
  const many = Array.from({ length: 3 * MAX_MARKS }, (_, i) => markOf(1 + (i % 5), i % 4, 100 + i));
  assert.ok(stains(many, world, 5).length <= MAX_STAINS);
  assert.deepEqual(stains(many, world, 5), stains(many.slice(-MAX_MARKS), world, 5), 'only the newest marks count');
  assert.ok(JSON.stringify(many.slice(-MAX_MARKS)).length < 1600, 'and they are small in the state');
});

test('joust stains: a full table of eight keeps its marks capped over a whole game', () => {
  const room = table(8);
  joust.start(room);
  let most = 0;
  for (let round = 1; round <= JOUST.rounds; round++) {
    assert.ok(until(room, (s) => s.phase === 'result' && s.round === round, 60000));
    most = Math.max(most, room.state.marks.length);
    assert.equal(room.state.marks.length, Math.min(MAX_MARKS, 4 * round));
    assert.ok(room.state.marks.every((mark) => mark.length === 12 && mark.every(Number.isFinite)));
  }
  assert.ok(most <= MAX_MARKS);
});
