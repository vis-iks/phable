// Things that hang off a creature and have a will of their own: a trunk, a tail, a floppy ear. A chain of points on a string (verlet), so it swings,
// lags behind and whips when its owner moves, plus a pull on the tip so the owner can also reach with it like a tentacle. Pure maths, no renderer.
// Units are whatever the caller draws in; y grows downward (gravity is positive y).
export class Dangle {
  /** @param {{segments?:number,length?:number,gravity?:number,drag?:number,stiff?:number}} o  drag is the share of speed lost per second, stiff 0..1 how much it resists kinks */
  constructor({ segments = 6, length = 12, gravity = 260, drag = 0.9, stiff = 0.25 } = {}) {
    Object.assign(this, { n: Math.max(2, Math.floor(segments)), length, gravity, drag, stiff, seg: length / Math.max(2, Math.floor(segments)), pts: [] });
    this.reset(0, 0);
  }

  /** Hang it straight down from a base point, at rest. */
  reset(bx, by) { this.pts = Array.from({ length: this.n + 1 }, (_, i) => ({ x: bx, y: by + this.seg * i, px: bx, py: by + this.seg * i })); }

  get tip() { return this.pts[this.n]; }

  /**
   * One step. base is where it is attached. o.wind pushes every point ({x, y}, an acceleration); o.target with o.pull (0..1) draws the tip towards a
   * point, which is the "tentacle" part: at pull 0 it only hangs, at 1 it reaches. o.floor keeps it above a ground line.
   */
  step(dt, base, o = {}) {
    const P = this.pts, n = this.n, h = Math.min(0.033, Math.max(0.001, dt)) / 2, keep = Math.pow(1 - this.drag, h), wx = o.wind?.x || 0, wy = o.wind?.y || 0, pull = o.target ? Math.max(0, Math.min(1, o.pull ?? 1)) : 0;
    for (let sub = 0; sub < 2; sub++) {
      for (let i = 1; i <= n; i++) {
        const p = P[i], vx = (p.x - p.px) * keep, vy = (p.y - p.py) * keep, lift = 1 - pull * 0.85;      // a trunk that is reaching holds itself up
        p.px = p.x; p.py = p.y; p.x += vx + wx * h * h; p.y += vy + (this.gravity * lift + wy) * h * h;
      }
      if (pull > 0) { const t = P[n], k = Math.min(1, pull * 14 * h); t.x += (o.target.x - t.x) * k; t.y += (o.target.y - t.y) * k; }
      for (let it = 0; it < 4; it++) {
        P[0].x = base.x; P[0].y = base.y;
        for (let i = 0; i < n; i++) {                                         // keep every link its length; the base does not give
          const a = P[i], b = P[i + 1], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 0.0001, e = (d - this.seg) / d, wa = i === 0 ? 0 : 0.5;
          a.x += dx * e * wa; a.y += dy * e * wa; b.x -= dx * e * (1 - wa); b.y -= dy * e * (1 - wa);
        }
        if (this.stiff > 0) for (let i = 1; i < n; i++) { const p = P[i], mx = (P[i - 1].x + P[i + 1].x) / 2, my = (P[i - 1].y + P[i + 1].y) / 2; p.x += (mx - p.x) * this.stiff * 0.5; p.y += (my - p.y) * this.stiff * 0.5; }
        if (o.floor != null) for (let i = 1; i <= n; i++) if (P[i].y > o.floor) P[i].y = o.floor;
      }
    }
    P[0].x = base.x; P[0].y = base.y; P[0].px = base.x; P[0].py = base.y;
    return this;
  }

  /** Give the whole thing a shove (a velocity change), more towards the tip. */
  kick(vx, vy) { for (let i = 1; i <= this.n; i++) { const k = i / this.n; this.pts[i].px -= vx * k; this.pts[i].py -= vy * k; } }
}
