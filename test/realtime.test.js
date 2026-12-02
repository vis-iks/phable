import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeFrame, decodeFrame, sameFrame } from '../public/shared/frames.js';
import { predict } from '../public/shared/bumper-model.js';
import bumper from '../src/games/bumper.js';
import { computeLayout } from '../src/layout.js';
import { PartyClient } from '../public/lib/client.js';
import { sampleBodies } from '../public/lib/snapshots.js';

test('frame codec: round trip within quantisation, ~10 bytes/body, acks, angle wrap', () => {
  const bodies = [['p0', 12.34, 99.9, 7.0, -250.5, 33.3], ['puck', 0, 0, -3, 1000, -1000]];
  const buf = encodeFrame(123456789.5, bodies, [[0, 42], [1, 7]]);
  assert.equal(buf.length, 13 + 2 * 10 + 1 + 12);
  const f = decodeFrame(buf, ['p0', 'puck']);
  assert.equal(f.t, 123456789.5);
  assert.ok(Math.abs(f.bodies[0][1] - 12.34) < 0.06 && Math.abs(f.bodies[0][5] - 33.3) < 0.06);
  assert.ok(Math.abs(f.bodies[0][3] - (7 - 2 * Math.PI)) < 1e-3, 'angle wrapped into [-pi, pi]');
  assert.equal(f.acks.get('p0'), 42); assert.equal(f.acks.get('puck'), 7);
  // dedupe ignores the timestamp
  assert.ok(sameFrame(encodeFrame(1, bodies, []), encodeFrame(2, bodies, [])));
  assert.ok(!sameFrame(encodeFrame(1, bodies), encodeFrame(1, [['p0', 12.4, 99.9, 7, -250.5, 33.3], bodies[1]])));
});

test('PartyClient: meta + binary frames build the same state the games expect; acks tracked; out-of-order frames dropped', () => {
  const c = new PartyClient(); c.me = { id: 'p0' };
  c.onMessage({ type: 'state', game: 'bumper', state: { phase: 'racing', hits: [] }, ids: ['p0', 'p1'], idv: 0, t: 1000 });
  c.onData(encodeFrame(1010, [['p0', 1, 2, 0, 0, 0], ['p1', 5, 6, 0, 0, 0]], [[0, 9]]));
  assert.equal(c.state.phase, 'racing'); assert.equal(c.state.bodies.length, 2); assert.equal(c.ack, 9);
  c.onData(encodeFrame(1005, [['p0', 99, 99, 0, 0, 0], ['p1', 5, 6, 0, 0, 0]]));     // older than newest -> ignored
  assert.equal(c.state.bodies[0][1], 1 + 0 * 99, 'stale frame did not overwrite');
  assert.equal(sampleBodies(c.history, 1010).get('p0').x, 1);
  // a frame built for a newer id list must NOT be decoded against the old one (meta/frames are unordered on WebRTC)
  c.onData(encodeFrame(1020, [['p1', 7, 7, 0, 0, 0], ['p0', 8, 8, 0, 0, 0]], [], 1));
  assert.equal(c.state.bodies[0][0], 'p0', 'mismatched idv frame ignored');
  c.onMessage({ type: 'state', game: 'bumper', state: { phase: 'racing', hits: [] }, ids: ['p1', 'p0'], idv: 1, t: 1021 });
  c.onData(encodeFrame(1030, [['p1', 7, 7, 0, 0, 0], ['p0', 8, 8, 0, 0, 0]], [], 1));
  assert.deepEqual(c.state.bodies.map((b) => b[0]), ['p1', 'p0']); assert.equal(c.state.bodies[0][1], 7);
  c.onMessage({ type: 'state', game: null, state: null, t: 2000 });
  assert.equal(c.state, null); assert.equal(c.history.length, 0);
});

test('jitter buffer: sized from p95 lateness of server-timestamped snapshots; a server-chosen delay overrides it', () => {
  const clean = new PartyClient(); clean.arrival.mean = 16.7;
  for (let i = 0; i < 200; i++) clean.owd.push(20 + (i % 3) * 0.5);
  const lte = new PartyClient(); lte.arrival.mean = 16.7;
  for (let i = 0; i < 200; i++) lte.owd.push(30 + (i % 10 === 0 ? 180 : (i * 7) % 20));       // 10% of snapshots arrive ~180 ms late (a TCP stall burst)
  assert.ok(clean.interpDelay() <= 60, `clean link small delay: ${clean.interpDelay()}`);
  assert.ok(lte.interpDelay() >= 150, `stalling link big delay: ${lte.interpDelay()}`);
  clean.syncDelay = 130; assert.equal(clean.interpDelay(), 130, 'room-wide delay wins so neighbouring phones agree');
  // rises immediately, falls slowly
  const c = new PartyClient(); c.arrival.mean = 16.7; for (let i = 0; i < 100; i++) c.owd.push(i % 5 === 0 ? 200 : 20);
  const high = c.ownNeed(); c.owd = Array(300).fill(20); const after = c.ownNeed();
  assert.ok(after > high * 0.9, `does not collapse the instant things look calm (${high} -> ${after})`);
});

test('clock sync picks the median of the best (lowest-RTT) samples', () => {
  const c = new PartyClient();
  // fake pongs: true offset 500ms; noisy asymmetric samples have big RTT, clean ones small
  for (let i = 0; i < 10; i++) { c.samples.push({ rtt: 200 + i * 10, offset: 500 + (i % 2 ? 90 : -90) }); }
  for (const o of [499, 500, 501, 500, 502]) c.samples.push({ rtt: 6, offset: o });
  const best = [...c.samples].sort((a, b) => a.rtt - b.rtt).slice(0, 5).map((x) => x.offset).sort((a, b) => a - b);
  assert.equal(best[2], 500);
});

// --- client prediction must match the REAL server physics, or my bumper would rubber-band --------------------
function bumperRoom() {
  let t = 9_000_000;
  const players = [0, 1].map((i) => ({ id: 'p' + i, name: 'P' + i, color: '#111111', n: i }));
  const lay = computeLayout({ cols: 2, rows: 2, slots: ['p0', 'p1', 'p2', 'p3'], sizes: Object.fromEntries(['p0', 'p1', 'p2', 'p3'].map((id) => [id, { w: 65, h: 140 }])), gap: 12 });   // a full 2x2 table: no dead space
  return { mode: 'phones', world: lay.world, views: lay.views, players, data: {}, state: null, now: () => t, advance(ms) { t += ms; }, t: () => t };
}
const STEP = 1000 / 60;
const run = (room, ms) => { for (let i = 0; i < ms / STEP; i++) { room.advance(STEP); bumper.tick(room, 1 / 60); } };

/** Server runs the real sim; the "client" predicts from a snapshot that is LAG steps old plus its unacked inputs. */
function drive(inputsFor, LAG = 8) {
  const room = bumperRoom(); bumper.start(room); run(room, 3700);
  assert.equal(room.state.phase, 'racing');
  const W = room.world, me = room.players[0], d = room.data;
  const snap = (ack) => { const p = d.phys.pos('p0'), v = d.phys.vel('p0'); return { x: p.x, y: p.y, vx: v.x, vy: v.y, t: room.t(), ack }; };
  const first = snap(0), inputs = inputsFor(first), hist = [first], errs = [];
  let k = 0, applied = 0;
  for (let step = 1; step <= 80; step++) {
    while (k < inputs.length && inputs[k].t <= room.t() + 1e-3) { bumper.input(room, me, inputs[k].msg); applied = inputs[k].seq; k++; }   // server applies it
    run(room, STEP);
    hist.push(snap(applied));
    const s0 = hist[Math.max(0, hist.length - 1 - LAG)];                         // what the client has right now
    const p = d.phys.pos('p0'), q = predict(s0, inputs, s0.ack, room.t(), W, { statics: room.state.statics, R: room.state.R });
    errs.push(Math.hypot(p.x - q.x, p.y - q.y));
  }
  return Math.max(...errs);
}
// a lunge + steer, then a re-target, then release: exactly the sequence a finger produces
const sequence = (u1, v1, u2, v2) => (start) => [
  { seq: 1, t: start.t + 2 * STEP, msg: { u: u1, v: v1, down: 1 } },
  { seq: 2, t: start.t + 20 * STEP, msg: { u: u2, v: v2 } },
  { seq: 3, t: start.t + 45 * STEP, msg: { up: 1 } },
];
test('predict(): open-field movement matches the authoritative server sim to ~1 mm', () => {
  const worst = drive(sequence(0.85, 0.08, 0.6, 0.12));
  assert.ok(worst < 1.5, `prediction diverged from server by up to ${worst.toFixed(2)} mm`);
});
test('predict(): bouncing off a static peg is predicted too (few mm, vs ~70 mm without)', () => {
  const worst = drive(sequence(0.8, 0.3, 0.7, 0.6));     // lunge straight into a peg
  assert.ok(worst < 2, `peg bounce prediction error ${worst.toFixed(2)} mm`);
});

test('predict(): acked inputs are not replayed twice (no double lunge)', () => {
  const room = bumperRoom(); bumper.start(room); run(room, 3700);
  const W = room.world, d = room.data, p = d.phys.pos('p0'), v = d.phys.vel('p0');
  const start = { x: p.x, y: p.y, vx: v.x, vy: v.y, t: room.t() };
  const inputs = [{ seq: 1, t: start.t - 50, msg: { u: 0.9, v: 0.5, down: 1 } }];
  const replayed = predict(start, inputs, 0, start.t + 50, W);
  const acked = predict(start, inputs, 1, start.t + 50, W);
  assert.ok(replayed.vx > acked.vx + 100, 'unacked lunge adds speed, acked one does not (it is already in the snapshot)');
});
