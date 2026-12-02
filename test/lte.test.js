import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { PartyClient, WsTransport } from '../public/lib/client.js';
import { sampleBodies } from '../public/lib/snapshots.js';
import { startProxy } from '../tools/netsim.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const q = (a, p) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))];
const SCREEN = { w: 300, h: 600, pxPerMm: 5.6 };

test('two phones on different (simulated) LTE links render the SAME server instant; a dropped link resumes its seat', { timeout: 60000 }, async () => {
  const PORT = 3918;
  const srv = spawn('node', ['server.js'], { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
  const target = `ws://localhost:${PORT}/ws`;
  // A: decent LTE (RTT ~ 55 ms)   B: poor LTE (RTT ~ 110 ms, jittery, occasional stalls)
  const pa = startProxy({ port: 4101, target, up: { base: 30, jitter: 8 }, down: { base: 25, jitter: 8 } });
  const pb = startProxy({ port: 4102, target, up: { base: 55, jitter: 25, stallP: 0.002, stallMs: 400 }, down: { base: 45, jitter: 25, stallP: 0.002, stallMs: 400 } });
  const A = new PartyClient({ makeTransport: () => new WsTransport('ws://localhost:4101/ws') });
  const B = new PartyClient({ makeTransport: () => new WsTransport('ws://localhost:4102/ws') });
  try {
    await sleep(800);
    await A.connect({ type: 'hello', create: 'phones', screen: SCREEN });
    await B.connect({ type: 'hello', room: A.me.code, screen: SCREEN });
    await sleep(300);
    A.send('startGame', { id: 'bumper' });
    await sleep(4300);                                                       // countdown
    assert.equal(A.game, 'bumper');

    // both players keep lunging around so bodies move continuously
    const drive = setInterval(() => {
      for (const c of [A, B]) c.sendInput({ u: 0.2 + Math.random() * 0.6, v: 0.2 + Math.random() * 0.6, down: 1 });
    }, 700);
    const dt = [], dpos = [], ownDiff = [];
    for (let i = 0; i < 100; i++) {                                          // 10 s, sampled every 100 ms
      await sleep(100);
      const tA = A.now() - A.interpDelay(), tB = B.now() - B.interpDelay();
      dt.push(Math.abs(tA - tB));
      ownDiff.push(Math.abs((A.now() - A.ownNeed()) - (B.now() - B.ownNeed())));   // what would happen if each phone chose its own delay
      const pA = sampleBodies(A.history, tA).get(A.me.id), pB = sampleBodies(B.history, tB).get(A.me.id);
      if (pA && pB) dpos.push(Math.hypot(pA.x - pB.x, pA.y - pB.y));
    }
    clearInterval(drive);
    const rdA = A.interpDelay(), rdB = B.interpDelay();
    console.log(`  needs: A ${A.ownNeed().toFixed(0)} ms, B ${B.ownNeed().toFixed(0)} ms | room-wide delay A=${rdA} B=${rdB} (set by ${A.syncWho})`);
    console.log(`  render-time mismatch between phones: median ${q(dt, .5).toFixed(1)} ms, p95 ${q(dt, .95).toFixed(1)} ms (if each chose its own delay: median ${q(ownDiff, .5).toFixed(0)} ms)`);
    console.log(`  position mismatch of one body drawn on both: median ${q(dpos, .5).toFixed(1)} mm, p95 ${q(dpos, .95).toFixed(1)} mm`);
    console.log(`  RTT A ${A.rttMin.toFixed(0)}-${A.rtt.toFixed(0)} ms, B ${B.rttMin.toFixed(0)}-${B.rtt.toFixed(0)} ms | clock error between phones ${Math.abs(A.now() - B.now()).toFixed(1)} ms`);

    assert.ok(Math.abs(rdA - rdB) <= 15, `one delay for the whole surface (A ${rdA}, B ${rdB}; they differ briefly while a change is in flight)`);
    assert.ok(rdA > A.ownNeed() + 5, `the good phone is slowed down to the bad phone's pace (${rdA} vs own ${A.ownNeed().toFixed(0)})`);
    assert.ok(B.ownNeed() - A.ownNeed() > 12, `sanity: the links really do need different delays (A ${A.ownNeed().toFixed(0)}, B ${B.ownNeed().toFixed(0)}), otherwise this test proves nothing`);
    assert.ok(q(dt, .5) < 15, `phones render the same server instant (median mismatch ${q(dt, .5).toFixed(1)} ms)`);
    assert.ok(q(dt, .95) < 80, `p95 mismatch ${q(dt, .95).toFixed(1)} ms (a stall on the bad link can briefly widen it)`);
    assert.ok(q(dpos, .5) < 8, `a seam-crossing body is drawn at nearly the same place on both phones (${q(dpos, .5).toFixed(1)} mm)`);

    // ---- handover: A's connection dies abruptly ------------------------------------------------------------------
    const idBefore = A.me.id, slotBefore = A.layout.slot, ackBefore = A.ack;
    pa.dropAll();
    const t0 = Date.now();
    while (A.reconnects < 1 && Date.now() - t0 < 10000) await sleep(50);
    assert.equal(A.reconnects, 1, 'reconnected automatically');
    console.log(`  reconnected in ${Date.now() - t0} ms`);
    assert.equal(A.me.id, idBefore, 'same seat');
    await sleep(600);
    assert.equal(A.layout.slot, slotBefore, 'same slot');
    assert.ok(B.lobby.players.find((p) => p.id === idBefore && !p.away), 'others see it as back');
    A.sendInput({ u: 0.5, v: 0.5, down: 1 });
    for (let i = 0; i < 40 && A.ack <= ackBefore; i++) await sleep(100);      // acks arrive on the next snapshot frame
    // Acks ride on the snapshot frame next to the player's body, so they only flow while that body exists (a bumper that was
    // knocked out in the random fighting has none). Assert the ack path only when there is something to ack.
    if (A.state?.bodies?.some((b) => b[0] === A.me.id)) assert.ok(A.ack > ackBefore, `inputs are acked again after resuming (ack ${ackBefore} -> ${A.ack})`);
    assert.ok(A.history.length > 5 && A.state && A.game === 'bumper', 'game state keeps flowing after the resume');   // (body count varies: random fighting knocks players out)
  } finally {
    A.close(); B.close(); pa.close(); pb.close(); srv.kill();
  }
});
