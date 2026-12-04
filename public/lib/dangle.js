// @ts-check
// Things that hang off a creature and have a will of their own: a trunk, a tail, a floppy ear. A chain of
// points on a string (verlet), so it swings, lags behind and whips when its owner moves, plus a pull on the
// tip so the owner can also reach with it like a tentacle. Pure maths, no renderer. Units are whatever the
// caller draws in; y grows downward (gravity is positive y).

/**
 * A point of the chain: where it is now and where it was a step ago (the difference is its speed).
 * @typedef {{ x: number, y: number, px: number, py: number }} DanglePoint
 */
/**
 * What can act on the chain during a step.
 * @typedef {Object} DangleForces
 * @property {{ x?: number, y?: number }} [wind]  pushes every point (an acceleration)
 * @property {{ x: number, y: number } | null} [target]  where the tip is drawn to
 * @property {number} [pull]  0..1: how hard the tip is drawn to the target (1 if left out)
 * @property {number | null} [floor]  a ground line the chain stays above
 */

/** The longest and the shortest time one step may cover, seconds. */
const MAX_STEP = 0.033;
const MIN_STEP = 0.001;
/** Each step is taken as this many smaller ones, */
const SUBSTEPS = 2;
/** and after each of those the links are pulled back to their length this many times. */
const RELAX_PASSES = 4;
/** A chain that is reaching holds itself up: at full pull it feels this much less gravity. */
const REACH_LIFT = 0.85;
/** How quickly the tip closes on its target at full pull, per second. */
const REACH_RATE = 14;
/** Two points are never treated as closer than this, to keep the maths finite. */
const MIN_LINK = 0.0001;

/** A chain of points hanging from a base: a tail, a plume, a cape, a trunk. */
export class Dangle {
  /**
   * @param {{ segments?: number, length?: number, gravity?: number, drag?: number, stiff?: number }} [options]
   *   drag is the share of speed lost per second, stiff (0..1) how much it resists kinks
   */
  constructor({ segments = 6, length = 12, gravity = 260, drag = 0.9, stiff = 0.25 } = {}) {
    /** How many links the chain has. */
    this.n = Math.max(2, Math.floor(segments));
    this.length = length;
    this.gravity = gravity;
    this.drag = drag;
    this.stiff = stiff;
    /** The length of one link. */
    this.seg = length / Math.max(2, Math.floor(segments));
    /** @type {DanglePoint[]} */
    this.pts = [];
    this.reset(0, 0);
  }

  /**
   * Hang it straight down from a base point, at rest.
   * @param {number} baseX
   * @param {number} baseY
   */
  reset(baseX, baseY) {
    this.pts = Array.from({ length: this.n + 1 }, (_, i) => ({
      x: baseX,
      y: baseY + this.seg * i,
      px: baseX,
      py: baseY + this.seg * i,
    }));
  }

  /** The free end. */
  get tip() {
    return this.pts[this.n];
  }

  /**
   * One step. base is where it is attached. forces.wind pushes every point; forces.target with forces.pull
   * draws the tip towards a point, which is the "tentacle" part: at pull 0 it only hangs, at 1 it reaches.
   * forces.floor keeps it above a ground line.
   * @param {number} dt  seconds
   * @param {{ x: number, y: number }} base
   * @param {DangleForces} [forces]
   */
  step(dt, base, forces = {}) {
    const points = this.pts;
    const n = this.n;
    const h = Math.min(MAX_STEP, Math.max(MIN_STEP, dt)) / SUBSTEPS;
    const keep = Math.pow(1 - this.drag, h); // the share of its speed a point keeps over one substep
    const windX = forces.wind?.x || 0;
    const windY = forces.wind?.y || 0;
    const target = forces.target;
    const pull = target ? Math.max(0, Math.min(1, forces.pull ?? 1)) : 0;
    const lift = 1 - pull * REACH_LIFT;

    for (let sub = 0; sub < SUBSTEPS; sub++) {
      // every point but the base carries on with the speed it had, plus gravity and wind
      for (let i = 1; i <= n; i++) {
        const p = points[i];
        const vx = (p.x - p.px) * keep;
        const vy = (p.y - p.py) * keep;
        p.px = p.x;
        p.py = p.y;
        p.x += vx + windX * h * h;
        p.y += vy + (this.gravity * lift + windY) * h * h;
      }
      if (target && pull > 0) {
        const tip = points[n];
        const closing = Math.min(1, pull * REACH_RATE * h);
        tip.x += (target.x - tip.x) * closing;
        tip.y += (target.y - tip.y) * closing;
      }
      for (let pass = 0; pass < RELAX_PASSES; pass++) {
        points[0].x = base.x;
        points[0].y = base.y;
        // keep every link its length; the base does not give
        for (let i = 0; i < n; i++) {
          const a = points[i];
          const b = points[i + 1];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const distance = Math.hypot(dx, dy) || MIN_LINK;
          const stretch = (distance - this.seg) / distance;
          const shareA = i === 0 ? 0 : 0.5;
          a.x += dx * stretch * shareA;
          a.y += dy * stretch * shareA;
          b.x -= dx * stretch * (1 - shareA);
          b.y -= dy * stretch * (1 - shareA);
        }
        // stiffness: every inner point is drawn toward the middle of its two neighbours
        if (this.stiff > 0) {
          for (let i = 1; i < n; i++) {
            const p = points[i];
            const midX = (points[i - 1].x + points[i + 1].x) / 2;
            const midY = (points[i - 1].y + points[i + 1].y) / 2;
            p.x += (midX - p.x) * this.stiff * 0.5;
            p.y += (midY - p.y) * this.stiff * 0.5;
          }
        }
        if (forces.floor != null) {
          for (let i = 1; i <= n; i++) {
            if (points[i].y > forces.floor) points[i].y = forces.floor;
          }
        }
      }
    }
    points[0].x = base.x;
    points[0].y = base.y;
    points[0].px = base.x;
    points[0].py = base.y;
    return this;
  }

  /**
   * Give the whole thing a shove (a velocity change), more towards the tip.
   * @param {number} vx
   * @param {number} vy
   */
  kick(vx, vy) {
    for (let i = 1; i <= this.n; i++) {
      const share = i / this.n;
      this.pts[i].px -= vx * share;
      this.pts[i].py -= vy * share;
    }
  }
}
