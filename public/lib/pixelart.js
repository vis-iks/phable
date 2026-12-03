// The hard-pixel pass: draw anything with canvas calls (soft edges, rotation, arcs), then snap it to real pixels with a bold ink outline,
// so everything on screen shares one silhouette rule at any angle. (Technique from Darwin Was Wrong's creature drawer.)
export const INK_RGB = [26, 28, 44];

/** In place on RGBA bytes: alpha >= threshold becomes solid, the rest empty, then every empty pixel touching a solid one (4-neighbours) becomes ink. */
export function snapOutline(data, w, h, { threshold = 110, outline = true, ink = INK_RGB } = {}) {
  const solid = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (data[i * 4 + 3] >= threshold) { solid[i] = 1; data[i * 4 + 3] = 255; } else data[i * 4 + 3] = 0;
  }
  if (!outline) return data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (solid[i]) continue;
      if ((x > 0 && solid[i - 1]) || (x < w - 1 && solid[i + 1]) || (y > 0 && solid[i - w]) || (y < h - 1 && solid[i + w])) {
        data[i * 4] = ink[0]; data[i * 4 + 1] = ink[1]; data[i * 4 + 2] = ink[2]; data[i * 4 + 3] = 255;
      }
    }
  }
  return data;
}

/** The same, on a canvas 2D context. Leave a 1px margin around your drawing or the outline gets clipped. */
export function hardPixels(ctx, w = ctx.canvas.width, h = ctx.canvas.height, opts) {
  const img = ctx.getImageData(0, 0, w, h);
  snapOutline(img.data, w, h, opts);
  ctx.putImageData(img, 0, 0);
}

/** A small offscreen canvas with a 2D context that is cheap to read back. */
export function layer(w, h) {
  const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  return { canvas, ctx };
}
