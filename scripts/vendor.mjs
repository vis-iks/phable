// Copies browser-side dependencies into public/vendor (the browser hosts LAN rooms and needs planck + the QR library).
// Runs on `npm install` so the Docker image / a fresh clone works without the server needing write access at runtime.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const files = [['node_modules/planck/dist/planck.mjs', 'public/vendor/planck.mjs'], ['node_modules/qrcode-generator/qrcode.js', 'public/vendor/qrcode.js'], ['node_modules/phaser/dist/phaser.min.js', 'public/vendor/phaser.min.js'], ['node_modules/three/build/three.module.min.js', 'public/vendor/three.module.min.js']];
fs.mkdirSync(path.join(root, 'public/vendor'), { recursive: true });
for (const [from, to] of files) {
  const src = path.join(root, from), dst = path.join(root, to);
  if (!fs.existsSync(src)) { console.warn(`vendor: ${from} missing, skipped`); continue; }
  fs.copyFileSync(src, dst);
}
