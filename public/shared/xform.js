// Geometry shared by server and client: how a phone's physical rotation maps the shared world onto its own screen.
//
// A phone lying on the table can be turned in steps of 90°. `rot` is the clockwise angle of the phone's TOP edge from
// table-north. The phone's footprint on the table is a rectangle in world mm (w/h swap for 90/270); the world is drawn on its
// screen rotated by `-rot`, so a puck that moves north on the table moves towards the phone's top edge only when rot = 0.

export const ROTS = [0, 90, 180, 270];
export const normRot = (r) => (ROTS.includes(r) ? r : 0);
export const footprint = (size, rot) => (rot === 90 || rot === 270 ? { w: size.h, h: size.w } : { w: size.w, h: size.h });

/** World mm -> device-local mm (origin = the phone's own top-left, x right, y down). Returns [a,b,c,d,e,f]: x' = a x + c y + e, y' = b x + d y + f. */
export function viewMatrix(view) {
  const { x: X, y: Y, w: Fw, h: Fh } = view;
  switch (normRot(view.rot)) {
    case 90: return [0, -1, 1, 0, -Y, Fw + X];
    case 180: return [-1, 0, 0, -1, Fw + X, Fh + Y];
    case 270: return [0, 1, -1, 0, Fh + Y, -X];
    default: return [1, 0, 0, 1, -X, -Y];
  }
}
export const apply = (m, x, y) => ({ x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] });
/** Inverse of an orthogonal+translation matrix from viewMatrix. */
export function invert(m) {
  const [a, b, c, d, e, f] = m, det = a * d - b * c;
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
}
/** Rotate a velocity/direction (no translation) from device-local axes into world axes. */
export const localToWorldVec = (view, vx, vy) => { const m = invert(viewMatrix(view)); return { x: m[0] * vx + m[2] * vy, y: m[1] * vx + m[3] * vy }; };
