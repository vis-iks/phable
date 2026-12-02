// Bumper movement law, shared by the server (via planck + these constants) and the client (client-side prediction).
// Keep the two in sync: the server runs `steer()` in a 60 Hz substep hook; predict() mirrors Box2D's integrator:
//   v += dt * a ;  v *= 1/(1 + dt*damping) ;  x += dt * v
export const STEER_GAIN = 5;       // desired speed = distance * gain ...
export const STEER_MAX = 380;      // ... capped (mm/s)
export const STEER_RESP = 6;       // 1/s: how fast velocity chases the desired velocity
export const DASH_SPEED = 650;     // mm/s added by a lunge
export const DASH_CD = 1100;       // ms
export const DAMPING = 2.2;        // linear damping
export const MAX_SPEED = 1100;
export const PEG_RESTITUTION = 1.1;   // Box2D uses max(restitution A, B); pegs are the bouncier one
const DT = 1 / 60;

/**
 * Predict the local bumper at server time `now`, starting from the newest authoritative snapshot of it.
 *  start  : { x, y, vx, vy, t }   latest snapshot of my body (t = server ms)
 *  inputs : [{seq, t, msg}]       everything I sent recently (msg: {u,v,down} | {up:1})
 *  ack    : highest seq the server has applied (already reflected in `start`)
 * Inputs <= ack only establish the current target / lunge cooldown; inputs > ack are replayed.
 * Static pegs (known to everyone) are predicted; collisions with OTHER bumpers are not (they surface when the next
 * snapshot arrives and are smoothed by the caller).
 */
export function predict(start, inputs, ack, now, world, { statics = [], R = 0 } = {}) {
  let target = null, lastLunge = -1e9;
  const pending = [];
  for (const e of inputs) {
    if (e.seq <= ack) {
      if (e.msg.up) target = null;
      else if (e.msg.u !== undefined) { target = { x: e.msg.u * world.w, y: e.msg.v * world.h }; if (e.msg.down && e.t - lastLunge > DASH_CD) lastLunge = e.t; }
    } else pending.push(e);
  }
  let { x, y, vx, vy } = start, t = start.t, i = 0;
  const steps = Math.min(40, Math.max(0, Math.round((now - t) / (DT * 1000))));
  for (let k = 0; k < steps; k++, t += DT * 1000) {
    while (i < pending.length && Math.max(pending[i].t, start.t) <= t + 1e-3) {          // apply inputs as they "arrive"
      const m = pending[i++].msg, e = pending[i - 1];
      if (m.up) { target = null; continue; }
      if (m.u === undefined) continue;
      target = { x: m.u * world.w, y: m.v * world.h };
      if (m.down && e.t - lastLunge > DASH_CD) {
        const dx = target.x - x, dy = target.y - y, l = Math.hypot(dx, dy) || 1;
        vx += (dx / l) * DASH_SPEED; vy += (dy / l) * DASH_SPEED; lastLunge = e.t;
      }
    }
    // Box2D step order: forces + damping, then contacts. Box2D also uses continuous collision against static
    // bodies, so a peg is hit at its exact time of impact INSIDE the step: sweep the motion against each peg.
    if (target) {
      const dx = target.x - x, dy = target.y - y, l = Math.hypot(dx, dy), sp = Math.min(l * STEER_GAIN, STEER_MAX);
      const dvx = l > 1 ? (dx / l) * sp : 0, dvy = l > 1 ? (dy / l) * sp : 0;
      vx += (dvx - vx) * STEER_RESP * DT; vy += (dvy - vy) * STEER_RESP * DT;
    }
    const damp = 1 / (1 + DT * DAMPING);
    vx *= damp; vy *= damp;
    let s = Math.hypot(vx, vy); if (s > MAX_SPEED) { vx *= MAX_SPEED / s; vy *= MAX_SPEED / s; }
    let left = 1;                                                   // fraction of this step still to move
    for (let pass = 0; pass < 2 && left > 0; pass++) {
      let hit = null, hf = 2;
      for (const p of statics) {
        const ux = vx * DT * left, uy = vy * DT * left, d0x = x - p.x, d0y = y - p.y, m = R + p.r;
        const a2 = ux * ux + uy * uy, b2 = 2 * (d0x * ux + d0y * uy), c2 = d0x * d0x + d0y * d0y - m * m;
        let f = -1;
        if (c2 < 0) f = 0;                                          // already overlapping
        else if (a2 > 1e-12 && b2 < 0) { const disc = b2 * b2 - 4 * a2 * c2; if (disc >= 0) f = (-b2 - Math.sqrt(disc)) / (2 * a2); }
        if (f >= 0 && f <= 1 && f < hf) { hf = f; hit = p; }
      }
      if (!hit) break;
      x += vx * DT * left * hf; y += vy * DT * left * hf;           // advance to the point of impact
      const dx = x - hit.x, dy = y - hit.y, dist = Math.hypot(dx, dy) || 1e-6, nx = dx / dist, ny = dy / dist, vn = vx * nx + vy * ny;
      if (vn < 0) { const j = vn < -10 ? 1 + PEG_RESTITUTION : 1; vx -= j * vn * nx; vy -= j * vn * ny; }
      left *= 1 - hf;
    }
    x += vx * DT * left; y += vy * DT * left;
    for (let it = 0; it < 3; it++) for (const p of statics) {      // Baumgarte-style push-out (20% per iteration, 0.05 mm slop)
      const dx = x - p.x, dy = y - p.y, dist = Math.hypot(dx, dy), pen = R + p.r - dist;
      if (pen > 0.05 && dist > 1e-6) { const c = Math.min(0.2 * (pen - 0.05), 2); x += (dx / dist) * c; y += (dy / dist) * c; }
    }
  }
  return { x, y, vx, vy };
}
