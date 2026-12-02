// Snapshot interpolation. Every device renders physics at the SAME server time
// (client.now() - delay), so a ball crossing a bezel appears on both phones in the same frame
// no matter how jittery each phone's network is.
export const DEFAULT_DELAY = 100; // ms

/**
 * history: [{t, state}] oldest..newest (PartyClient.history). state.bodies = [[id,x,y,a,vx,vy],...]
 * Returns Map(id -> {x, y, a, vx, vy}) at server time `at`.
 */
export function sampleBodies(history, at) {
  const out = new Map();
  if (!history.length) return out;
  let i = history.length - 1;
  while (i > 0 && history[i].t > at) i--;
  const a = history[i], b = history[i + 1];
  if (b && at >= a.t) {                                   // between two snapshots: lerp
    const k = (at - a.t) / Math.max(1, b.t - a.t), bm = new Map(b.state.bodies.map((r) => [r[0], r]));
    for (const r of a.state.bodies) {
      const n = bm.get(r[0]);
      out.set(r[0], n
        ? { x: r[1] + (n[1] - r[1]) * k, y: r[2] + (n[2] - r[2]) * k, a: lerpAngle(r[3], n[3], k), vx: n[4], vy: n[5] }
        : { x: r[1], y: r[2], a: r[3], vx: r[4], vy: r[5] });
    }
    for (const r of b.state.bodies) if (!out.has(r[0])) out.set(r[0], { x: r[1], y: r[2], a: r[3], vx: r[4], vy: r[5] });
  } else {                                                // before oldest / after newest: dead-reckon, capped
    const dt = Math.max(-0.15, Math.min(0.15, (at - a.t) / 1000));
    for (const r of a.state.bodies) out.set(r[0], { x: r[1] + r[4] * dt, y: r[2] + r[5] * dt, a: r[3], vx: r[4], vy: r[5] });
  }
  return out;
}
const lerpAngle = (a, b, k) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * k; };
