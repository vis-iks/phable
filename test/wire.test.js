import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import WebSocket from 'ws';
import { decodeFrame, peekIdv } from '../public/shared/frames.js';

const PORT = 3917;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function client(url) {
  const ws = new WebSocket(url), msgs = [], frames = [];
  ws.on('message', (d, isBinary) => (isBinary ? frames.push(new Uint8Array(d)) : msgs.push(JSON.parse(d))));
  const opened = new Promise((r) => ws.on('open', r));
  return { ws, msgs, frames, opened, send: (o) => ws.send(JSON.stringify(o)), last: (t) => [...msgs].reverse().find((m) => m.type === t) };
}

test('real server: bumper snapshots arrive as binary frames, input seq is acked, meta is JSON', async () => {
  const srv = spawn('node', ['server.js'], { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
  try {
    await sleep(700);
    const url = `ws://localhost:${PORT}/ws`;
    const a = client(url), b = client(url);
    await a.opened; await b.opened;
    a.send({ type: 'hello', create: 'phones', screen: { w: 300, h: 600, pxPerMm: 5.6 } });
    await sleep(150);
    const code = a.last('welcome').code; assert.match(code, /^[A-Z]{4}$/);
    b.send({ type: 'hello', room: code, screen: { w: 300, h: 600, pxPerMm: 5.6 } });
    await sleep(150);
    a.send({ type: 'startGame', id: 'bumper' });
    await sleep(4300);                                         // 3.5 s countdown
    const meta = b.last('state'); assert.equal(meta.game, 'bumper'); assert.ok(Array.isArray(meta.ids) && meta.ids.length === 2);
    assert.equal(meta.state.bodies, undefined, 'bodies are not in the JSON meta');
    assert.ok(b.frames.length >= 1 && b.frames.length <= 3, `at rest the server stops resending identical frames (${b.frames.length})`);
    // b lunges; the server must echo seq 7 back in the very next snapshots
    b.frames.length = 0;
    b.send({ type: 'input', u: 0.5, v: 0.5, down: 1, seq: 7, ur: 0 });
    await sleep(250);
    assert.ok(b.frames.length > 8, `once something moves, frames flow at tick rate (${b.frames.length} in 250 ms)`);
    const m2 = b.last('state');                                // ids can change (respawn): always use the newest meta
    const decoded = b.frames.filter((f) => peekIdv(f) === m2.idv).map((f) => decodeFrame(f, m2.ids));
    const myId = b.last('welcome').id;
    assert.ok(decoded.some((f) => f.acks.get(myId) === 7), 'ack 7 present in snapshots');
    const f = decoded[decoded.length - 1];
    assert.ok(f.bodies.length >= 1 && f.bodies.every((r) => Number.isFinite(r[1])), 'bodies decode');
    // stale unreliable moves are dropped (ur flag + old seq), reliable ones are not
    b.send({ type: 'input', u: 0.1, v: 0.1, seq: 3, ur: 1 });
    await sleep(100);
    const m3 = b.last('state'), good = b.frames.filter((f) => peekIdv(f) === m3.idv);
    const after = decodeFrame(good[good.length - 1], m3.ids);
    assert.equal(after.acks.get(myId), 7, 'ack did not go backwards');
    a.ws.close(); b.ws.close();
  } finally { srv.kill(); }
});
