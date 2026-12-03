// A pixel-art tentacle for Phaser: a Tentacle drawn each frame onto a small canvas (tapered, two-tone, tip-weighted shadow, tracking eyes),
// snapped to hard pixels with the shared ink outline, and shown as one image. Kit-style: scene.world coordinates in mm.
import { Tentacle } from '../shared/tentacle.js';
import { layer, hardPixels } from './pixelart.js';
import { shade, INK } from './pixel.js';

const T = 0.8;                                           // mm per texel, same as the blobs
let seq = 0;

/**
 * @param {Phaser.Scene} scene
 * @param {{x:number,y:number,color:string,length?:number,width?:number,eyes?:number,layer?:object,segments?:number,amp?:number}} o  x,y = base in mm
 * @returns an object with .update(dt, base, target) (both {x,y} in mm), .image, .tentacle, .destroy()
 */
export function tentacleArm(scene, o) {
  const length = o.length ?? 40, width = (o.width ?? 6) / T, pad = 8, R = Math.ceil(length / T) + pad, size = R * 2;
  const model = new Tentacle({ segments: o.segments ?? 14, length: length / T, amp: o.amp ?? 1.1, freq: 1.4, speed: 3 });
  const main = layer(size, size), shadow = layer(size, size), key = 'tentacle' + seq++;
  const out = layer(size, size), tex = scene.textures.addCanvas(key, out.canvas);
  const image = scene.add.image(o.x, o.y, key).setScale(T);
  (o.layer ?? scene.stuff).add(image);
  const dark = shade(o.color, 0.72), light = o.color;
  const eyes = Array.from({ length: o.eyes ?? 1 }, (_, i) => ({ at: 0.55 + i * 0.2, side: i % 2 ? -1 : 1, look: { x: 0, y: 0 } }));
  model.reset(R, R);

  const api = {
    image, tentacle: model,
    update(dt, base, target) {
      image.setPosition(base.x, base.y);
      const b = { x: R, y: R }, tg = { x: R + (target.x - base.x) / T, y: R + (target.y - base.y) / T };
      model.step(dt, b, tg);
      const P = model.pts, n = model.n, mc = main.ctx, sc = shadow.ctx;
      mc.clearRect(0, 0, size, size); sc.clearRect(0, 0, size, size);
      const wAt = (i) => Math.max(1.6, width * (1 - 0.8 * (i / n)));
      const stroke = (ctx, col, dy, shrink, shift) => {                          // dy = shadow drop, shrink = narrower, shift = move up (the light band)
        ctx.strokeStyle = col;
        for (let i = 1; i <= n; i++) {
          ctx.lineWidth = wAt(i) * shrink; ctx.beginPath();
          ctx.moveTo(P[i - 1].x, P[i - 1].y - shift * wAt(i - 1) + dy * ((i - 1) / n));
          ctx.lineTo(P[i].x, P[i].y - shift * wAt(i) + dy * (i / n)); ctx.stroke();
        }
      };
      stroke(sc, INK, 5, 1, 0);                                                  // shadow: same shape, dropping further away towards the tip
      stroke(mc, dark, 0, 1, 0); stroke(mc, light, 0, 0.68, 0.16);                // two tones: dark belly, light back
      eyes.forEach((e) => {
        const i = Math.max(1, Math.min(n, Math.round(e.at * n))), a = P[i - 1], c = P[i];
        const d = Math.hypot(c.x - a.x, c.y - a.y) || 1, nx = -(c.y - a.y) / d * e.side, ny = (c.x - a.x) / d * e.side, r = Math.max(1.8, wAt(i) * 0.42);
        const ex = c.x + nx * wAt(i) * 0.25, ey = c.y + ny * wAt(i) * 0.25;
        e.look.x += ((tg.x - ex) - e.look.x) * Math.min(1, dt * 6); e.look.y += ((tg.y - ey) - e.look.y) * Math.min(1, dt * 6);
        const ld = Math.hypot(e.look.x, e.look.y) || 1, k = Math.min(r * 0.5, ld) / ld;
        mc.fillStyle = '#ffffff'; mc.beginPath(); mc.arc(ex, ey, r, 0, 7); mc.fill();
        mc.fillStyle = INK; mc.beginPath(); mc.arc(ex + e.look.x * k, ey + e.look.y * k, Math.max(0.9, r * 0.5), 0, 7); mc.fill();
      });
      hardPixels(mc, size, size); hardPixels(sc, size, size, { outline: false });
      const oc = out.ctx; oc.clearRect(0, 0, size, size);
      oc.globalAlpha = 0.3; oc.drawImage(shadow.canvas, 0, 0); oc.globalAlpha = 1; oc.drawImage(main.canvas, 0, 0);
      tex.refresh();
      return api;
    },
    destroy() { image.destroy(); scene.textures.remove(key); },
  };
  return api;
}
