import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import WebSocket from 'ws';
import { createServer } from '../src/server/index.js';
import { Room, cleanInput } from '../src/room.js';
import { createStatic } from '../src/server/static.js';
import { lanAddresses } from '../src/server/network.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const quiet = { debug() {}, info() {}, warn() {}, error() {} };
const get = (port, path) => new Promise((res, rej) => http.get({ port, path, agent: false }, (r) => { let b = ''; r.on('data', (c) => (b += c)); r.on('end', () => res({ status: r.statusCode, headers: r.headers, body: b })); }).on('error', rej));

function open(port) {
  const ws = new WebSocket(`ws://localhost:${port}/ws`), msgs = [];
  ws.on('message', (d, bin) => { if (!bin) msgs.push(JSON.parse(d)); });
  ws.on('error', () => {});
  return new Promise((r) => ws.on('open', () => r({ ws, msgs, send: (o) => ws.send(JSON.stringify(o)), last: (t) => [...msgs].reverse().find((m) => m.type === t) })));
}

test('static files: traversal, malformed URLs and bad methods never crash or leak', async () => {
  const s = createServer({ port: 0, logger: quiet }); const port = await s.listen();
  try {
    assert.equal((await get(port, '/')).status, 200);
    assert.equal((await get(port, '/healthz')).body, '{"ok":true}');
    for (const bad of ['/../package.json', '/%2e%2e/package.json', '/..%2fpackage.json', '/src/../../package.json', '/public/../server.js', '/%', '/%E0%A4%A', '/index.html%00.js', '/node_modules/ws/package.json']) {
      const r = await get(port, bad);
      assert.ok([400, 404].includes(r.status), `${bad} -> ${r.status}`);
      assert.ok(!/"name":\s*"(partytable|ws)"/.test(r.body), `${bad} leaked a file`);
    }
    const r = await get(port, '/');
    assert.equal(r.headers['x-content-type-options'], 'nosniff');
    assert.match(r.headers['content-security-policy'], /default-src 'self'/);
    assert.equal((await get(port, '/healthz')).status, 200, 'still alive');
  } finally { await s.close(); }
});

test('hostile websocket client: garbage, oversize, floods and wrong types leave the server healthy', async () => {
  const s = createServer({ port: 0, logger: quiet, maxPayload: 4096, msgPerSec: 50, msgBurst: 100 }); const port = await s.listen();
  try {
    const good = await open(port);
    good.send({ type: 'hello', create: 'phones', name: 'A', screen: { w: 390, h: 800, pxPerMm: 6 } });
    await sleep(100);
    const code = good.last('welcome').code;

    const bad = await open(port);
    const junk = ['', 'null', '[]', '42', '"str"', '{', '{"type":5}', '{"type":"hello","room":{"x":1}}', '{"type":"hello","resume":"x"}',
      '{"type":"hello","create":"phones","name":{"a":1},"screen":{"w":"NaN","h":-5,"pxPerMm":0}}'];
    for (const j of junk) bad.ws.send(j);
    bad.ws.send(Buffer.from([1, 2, 3, 4]));                       // binary
    await sleep(100);
    assert.equal(s.rooms.size >= 1, true);

    const huge = await open(port);                                // > maxPayload: the library closes the socket
    huge.ws.send('x'.repeat(10000));
    await sleep(150);
    assert.notEqual(huge.ws.readyState, 1, 'oversize message closes the connection');

    // owner-only actions from a non-owner, junk in every game command
    const other = await open(port);
    other.send({ type: 'hello', room: code, name: '<b>x</b>\u0000' + 'y'.repeat(100) });
    await sleep(100);
    assert.ok(other.last('welcome'), 'joined');
    const name = [...good.msgs].reverse().find((m) => m.type === 'lobby').players.find((p) => p.id === other.last('welcome').id).name;
    assert.ok(name.length <= 14 && !/[<>]/.test(name) && !name.includes('\0'), `name sanitised: ${JSON.stringify(name)}`);
    for (const id of ['__proto__', 'constructor', 'toString', 42, null, {}, 'bumper', 'nope']) other.send({ type: 'startGame', id });
    for (const t of ['endGame', 'layout', 'gap', 'swap', 'screen', 'name', 'ping', 'input', 'bye?', 'x']) other.send({ type: t, cols: 1e9, rows: -3, gap: 'a', to: NaN, w: 1e300, h: 0, pxPerMm: -1, need: 1e12, u: NaN });
    await sleep(100);
    assert.equal(good.last('lobby').game, null, 'non-owner could not start a game');

    // flood: the token bucket drops the excess instead of melting the room
    for (let i = 0; i < 3000; i++) other.send({ type: 'ping', t0: i });
    await sleep(300);
    assert.ok(s.stats.rateLimited > 0, 'flood was rate limited');

    assert.equal((await get(port, '/healthz')).status, 200, 'server alive');
    for (const c of [good, bad, huge, other]) c.ws.close();
  } finally { await s.close(); }
});

test('connections per IP and room count are capped', async () => {
  const s = createServer({ port: 0, logger: quiet, maxConnsPerIp: 3, maxRooms: 2 }); const port = await s.listen();
  try {
    const cs = []; for (let i = 0; i < 3; i++) cs.push(await open(port));
    const extra = new WebSocket(`ws://localhost:${port}/ws`); extra.on('error', () => {});
    const closed = await new Promise((r) => { extra.on('close', (code) => r(code)); setTimeout(() => r('timeout'), 1500); });
    assert.equal(closed, 1013, 'fourth connection refused');
    cs.forEach((c) => c.ws.close()); await sleep(100);

    const a = await open(port), b = await open(port), c = await open(port);
    for (const x of [a, b, c]) x.send({ type: 'hello', create: 'phones' });
    await sleep(150);
    assert.equal(s.rooms.size, 2, 'room cap');
    assert.ok([a, b, c].filter((x) => x.last('error')?.message.includes('full')).length >= 1, 'third creator told the server is full');
    [a, b, c].forEach((x) => x.ws.close());
  } finally { await s.close(); }
});

test('room is capped; full room refuses new devices', async () => {
  const s = createServer({ port: 0, logger: quiet, maxConnsPerIp: 100 }); const port = await s.listen();
  try {
    const host = await open(port); host.send({ type: 'hello', create: 'phones' }); await sleep(80);
    const code = host.last('welcome').code, extra = [];
    for (let i = 0; i < 14; i++) { const c = await open(port); c.send({ type: 'hello', room: code }); extra.push(c); }
    await sleep(300);
    assert.equal(s.rooms.get(code).devices.size, 12);
    assert.ok(extra.filter((c) => c.last('error')?.message === 'Room is full').length >= 3);
    host.ws.close(); extra.forEach((c) => c.ws.close());
  } finally { await s.close(); }
});

test('cleanInput: only finite, in-range, whitelisted data reaches a game', () => {
  assert.deepEqual(cleanInput({ u: 0.5, v: 2, down: 1, evil: 'x', ph: 'down' }), { u: 0.5, v: 1, down: true, ph: 'down' });
  assert.equal(cleanInput({ u: NaN, v: 0.5 }), null);
  assert.equal(cleanInput({ u: Infinity, v: 0.5 }), null);
  assert.equal(cleanInput({ u: '0.5', v: 0.5 }), null);
  assert.equal(cleanInput({ u: 0.5 }), null, 'half a position is nothing');
  assert.deepEqual(cleanInput({ k: 'h', down: true, t: 1700000000123 }), { k: 'h', down: true, t: 1700000000123 }, 'a timed touch');
  assert.equal(cleanInput({ k: 'h', down: true, t: 'now' }), null);
  assert.equal(cleanInput({ k: 'h', down: true, t: -5 }).t, 0, 'bounded like every number');
  assert.equal(cleanInput(null), null);
  assert.equal(cleanInput('x'), null);
  assert.deepEqual(cleanInput({ up: 1 }), { up: true });
  assert.deepEqual(cleanInput({ tap: 1 }), { tap: true });
  assert.equal(cleanInput({ u: 0.5, v: 0.5, vx: 1e99 }).vx, 5000);
  assert.equal(cleanInput({ u: 0.5, v: 0.5, ph: 'x'.repeat(50) }).ph, undefined);
});

test('a game that throws is stopped; the room and the process survive', () => {
  const errors = [];
  const room = new Room('TEST', 'phones', () => {}, { onError: (e, c) => errors.push([e.message, c]) });
  const sent = [];
  const ws = { readyState: 1, send: (p) => sent.push(p) };
  const dev = room.join(ws, { role: 'phone', name: 'A', screen: { w: 390, h: 800, pxPerMm: 6 } });
  room.game = { id: 'boom', name: 'Boom', modes: ['phones'], tick() { throw new Error('tick exploded'); }, input() { throw new Error('input exploded'); } };
  room.state = {}; room.data = {};
  room.tick();
  assert.equal(room.game, null, 'game stopped');
  assert.match(errors[0][0], /tick exploded/);
  assert.ok(sent.some((p) => typeof p === 'string' && p.includes('crashed')), 'owner notified');
  room.game = { id: 'boom', name: 'Boom', modes: ['phones'], input() { throw new Error('input exploded'); } }; room.state = {};
  room.handle(dev, 'input', { u: 0.5, v: 0.5 });
  assert.equal(room.game, null);
  assert.equal(errors.length, 2);
  assert.equal(room.devices.size, 1, 'room intact');
});

test('physics games ignore bad screen sizes (no NaN worlds)', () => {
  const room = new Room('T2', 'phones', () => {});
  const ws = { readyState: 1, send() {} };
  for (const screen of [{ w: NaN, h: 1, pxPerMm: 1 }, { w: 1e9, h: 1e9, pxPerMm: 1e-9 }, { w: -4, h: 5, pxPerMm: 3 }, 'x', null, { w: 100, h: 100, pxPerMm: 0 }]) room.join(ws, { role: 'phone', screen });
  assert.ok(Number.isFinite(room.world.w) && room.world.w > 0 && Number.isFinite(room.world.h) && room.world.h > 0, JSON.stringify(room.world));
  room.handle([...room.devices.values()][0], 'screen', { w: Infinity, h: 0, pxPerMm: NaN });
  assert.ok(Number.isFinite(room.world.w));
});

test('createStatic refuses sibling-prefix escapes', () => {
  const calls = []; const res = { writeHead(c) { calls.push(c); return this; }, end() {}, headersSent: false };
  createStatic([['/', new URL('../public', import.meta.url).pathname]])({ method: 'GET', url: '/../public-secrets/x', headers: {} }, res);
  assert.deepEqual(calls, [404]);
});

test('lanAddresses picks private IPv4 only', () => {
  const r = lanAddresses({ lo: [{ family: 'IPv4', address: '127.0.0.1', internal: true }], wlan0: [{ family: 'IPv4', address: '192.168.1.20', internal: false }, { family: 'IPv6', address: 'fe80::1', internal: false }], eth0: [{ family: 'IPv4', address: '8.8.8.8', internal: false }], tun: [{ family: 'IPv4', address: '10.0.0.5', internal: false }] });
  assert.deepEqual(r.map((a) => a.address), ['192.168.1.20', '10.0.0.5']);
});

test('optional TLS: https + wss work when a key/cert are configured', async (t) => {
  const { execFileSync } = await import('node:child_process');
  const fs = await import('node:fs'), os = await import('node:os'), path = await import('node:path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pt-tls-'));
  try { execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', `${dir}/k.pem`, '-out', `${dir}/c.pem`, '-days', '1', '-subj', '/CN=localhost'], { stdio: 'ignore' }); } catch { return t.skip('openssl not available'); }
  const s = createServer({ port: 0, logger: quiet, tlsKey: `${dir}/k.pem`, tlsCert: `${dir}/c.pem` }); const port = await s.listen();
  try {
    const https = await import('node:https');
    const body = await new Promise((res, rej) => https.get({ port, path: '/healthz', rejectUnauthorized: false, agent: false }, (r) => { let b = ''; r.on('data', (c) => (b += c)); r.on('end', () => res(b)); }).on('error', rej));
    assert.equal(body, '{"ok":true}');
    const ws = new WebSocket(`wss://localhost:${port}/ws`, { rejectUnauthorized: false });
    const msg = await new Promise((res, rej) => { ws.on('open', () => ws.send(JSON.stringify({ type: 'hello', create: 'phones' }))); ws.on('message', (d) => res(JSON.parse(d))); ws.on('error', rej); });
    assert.equal(msg.type, 'welcome'); ws.close();
  } finally { await s.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
