// Polyline paths, shared by server and clients (pure functions, no deps).
// Moving things along a path as position = pathAt(path, (now - t0) * speed) needs NO per-frame network traffic.
export function makePath(pts) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum[i] = cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return { pts, cum, total: cum[cum.length - 1] || 0 };
}
/** Position + heading at arc length s (clamped to the ends). */
export function pathAt(p, s) {
  s = Math.max(0, Math.min(p.total, s));
  let i = 1;
  while (i < p.pts.length - 1 && p.cum[i] < s) i++;
  const [x0, y0] = p.pts[i - 1], [x1, y1] = p.pts[i], seg = p.cum[i] - p.cum[i - 1] || 1, t = (s - p.cum[i - 1]) / seg;
  return { x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t, a: Math.atan2(y1 - y0, x1 - x0) };
}
/** Shortest distance from (x,y) to the polyline. */
export function distToPath(p, x, y) {
  let best = Infinity;
  for (let i = 1; i < p.pts.length; i++) {
    const [ax, ay] = p.pts[i - 1], [bx, by] = p.pts[i], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2));
    best = Math.min(best, Math.hypot(x - (ax + dx * t), y - (ay + dy * t)));
  }
  return best;
}
