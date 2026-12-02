// Surface: maps the shared world (mm) onto this device's canvas. Games draw in world mm and
// never think about which device they are on.
export class Surface {
  constructor(canvas, client) { this.canvas = canvas; this.client = client; // alpha:false + desynchronized lower display latency where the browser supports them
    this.ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
    this.resize();
  }
  resize() {
    const dpr = (this.dpr = Math.min(devicePixelRatio || 1, 3));
    this.canvas.width = innerWidth * dpr; this.canvas.height = innerHeight * dpr;
  }
  get view() { return this.client.layout.view; }
  get world() { return this.client.layout.world; }
  get pxPerMm() { return this.view ? this.canvas.width / this.dpr / this.view.w : 1; }

  /** Clear and set the transform so (0,0) = world origin. Returns the ctx. */
  begin(bg = '#0b0d12') {
    const { ctx, view, dpr } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = bg; ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    if (!view) return ctx;
    const s = this.pxPerMm * dpr;
    ctx.setTransform(s, 0, 0, s, -view.x * s, -view.y * s);
    // clip to our own view so nothing leaks into a neighbour's space
    ctx.beginPath(); ctx.rect(view.x, view.y, view.w, view.h); ctx.clip();
    return ctx;
  }
  /** CSS pixel position on this device -> world mm. */
  toWorld(px, py) {
    const v = this.view, s = this.pxPerMm;
    return { x: v.x + px / s, y: v.y + py / s };
  }
  /** Is a world rect (circle) visible on this device? Cheap culling helper. */
  visible(x, y, r = 0) {
    const v = this.view; return v && x + r >= v.x && x - r <= v.x + v.w && y + r >= v.y && y - r <= v.y + v.h;
  }
}
