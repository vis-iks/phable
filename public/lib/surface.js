// Surface: maps the shared world (mm) onto this device's canvas. Games draw in world mm and
// never think about which device they are on, or how it is turned on the table.
import { viewMatrix, invert, apply } from '../shared/xform.js';

export class Surface {
  constructor(canvas, client, { alpha = false } = {}) {
    this.canvas = canvas; this.client = client;
    // alpha:false + desynchronized lower display latency where the browser supports them
    this.ctx = canvas.getContext('2d', alpha ? { alpha: true } : { alpha: false, desynchronized: true });
    this.resize();
  }
  resize() {
    const dpr = (this.dpr = Math.min(devicePixelRatio || 1, 3));
    this.canvas.width = innerWidth * dpr; this.canvas.height = innerHeight * dpr;
  }
  get view() { return this.client.layout.view; }
  get world() { return this.client.layout.world; }
  /** CSS px per mm of THIS phone's screen (its own width in mm is `view.dw`, whatever its rotation on the table). */
  get pxPerMm() { return this.view ? this.canvas.width / this.dpr / this.view.dw : 1; }

  /** Clear and set the transform so world mm are drawn at the right place and angle on this phone. Returns the ctx. */
  begin(bg = '#0b0d12') {
    const { ctx, view, dpr } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (bg === null) ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);          // a transparent overlay (HUD above a 3D stage)
    else { ctx.fillStyle = bg; ctx.fillRect(0, 0, this.canvas.width, this.canvas.height); }
    if (!view) return ctx;
    const s = this.pxPerMm * dpr, m = viewMatrix(view);
    ctx.setTransform(m[0] * s, m[1] * s, m[2] * s, m[3] * s, m[4] * s, m[5] * s);
    // clip to our own view so nothing leaks into a neighbour's space
    ctx.beginPath(); ctx.rect(view.x, view.y, view.w, view.h); ctx.clip();
    return ctx;
  }
  /**
   * Draw something fixed to this phone's own screen and upright for whoever holds it (scoreboards, buttons), in screen mm:
   * (0,0) is the phone's top-left, `w`/`h` its size. Use this instead of anchoring text to `view.x` in world space, which would
   * turn upside down when the phone is turned on the table.
   */
  screen(ctx, fn) {
    const v = this.view; if (!v) return;
    const s = this.pxPerMm * this.dpr;
    ctx.save(); ctx.setTransform(s, 0, 0, s, 0, 0); fn({ w: v.dw, h: v.dh }); ctx.restore();
  }
  /** CSS pixel position on this device -> world mm. */
  toWorld(px, py) {
    const s = this.pxPerMm;
    return apply(invert(viewMatrix(this.view)), px / s, py / s);
  }
  /** CSS pixel position -> this phone's own screen in mm (upright, unrotated). */
  toLocal(px, py) { const s = this.pxPerMm; return { x: px / s, y: py / s }; }
  /** A direction/velocity in screen axes -> world axes. */
  vecToWorld(vx, vy) {
    const m = invert(viewMatrix(this.view));
    return { x: m[0] * vx + m[2] * vy, y: m[1] * vx + m[3] * vy };
  }
  /** Is a world circle visible on this device? Cheap culling helper (the footprint is axis-aligned in world space). */
  visible(x, y, r = 0) {
    const v = this.view; return v && x + r >= v.x && x - r <= v.x + v.w && y + r >= v.y && y - r <= v.y + v.h;
  }
}
