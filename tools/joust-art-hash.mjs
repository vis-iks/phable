// Safety net for the Tiny Joust painter.   node tools/joust-art-hash.mjs [--deep] [url]
// Opens the contact sheet in headless Chromium and prints one sha256 over the pixels of every canvas on the page,
// in page order. If the painter is refactored without changing behaviour, this line does not change.
//
// The contact sheet only shows two of the five frames of each animal and a handful of knights. With --deep a second
// line follows: the hash of every frame of a few hundred bred animals, every knight look, and all the props.
/* global document, revive */
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';

// Playwright is preinstalled globally (found through NODE_PATH), not a dependency of this repo. A bare ESM import
// does not look at NODE_PATH, so load it through require().
const { chromium } = createRequire(import.meta.url)('playwright');

const args = process.argv.slice(2);
const deep = args.includes('--deep');
const url = args.find((a) => !a.startsWith('--')) || 'http://localhost:3000/joust-art.html';

/** One sha256 over a list of { width, height, pixels (base64 RGBA) }. */
function hashCanvases(canvases) {
  const hash = createHash('sha256');
  for (const { width, height, pixels } of canvases) {
    hash.update(`${width}x${height}:`);
    hash.update(Buffer.from(pixels, 'base64'));
  }
  return `${hash.digest('hex')} canvases=${canvases.length}`;
}

/** Runs in the page: size and pixels of a canvas, in a form that survives the trip back to Node. */
function readCanvas(canvas) {
  const { width, height } = canvas;
  const data = canvas.getContext('2d').getImageData(0, 0, width, height).data;
  let binary = '';
  for (let i = 0; i < data.length; i += 0x8000) {
    binary += String.fromCharCode.apply(null, data.subarray(i, i + 0x8000));
  }
  return { width, height, pixels: btoa(binary) };
}

/** Runs in the page: paint far more than the contact sheet shows, and return every sheet. */
async function paintEverything(readCanvasSource) {
  const read = revive(readCanvasSource);
  const art = await import('/games/joust.art.js');
  const model = await import('/shared/joust-model.js');
  const sheets = [];
  const scene = {
    textures: {
      exists: () => false,
      addCanvas: (key, canvas) => {
        sheets.push(read(canvas));
        return { add() {} };
      },
    },
  };
  // animals: the starters, then six generations of pairings, every frame of each
  let herd = model.SPECIES_KEYS.map(model.starter);
  const animals = [...herd];
  for (let gen = 2; gen <= 7; gen++) {
    const parents = herd;
    herd = parents.map((genome, i) => {
      const partner = parents[(i + gen * 3) % parents.length];
      return model.breed(genome, partner, gen * 1000 + i);
    });
    animals.push(...herd);
    const backcrosses = herd.map((genome, i) => {
      return model.breed(genome, model.starter(model.SPECIES_KEYS[i]), gen * 77 + i);
    });
    animals.push(...backcrosses);
  }
  for (const genome of animals) art.mountTexture(scene, genome);
  art.setEdge(0);
  for (const genome of animals.slice(0, 30)) art.mountTexture(scene, genome);
  art.setEdge(0.5);
  // knights: every look without gear, then every set of gear on a few looks
  const sizes = model.LOOK_KEYS.map((part) => model.LOOK[part].length);
  const total = sizes.reduce((product, size) => product * size, 1);
  /** The index-th look, counting through the parts like the digits of a number. */
  const lookAt = (index) => {
    const look = {};
    let rest = index;
    model.LOOK_KEYS.forEach((part, i) => {
      look[part] = rest % sizes[i];
      rest = Math.floor(rest / sizes[i]);
    });
    return look;
  };
  for (let i = 0; i < total; i++) art.riderTexture(scene, '#5a86f2', '#ff8a5c', [], lookAt(i));
  for (let mask = 0; mask < 32; mask++) {
    const gear = ['helm', 'plate', 'shield', 'plume', 'cape'].filter((_, i) => mask & (1 << i));
    for (const i of [0, 7, 211, 500, 1151]) art.riderTexture(scene, '#ff7aa8', '#ffd84d', gear, lookAt(i));
  }
  art.riderTexture(scene, '#58c98b', '#fff3dc');
  for (const colour of ['#ff7aa8', '#5a86f2', '#58c98b']) {
    art.bannerTexture(scene, colour, '#ffd84d');
    art.saddleTexture(scene, colour, '#ffd84d');
    art.lanceTexture(scene, colour);
    art.pennantTexture(scene, colour);
  }
  art.tiltTexture(scene);
  return sheets;
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => document.querySelectorAll('canvas').length > 0);
  // Functions do not travel to the page with their helpers, so readCanvas goes along as source text and the page
  // gets a small `revive` to turn that text back into a function.
  await page.evaluate(() => {
    globalThis.revive = (source) => new Function(`return (${source})`)();
  });
  const readCanvasSource = readCanvas.toString();
  const onPage = await page.evaluate(
    (source) => [...document.querySelectorAll('canvas')].map(revive(source)),
    readCanvasSource,
  );
  console.log(hashCanvases(onPage));
  if (deep) {
    const sheets = await page.evaluate(paintEverything, readCanvasSource);
    console.log('deep ' + hashCanvases(sheets));
  }
  if (errors.length) {
    console.error('page errors:', errors);
    process.exitCode = 1;
  }
} finally {
  await browser.close();
}
