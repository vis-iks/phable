import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createServer } from '../src/server/index.js';
import { shade, BLOB } from '../public/lib/pixel.js';

test('pixel art: the blob map is rectangular and shading stays in range', () => {
  assert.ok(BLOB.every((r) => r.length === BLOB[0].length), 'every row has the same width');
  assert.equal(shade('#808080', 0.5), '#404040');
  assert.equal(shade('#ffffff', 2), '#ffffff');
});

test('stage games export the stage contract (importable without a browser)', async () => {
  const m = await import('../public/games/sports.js');
  assert.equal(typeof m.stage.create, 'function');
  assert.equal(typeof m.stage.update, 'function');
  assert.equal(typeof m.draw, 'function', 'Canvas 2D fallback is still there');
  assert.equal(typeof m.pointer, 'function');
});

test('server: Phaser is served cached and gzipped, compressed once', { skip: !fs.existsSync('public/vendor/phaser.min.js') }, async () => {
  const s = createServer({ port: 0, logger: { info() {}, warn() {}, error() {}, debug() {} } });
  const port = await s.listen();
  try {
    const url = `http://127.0.0.1:${port}/vendor/phaser.min.js`;
    const raw = fs.statSync('public/vendor/phaser.min.js').size;
    const r = await fetch(url, { headers: { 'accept-encoding': 'gzip' } });
    assert.equal(r.headers.get('content-encoding'), 'gzip');
    assert.match(r.headers.get('cache-control'), /max-age/);
    assert.ok(Number(r.headers.get('content-length')) < raw / 3, 'gzip shrinks it by more than 3x');
    assert.equal((await r.arrayBuffer()).byteLength, raw, 'and decompresses to the original');
    const t = performance.now(); await (await fetch(url, { headers: { 'accept-encoding': 'gzip' } })).arrayBuffer();
    assert.ok(performance.now() - t < 500);
  } finally { await s.close(); }
});

test('3D stage games export the stage3d contract and the 2D fallback; the 3D modules import without a browser', async () => {
  const m = await import('../public/games/td.js');
  for (const k of ['create', 'update', 'hud']) assert.equal(typeof m.stage3d[k], 'function', k);
  assert.equal(typeof m.stage.update, 'function'); assert.equal(typeof m.draw, 'function');
  await import('../public/lib/stage3d.js'); await import('../public/lib/tentacle-3d.js');     // Three.js itself is only loaded lazily in the browser
});
