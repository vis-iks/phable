// Manual browser check for the Phaser stage: for each of the four table rotations, every sampled screen point must map to the SAME
// world point through Phaser's camera as through Surface (the Canvas 2D transform). If this holds, phones that mix renderers or
// rotations still line up at the seams.
//   npm start (another terminal)   then   node tools/stage-check.mjs [http://localhost:3000]
// Needs Playwright with Chromium (not a project dependency):  npm i --no-save playwright
/* global document, window */
import { createRequire } from 'node:module';
let chromium;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { console.error('Playwright is not installed: npm i --no-save playwright'); process.exit(2); }
const base = process.argv[2] || 'http://localhost:3000';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = async (w, h) => (await b.newContext({ viewport: { width: w, height: h } })).newPage();
const A = await page(700, 330), B = await page(400, 700);
await A.goto(base); await A.click('#table'); await A.waitForSelector('h1'); await A.waitForTimeout(500);
const code = (await A.textContent('h1')).replace('Room ', '').trim();
await B.goto(`${base}/?room=${code}`);
await A.waitForFunction(() => document.querySelectorAll('.chip').length >= 2);
const bid = await B.evaluate(() => window.pt.me.id);
await A.click('[data-game=sports]');
let worst = 0;
for (let rot = 0; rot < 4; rot++) {
  await B.waitForTimeout(900);
  const r = await B.evaluate(() => {
    const st = window.ptStage(); if (!st?.scene) return null;
    const cam = st.scene.cameras.main, sf = st.surface, d = sf.dpr;
    return { rot: sf.view.rot, err: [[10, 10], [300, 50], [50, 600], [350, 650], [200, 350]].map(([x, y]) => { const a = sf.toWorld(x, y), c = cam.getWorldPoint(x * d, y * d); return Math.hypot(a.x - c.x, a.y - c.y); }) };
  });
  if (!r) { console.error('no Phaser stage (WebGL unavailable?)'); process.exit(1); }
  const max = Math.max(...r.err); worst = Math.max(worst, max);
  console.log(`rot ${String(r.rot).padStart(3)}: max error ${max.toFixed(3)} mm`);
  await B.evaluate((id) => window.pt.send('rotate', { id }), bid);
}
await b.close();
if (worst > 0.05) { console.error('FAIL: camera and Surface disagree'); process.exit(1); }
console.log('OK: Phaser camera == Surface transform at all rotations');
