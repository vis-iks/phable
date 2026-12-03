// A procedural tentacle: FABRIK inverse kinematics + a travelling sine wave (technique from Smitner Studio's MIT "tentacle-arm-showcase").
// Pure maths, no renderer: the server, Phaser and Three.js can all drive it.
//   1. IK pulls the tip to the target (backward pass from the tip, forward pass re-anchoring the base).
//   2. Constraints restore the segment lengths.
//   3. A wave is added perpendicular to the arm, its phase travelling from base to tip.
//   4. Constraints again, so the wave does not stretch the arm.
export class Tentacle {
  /** @param {{segments?:number,length?:number,ik?:number,relax?:number,amp?:number,freq?:number,speed?:number}} o  length and amp in world units */
  constructor({ segments = 16, length = 40, ik = 2, relax = 10, amp = 1.2, freq = 1.6, speed = 3 } = {}) {
    Object.assign(this, { n: Math.max(2, Math.floor(segments)), length, ik, relax, amp, freq, speed, seg: length / Math.max(2, Math.floor(segments)), time: 0, pts: [] });
    this.reset(0, 0);
  }

  /** Lay the arm out straight to the right from a base point. */
  reset(bx, by) {
    this.pts = Array.from({ length: this.n + 1 }, (_, i) => ({ x: bx + this.seg * i, y: by }));
  }

  get tip() { return this.pts[this.n]; }

  step(dt, base, target) {
    const P = this.pts, n = this.n, L = this.seg;
    P[n].x = target.x; P[n].y = target.y;
    for (let it = 0; it < this.ik; it++) {
      for (let i = n - 1; i >= 0; i--) place(P[i], P[i + 1], L);
      P[0].x = base.x; P[0].y = base.y;
      for (let i = 0; i < n; i++) place(P[i + 1], P[i], L);
    }
    this.relaxLengths(base);
    if (this.amp > 0) {
      this.time += dt * this.speed;
      for (let i = 1; i <= n; i++) {
        const dx = P[i].x - P[i - 1].x, dy = P[i].y - P[i - 1].y, d = Math.hypot(dx, dy) || 1;
        const w = Math.sin(this.time + (i / n) * this.freq * Math.PI * 2) * this.amp;
        P[i].x += (-dy / d) * w; P[i].y += (dx / d) * w;
      }
    }
    this.relaxLengths(base);
    return this;
  }

  /** Split every length error between the two ends; the base never moves. */
  relaxLengths(base) {
    const P = this.pts, L = this.seg;
    P[0].x = base.x; P[0].y = base.y;
    for (let it = 0; it < this.relax; it++) {
      for (let i = 0; i < this.n; i++) {
        let dx = P[i + 1].x - P[i].x, dy = P[i + 1].y - P[i].y, d = Math.hypot(dx, dy);
        if (d < 1e-4) { P[i + 1].x = P[i].x + L; P[i + 1].y = P[i].y; continue; }      // overlapped: pick a direction
        const ex = (dx / d) * L - dx, ey = (dy / d) * L - dy;
        if (i > 0) { P[i].x -= ex * 0.25; P[i].y -= ey * 0.25; }
        P[i + 1].x += ex * 0.25; P[i + 1].y += ey * 0.25;
      }
      P[0].x = base.x; P[0].y = base.y;
    }
  }
}

/** Put `a` at distance `len` from `b`, along the line it is on now. */
function place(a, b, len) {
  const dx = a.x - b.x, dy = a.y - b.y, d = Math.hypot(dx, dy) || 1e-4;
  a.x = b.x + (dx / d) * len; a.y = b.y + (dy / d) * len;
}
