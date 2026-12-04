// Tiny Joust art: the mount (drawn from its genome, so every child of every pairing has a picture), the knight who rides it, the saddle, the lance and the tilt fence. Everything is drawn with soft
// canvas calls at one canvas pixel per art pixel and snapped to hard pixels with an ink outline (the creature technique, see
// lib/creature.js). One art pixel is 1 / PX of a track unit, so sprites agree with the duel model: a saddle sits at MOUNTS[k].h.
import { snapOutline } from '../lib/pixelart.js';
import { tone } from '../lib/creature.js';
import { P } from '../shared/palette.js';
import { PX, geom, hashStr, cleanLook, GENES, PARTS, LOOK_KEYS } from '../shared/joust-model.js';

export { PX };
export const MW = 88, MH = 74, MG = 67;                   // mount canvas and its ground line
export const MOUNT_FRAMES = 5;                            // 0 standing, 1-4 one run cycle
/** How far one run cycle carries a mount, in track units. */
export const stride = (G) => (G.legs < 0.06 ? 2.5 : 4 + G.legs * 8);
const frac = (v) => v - Math.floor(v);
const STEEL = '#cfd6e4', WOOD = P.brown;

function layer(w, h) { return ctx2(w, h); }
function ctx2(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.lineCap = 'round'; g.lineJoin = 'round'; return g; }
function snapInk(g) { const { width: w, height: h } = g.canvas, img = g.getImageData(0, 0, w, h); snapOutline(img.data, w, h); g.putImageData(img, 0, 0); return g.canvas; }
const X = (x) => MW / 2 + x, Y = (y) => MG - y;
/** Circles swept along a path of [x, y, r] (y up from the ground): the lumpy body. */
function sweep(g, pts, colour) {
  g.fillStyle = colour;
  for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1]; for (let t = 0; t <= 1.001; t += 0.1) { g.beginPath(); g.arc(X(a[0] + (b[0] - a[0]) * t), Y(a[1] + (b[1] - a[1]) * t), a[2] + (b[2] - a[2]) * t, 0, 7); g.fill(); } }
}
const BONE = '#f6e3c0', BONE_D = '#c9a688', INK = P.ink;
const rnd = Math.round;
/** A crisp block of art pixels: (x, y) is its top left in mount coordinates. */
function px(g, x, y, w, h, colour) { g.fillStyle = colour; g.fillRect(rnd(X(x)), rnd(Y(y)), w, h); }
function poly(g, colour, p) { g.fillStyle = colour; g.beginPath(); g.moveTo(X(p[0]), Y(p[1])); for (let i = 2; i < p.length; i += 2) g.lineTo(X(p[i]), Y(p[i + 1])); g.fill(); }
function disc(g, colour, x, y, r, ry = r) { g.fillStyle = colour; g.beginPath(); g.ellipse(X(x), Y(y), r, ry, 0, 0, 7); g.fill(); }
/** A small dark eye with one light pixel, the way the big cats have it; `bug` is the frog's and the snail's white ball with a pupil. */
function eye(g, x, y, big, bug) {
  const ix = rnd(X(x)), iy = rnd(Y(y));
  if (bug) { g.fillStyle = '#fff6e6'; g.fillRect(ix - 1, iy - 1, 3, 3); g.fillStyle = INK; g.fillRect(ix, iy, 2, 2); return; }
  g.fillStyle = INK; g.fillRect(ix, iy, big ? 2 : 1, 2); if (big) { g.fillStyle = '#ffffff'; g.fillRect(ix, iy, 1, 1); }
}
/** Straight-sided limbs: trapezoids between [x, y, width] points, with a small disc on each joint. This is what keeps the animals from going soft. */
function chain(g, pts, colour) {
  g.fillStyle = colour;
  for (let i = 0; i < pts.length - 1; i++) {
    const [x1, y1, w1] = pts[i], [x2, y2, w2] = pts[i + 1], d = Math.hypot(x2 - x1, y2 - y1) || 1, nx = -(y2 - y1) / d / 2, ny = (x2 - x1) / d / 2;
    g.beginPath(); g.moveTo(X(x1 + nx * w1), Y(y1 + ny * w1)); g.lineTo(X(x2 + nx * w2), Y(y2 + ny * w2)); g.lineTo(X(x2 - nx * w2), Y(y2 - ny * w2)); g.lineTo(X(x1 - nx * w1), Y(y1 - ny * w1)); g.fill();
    if (i > 0) { g.beginPath(); g.arc(X(x1), Y(y1), w1 / 2, 0, 7); g.fill(); }
  }
}
/** A polygon given around a centre in units of s (x forward, y up). */
function shape(g, colour, cx, cy, s, p) { poly(g, colour, p.map((v, i) => (i % 2 ? cy + v * s : cx + v * s))); }
const HEADS = {
  muzzle: (L) => [-0.95, 0.85, -0.2, 1.02, 0.55, 0.8, L, 0.1, L + 0.1, -0.7, 0.35, -0.95, -0.95, -0.8],
  snout: () => [-1, 0.85, 0.2, 1, 0.9, 0.5, 1.5, 0.35, 1.5, -0.75, 0.2, -1, -1, -0.8],
  point: (L) => [-1, 0.85, 0, 1, L, -0.1, L, -0.6, 0, -0.95, -1, -0.8],
  round: () => [-1, 0.5, -0.6, 1, 0.4, 1, 0.95, 0.55, 1.3, -0.05, 1.25, -0.6, 0.5, -0.95, -0.7, -0.95, -1, -0.5],
  wide: () => [-1.2, 0.3, -0.4, 0.7, -0.1, 1.6, 0.8, 1.6, 1.0, 0.75, 1.4, 0.2, 1.3, -0.6, 0.6, -0.95, -1.1, -0.9],
  plain: () => [-1, 0.8, -0.4, 1.15, 0.5, 1.1, 1, 0.6, 1.1, -0.5, 0.5, -1, -0.9, -0.95],
  beak: () => [-0.9, 0.5, -0.4, 1, 0.5, 1, 1, 0.4, 1, -0.5, 0.4, -1, -0.9, -0.8],
};
/** A tapering leg from a hip to a foot that walks: on the ground for 62% of the cycle, lifted for the rest. `o.toe` is how far the foot sticks out in front. */
function leg(g, hx, hy, u, colour, o, joints) {
  const L = Math.max(1, hy); let fx = hx + (o.lean || 0), fy = 0;
  if (o.run) { if (u < 0.62) fx = hx + o.stride * (0.5 - u / 0.62); else { const s = (u - 0.62) / 0.38; fx = hx + o.stride * (-0.5 + s); fy = Math.sin(Math.PI * s) * L * 0.35; } }
  let dx = fx - hx, dy = fy - hy, dist = Math.hypot(dx, dy) || 0.01;
  if (dist > L + 0.6) { fx = hx + (dx / dist) * (L + 0.6); fy = hy + (dy / dist) * (L + 0.6); dx = fx - hx; dy = fy - hy; dist = L + 0.6; }
  // the joints sit along the line from hip to foot, pushed out sideways: a hock goes back, a knee forward, and both fold further when the leg is drawn up
  const fold = (1 + Math.max(0, 1 - dist / L) * 3) * Math.min(1, L / 8) * L, px0 = -dy / dist, py0 = dx / dist;
  const pts = [[hx, hy, joints[0][2]], ...joints.slice(1).map(([t, b, w]) => [hx + dx * t + px0 * b * fold, hy + dy * t + py0 * b * fold, w]), [fx, fy + 1, o.wb]];
  chain(g, pts, colour);
  const w = Math.max(2, rnd(o.wb)), x0 = fx - w / 2;
  if (o.feet === 'hoof' && o.col) { px(g, x0, fy + 2, w + 1, 2, colour); px(g, x0 + w - 1, fy + 1, 1, 1, o.nail); px(g, x0 + w - 3, fy + 1, 1, 1, o.nail); }
  else if (o.feet === 'hoof') px(g, x0, fy + 2, w, 2, o.hoof);
  else if (o.feet === 'web') px(g, x0, fy + 1.4, w + 3, 2, colour);
  else px(g, x0, fy + 1.6, w + (o.toe || 1), 2, colour);
}
/**
 * How an animal of each build carries itself. slope: how much the shoulders stand above the hips; wither and dip: the bump over the shoulders and the hollow of the loin;
 * chest and waist: how far the underside hangs below the midline at the front and at the back (in body radii, so a small number is a lot of daylight under the belly);
 * fall: how round the two ends are; hip and sho: where the near legs stand along the body; out: how far the head pokes out in front of the chest (in head sizes).
 */
const POSTURE = {
  round: { slope: 0, wither: 0, dip: 0, chest: 0.85, waist: 0.85, fall: 0.5, hip: 0.6, sho: 0.5, out: -0.3 },
  box: { slope: 0, wither: 0.06, dip: 0, chest: 0.46, waist: 0.4, fall: 0.22, hip: 0.72, sho: 0.6, out: -0.25 },
  cat: { slope: -0.02, wither: 0.07, dip: 0.07, chest: 0.6, waist: 0.38, fall: 0.3, hip: 0.74, sho: 0.64, out: 0.3 },
  deer: { slope: 0.06, wither: 0.1, dip: 0.06, chest: 0.85, waist: 0.4, fall: 0.3, hip: 0.76, sho: 0.6, out: 0 },
  bird: { slope: -0.12, wither: 0, dip: 0, chest: 1, waist: 0.3, fall: 0.4, hip: 0.1, sho: 0, out: 0 },
  low: { slope: 0, wither: 0, dip: 0, chest: 0.32, waist: 0.32, fall: 0.4, hip: 0.62, sho: 0.55, out: -0.1 },
};
/** The posture of this animal: a long neck lifts the shoulders above the hips, and a crab is a flat plate carried high on its legs, and a hopper sits up with daylight under its chest. */
function posture(G) { const p = { ...(POSTURE[G.build] || POSTURE.round), ...(G.feet === 'crab' ? { chest: -0.1, waist: -0.1, fall: 0.7 } : {}) }; if (G.hop > 0.45) p.chest = Math.min(p.chest, 0.55); return { ...p, slope: G.legs < 0.06 ? 0 : p.slope + (G.build === 'bird' ? 0 : G.neck * 0.32) }; }
/** The trunk of the animal in profile: for u from -1 (rump) to 1 (chest), the height of the spine and of the underside above the midline, in body radii. */
function profile(p, u) {
  const bump = (c, w) => Math.exp(-(((u - c) / w) ** 2)), e = Math.min(1, (1 - Math.abs(u)) / p.fall), f = Math.sqrt(Math.max(0, 1 - (1 - e) ** 2)), t = Math.max(0, Math.min(1, (u + 0.55) / 0.95)), d = p.waist + (p.chest - p.waist) * t * t * (3 - 2 * t);
  return [(1 + p.wither * bump(0.55, 0.25) - p.dip * bump(-0.15, 0.35)) * f + p.slope * u, -d * f + p.slope * u];
}
/** The outline of the trunk: one line over the spine from rump to shoulder and one back under chest and belly. */
function bodyPath(g, p, A, B, cy) {
  const top = [], bot = [];
  for (let i = 0; i <= 28; i++) { const u = -1 + i / 14, [a, b] = profile(p, u); top.push([u * A, cy + B * a]); bot.push([u * A, cy + B * b]); }
  g.beginPath(); top.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)))); bot.reverse().forEach(([x, y]) => g.lineTo(X(x), Y(y))); g.closePath();
}

/**
 * One mount from its genome. Body, neck and head come from geom(); legs, tail, shell, wing, ears and horns scale with their genes; the coat is one of PARTS.coat.
 * Thin parts (legs, tails, horns) are also drawn on g.thin, so finish() can leave them without a rim and the daylight between them stays open.
 */
function paintMount(g, G, run, ph, bob) {
  const m = geom(G), TAU = 2 * Math.PI, cy = m.cy + bob, bare = G.coat === 'bare', C = G.c1, S = tone(C, -0.2), D = tone(C, -0.42), T = (g.thin = layer(MW, MH));
  const HC = bare ? G.c2 : C, po = posture(G), build = POSTURE[G.build] ? G.build : 'round', A = m.hl + m.rb * 0.7;         // HC: head and neck colour
  const hopper = G.hop > 0.45 && !m.slug, bird = !G.quad && !hopper, col0 = build === 'box', deer = build === 'deer', cat = build === 'cat', low = build === 'low';
  const ang = m.sit * (!hopper ? 0.13 : G.quad ? 0.22 : 0.25), ca = Math.cos(ang), sa = Math.sin(ang);
  const W = (x, y) => [x * ca - y * sa, cy + x * sa + y * ca];                                                     // a point of the tilted body: x along the spine, y above the midline
  const Bp = (u, v) => W(u * A, m.rb * (v + po.slope * u)), top = (u) => Bp(u, profile(po, u)[0] - po.slope * u), under = (u) => Bp(u, profile(po, u)[1] - po.slope * u);
  const both = (fn) => { fn(g); fn(T); }, line = (c, col, w, pts, q) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(X(pts[0]), Y(pts[1])); if (q) c.quadraticCurveTo(X(pts[2]), Y(pts[3]), X(pts[4]), Y(pts[5])); else for (let i = 2; i < pts.length; i += 2) c.lineTo(X(pts[i]), Y(pts[i + 1])); c.stroke(); };
  const eleph = G.trunk > 0.4, hr = m.hr, sr = hr * (eleph ? 0.95 : 0.82), big = sr > 3.4, nod = run ? Math.sin(ph * TAU) * (0.4 + G.neck) : 0;
  // the head stands clear of the chest, and a shell pulls it down toward the shell's rim
  const hx = Math.max(m.hx + (eleph ? m.rb * 0.8 : 0), m.slug ? 0 : W(A, 0)[0] + sr * po.out) + nod, hy = m.hy + bob + (eleph ? m.rb * 0.45 : 0) - (m.slug ? 0 : G.shell * Math.max(0, m.hy - m.cy - m.rb * 0.4) * 0.85);
  const kick = run ? (Math.sin(ph * TAU) + 1) / 2 : 0;
  const limb = G.feet === 'web' ? P.orange : bare ? G.c2 : C, limbFar = tone(limb, -0.42);
  const wt = bird ? 2 + (G.build === 'bird' ? 0 : G.bulk * 1.5) : col0 ? 2 + G.bulk * 1.6 + G.legs * 3 : deer ? 2.4 + G.bulk * 1.4 : 2.6 + G.bulk * 2, wb = bird ? 1.4 + (G.build === 'bird' ? 0 : G.bulk) : col0 ? wt * 0.9 : deer ? 1.5 + G.bulk * 0.9 : 1.9 + G.bulk * 1.1;
  const hipP = bird ? Bp(-0.08, -0.4) : Bp(-po.hip, deer || cat ? 0.2 : 0), shoP = Bp(po.sho, 0), hipX = hipP[0], hipY = hipP[1];
  const lo = { run, feet: G.feet, wb, col: col0 && !bird, toe: cat ? 2 : low || bird ? 3 : 1, nail: tone(limb, 0.5), stride: Math.max(3.5, hipY * 0.9) };
  // [how far down the leg, how far out sideways (forward is positive), width]: a column, a bird's backward knee, a sprawl, or a haunch, stifle and hock
  const hindJ = bird ? [[0, 0, wt * 1.7], [0.45, -0.1, wt * 0.8]] : col0 ? [[0, 0, wt * 1.2], [0.5, 0, wt]] : low ? [[0, 0, wt * 1.3], [0.5, -0.2, wt]] : deer ? [[0, 0, wt * 2], [0.36, 0.07, wt * 0.95], [0.68, -0.07, wb]] : [[0, 0, wt * 1.9], [0.4, 0.13, wt], [0.74, -0.13, wb]];
  const foreJ = col0 ? [[0, 0, wt * 1.15], [0.5, 0, wt]] : low ? [[0, 0, wt * 1.2], [0.5, -0.2, wt]] : deer ? [[0, 0, wt * 1.4], [0.48, 0.02, wb * 1.15]] : [[0, 0, wt * 1.3], [0.5, -0.03, wb * 1.2], [0.8, 0.04, wb]];
  const turn = (c, fn) => { c.save(); c.translate(X(0), Y(cy)); c.rotate(-ang); c.translate(-X(0), -Y(cy)); fn(); c.restore(); };
  const hind = (c, col, off) => {                                        // the folded jumping leg: a big haunch, the shank back down to the heel, a long foot flat on the ground
    const k = 0.75 + G.hop * 0.5, fl = 4 + G.hop * 4, hpx = hipX + off + 1.5, hpy = Math.max(hipY, 4.5) + 1, kx = hpx + 5 * k * (1 - kick) - kick * 2, ky = hpy * ((G.quad ? 1.2 : 0.95) - 0.4 * kick) + (1 - kick), ex = hpx - 0.5 - kick * 5.5 * k, ey = 1.6 + kick * 2.2;
    chain(c, [[hpx, hpy, 5 + G.hop * 3], [kx, ky, 3.6 + G.hop * 1.6], [ex, ey, 2.3]], col);
    chain(c, [[ex, ey, 2.3], [ex + fl * (1 - kick * 1.5), Math.max(1.1, ey - 0.5 - kick * 2), 2]], col);
  };
  const legs = (far) => {
    if (m.slug) return;
    if (G.feet === 'crab') {                                               // four jointed legs a side, fanned out, knees up, scuttling
      for (let i = 0; i < 4; i++) { const q = i - 1.5, bx = q * A * 0.36 + (far ? 1.5 : 0), by = under(q * 0.36)[1] + 1, st = run ? Math.sin((ph + i / 4 + (far ? 0.5 : 0)) * TAU) * 1.5 : 0, kx = bx + q * 3 + (far ? 1.5 : 0), fx = kx + q * 1.4 + st; both((c) => line(c, far ? D : S, 1.7, [bx, by, kx, by + 0.8 + Math.abs(q) * 0.7, fx, Math.max(0.6, Math.abs(st) * 0.4)])); }
      return;
    }
    const col = far ? limbFar : limb, sh = far ? 0.5 : 0, off = !far ? 0 : bird ? 3.4 + wb * 0.5 : col0 ? wt * 0.6 : Math.max(3.6, wb + 2.2), o = { ...lo, hoof: tone(limb, far ? -0.75 : -0.62) };
    if (hopper) both((c) => hind(c, col, off * 0.8)); else both((c) => leg(c, hipX + off, hipY, frac(ph + sh), col, o, hindJ));
    if (G.quad) both((c) => leg(c, shoP[0] - off + (hopper ? 2 : 0), shoP[1], frac(ph + sh + 0.27), col, hopper ? { ...o, wb: 1.7 } : o, hopper ? [[0, 0, 2.6], [0.5, 0.04, 1.9]] : foreJ));
    else if (hopper) { const [ax, ay] = Bp(0.55, -0.35), sw = run ? Math.sin(ph * TAU + (far ? 2 : 0)) : 0; both((c) => chain(c, [[ax + off * 0.5, ay + 1, 2.4], [ax + 2.2 + off * 0.5, ay - 3 - sw, 1.7], [ax + 4.4 + off * 0.5, ay - 2.6 - sw, 1.5]], col)); }   // small arms, held in front
  };
  const earAt = (off, col, inner) => {                                      // ears stand on the back of the skull
    if (G.ears <= 0.15 || G.trunk > 0.4) return;
    const e = 2 + G.ears * (G.head === 'point' ? 6.5 : 4.5), bx = hx - sr * 0.45 + off * (1 + G.ears), by = hy + sr * 0.55;
    if (G.head === 'round') { disc(g, col, bx + 0.3, by + 1, 1.2 + G.ears * 1.2); if (inner) disc(g, inner, bx + 0.5, by + 0.8, 0.4 + G.ears * 0.6); return; }
    poly(g, col, [bx - 1.4, by, bx - 1.2 - e * 0.12, by + e * 0.8, bx - 0.4 - e * 0.12, by + e, bx + 0.4, by + e * 0.75, bx + 1.2, by + 0.4]);
    if (inner && e > 4.5) line(g, inner, 1.1, [bx, by + 1, bx - 0.4 - e * 0.08, by + e - 1.6]);
  };
  const hornAt = (off, col) => {
    if (G.horns > 0.1) { const L = 3 + G.horns * 7, bx = hx + off + 0.5, by = hy + sr - 0.8; both((c) => line(c, col, 1.4 + G.horns * 0.8, [bx, by, bx + L * 0.1, by + L * 0.95, bx - L * 0.6, by + L * 0.8], 1)); }
    if (G.antler > 0.1) {                                                   // a beam up and back, tines pointing up
      const L = 4 + G.antler * 9, bx = hx - 0.5 + off, by = hy + sr - 1, w = 1.3 + G.antler * 0.5;
      both((c) => { line(c, col, w, [bx, by, bx - L * 0.1, by + L * 0.6, bx - L * 0.7, by + L * 0.7], 1); for (const t of [0.35, 0.65, 0.95]) { const qx = bx - L * 0.7 * t * t, qy = by + L * 0.7 * t; line(c, col, w, [qx, qy, qx + L * 0.12, qy + L * 0.38]); } });
    }
  };
  const batWing = (dx, dy, col, rib) => {                                  // a bat's wing, held up and back: an arm to the wrist, three long fingers, and the skin between them cut in deep scallops
    const [sx0, sy0] = top(0.25), sx = sx0 + dx, sy = sy0 - 1.5 + dy, L = 8 + G.wing * 6, f = run ? Math.sin(ph * TAU) * 2.5 : 0, q = (a, b) => [sx + a * L, sy + b * L + f * Math.min(1, -a * 1.2)];
    poly(g, col, [sx + 1.5, sy, ...q(-0.2, 0.75), ...q(-0.9, 1.15), ...q(-0.62, 0.62), ...q(-1.45, 0.5), ...q(-0.72, 0.3), ...q(-1.25, -0.15), ...q(-0.45, 0.14), sx - 3.5, sy - 2.5]);
    if (rib) { for (const [a, b] of [[-0.9, 1.15], [-1.45, 0.5], [-1.25, -0.15]]) line(g, rib, 1, [...q(-0.2, 0.75), ...q(a, b)]); line(g, rib, 1.5, [sx + 1, sy, ...q(-0.2, 0.75)]); }
  };
  // ---- behind the body: far legs, far wing, tail, far ear and horn
  legs(true);
  const bat = G.wing > 0.8 && G.head !== 'beak'; if (bat) batWing(4, 1, tone(C, -0.6));
  const [tx, ty] = m.slug ? [0, 0] : Bp(-0.93, 0.3), sw = run ? Math.sin(ph * TAU) * 1.5 : 0;
  if (m.slug) { /* the slug's tail is its body */ }
  else if (G.tail === 'feather') { const k = bird ? 1 + G.wing * 0.5 : 1; poly(g, S, [tx + 4, ty + 2, tx - 3 * k, ty + 3 + 3.5 * k, tx - 4.5 * k, ty + 1 + 1.5 * k, tx - 3.2 * k, ty + 0.5, tx + 4, ty - 2.5]); }
  else if (G.tail === 'curl') both((c) => { c.strokeStyle = S; c.lineWidth = 1.5; c.beginPath(); c.arc(X(tx - 1.8), Y(ty + 1.5), 2.2, 0.9, 6); c.stroke(); });
  else if (G.tail === 'puff') disc(g, tone(C, 0.55), tx - 0.8, ty + 1.5, 2.6);
  else if (G.tail === 'thick') { const [bx, by] = Bp(-0.7, 0), R = m.rb * 0.62, ex = Math.min(bx, -A) - m.rb - 7 - G.len * 4; both((c) => sweep(c, [[bx, by, R], [(bx + ex) / 2 - 1, Math.max(2.4, by * 0.42), 2.4 + G.bulk], [ex, 1.4 + sw * 0.3, 1.1]], C)); g.fillStyle = C; g.beginPath(); g.arc(X(bx), Y(by), R, 0, 7); g.fill(); }
  else if (G.tail === 'stub') both((c) => sweep(c, [[tx + 2, ty + 1, 1.3], [tx - 2.2, ty + (deer ? 2.6 : -0.6), 0.9]], S));
  else if (G.tail === 'long' && cat) both((c) => { sweep(c, [[tx + 2, ty + 1, 1.3], [tx - 3.5, ty - 2.5, 1.1], [tx - 6.5, ty - 6.5 - sw * 0.4, 1], [tx - 9.5, ty - 7.2 - sw, 1], [tx - 11.5, ty - 5 - sw, 1]], S); sweep(c, [[tx - 11.5, ty - 5 - sw, 1], [tx - 12, ty - 3.4 - sw, 1.1]], D); });   // a cat's: out, down, and up again at the tip
  else if (G.tail === 'long') { const ey = Math.max(2.5, ty - m.rb * 1.5 - 2); both((c) => { sweep(c, [[tx + 2, ty + 1.5, 1.1], [tx - 2.8, ty + 0.3, 0.9], [tx - 3.6 - sw, ey + 1.5, 0.9]], S); disc(c, D, tx - 3.6 - sw, ey, 1.5); }); }   // hangs clear of the rump, with a tuft
  earAt(1.8, D); hornAt(-1.6, BONE_D);

  // ---- the skin: body, neck and head in one layer, so coat and shade stay inside the silhouette
  const b = layer(MW, MH), w = (i) => (run && m.slug ? Math.sin(ph * TAU - i * 1.3) * 0.7 : 0);
  if (G.neck > 0.08) {                                                      // long necks rise first, then reach forward; a bird's is thin and bends back
    const [n0x, n0y] = m.slug ? [m.nx - 3, m.ny + bob - 2.5] : bird ? Bp(0.6, 0.35) : low ? Bp(0.7, 0) : Bp(0.62, 0.3), back = bird ? 3.5 : 2.2, mx = (n0x + hx) / 2 - G.neck * back + nod * 0.4, my = (n0y + hy) / 2 + G.neck * 1.5;
    const w0 = bird ? 3.4 + G.bulk * 3 : m.slug ? 6 : m.rb * (deer ? 1.15 : low ? 0.75 : 1.3), w2 = bird ? 2 + G.bulk * 1.5 : sr * (deer ? 1.25 : 1.5);
    chain(b, [[n0x, n0y, Math.max(bird ? 3 : 5, w0)], [mx, my, Math.max(bird ? 2.2 : 3.6, (w0 * 0.35 + w2 * 0.65) - G.neck * 0.8)], [hx - 0.3, hy - 0.5, w2]], HC);
  }
  if (m.slug) sweep(b, [[-m.hl - 7, 2.3 + w(0), 2.2], [-m.hl * 0.4, cy * 0.9 + w(1), m.rb * 0.75], [m.hl * 0.5, cy + w(2), m.rb * 0.8], [m.nx - 1, cy + 1 + w(3), m.rb * 0.7]], C);
  else turn(b, () => { b.fillStyle = C; bodyPath(b, po, A, m.rb, cy); b.fill(); });
  b.globalCompositeOperation = 'source-atop';
  const R = (x, y) => (hashStr(x + ':' + y) % 100) / 100;
  if (G.coat === 'spots') { b.fillStyle = D; for (let x = 2; x < MW; x += 4) for (let y = 1; y < MH; y += 3) if (Y(y) < MG - 2) b.fillRect(x + ((y / 3) % 2 ? 2 : 0) + rnd(R(x, y)), y + rnd(R(y, x)), R(x, y + 1) > 0.5 ? 2 : 1, 1 + (R(x + 1, y) > 0.6)); }
  if (G.coat === 'patch') { b.fillStyle = G.c2; for (let x = 1; x < MW; x += 5) for (let y = 0; y < MH; y += 5) { const ox = ((y / 5) % 2 ? 2 : 0) + rnd(R(x, y) * 1.5), oy = rnd(R(y, x) * 1.5); b.fillRect(x + ox, y + oy, 3, 3); b.fillRect(x + ox + (R(x, y + 2) > 0.5 ? 3 : -1), y + oy + 1, 1, 2); b.fillRect(x + ox + 1, y + oy + (R(x + 2, y) > 0.5 ? 3 : -1), 2, 1); } }
  if (G.coat === 'stripe') { b.fillStyle = G.c2; for (let x = -MH; x < MW; x += 4) { b.beginPath(); b.moveTo(x, 0); b.lineTo(x + 1.6, 0); b.lineTo(x + 1.6 + MH * 0.18, MH); b.lineTo(x + MH * 0.18, MH); b.fill(); } }
  if (G.coat === 'band' && !m.slug) { b.fillStyle = G.c2; b.fillRect(X(-A * 0.62), 0, A * 0.95, MH); }
  if (!m.slug) turn(b, () => {
    if (G.coat === 'belly') { b.fillStyle = G.c2; b.fillRect(0, Y(cy - m.rb * po.waist * 0.3), MW, MH); }
    b.fillStyle = 'rgba(70,30,95,0.2)'; b.fillRect(0, Y(cy - m.rb * po.waist * (G.coat === 'belly' ? 0.72 : 0.45)), MW, MH);                 // the underside sits in shade
  });
  else { b.fillStyle = 'rgba(70,30,95,0.2)'; b.fillRect(0, Y(1.8), MW, MH); }
  b.globalCompositeOperation = 'source-over';
  // the head, on top of the coat: a hoofed animal carries its nose down
  const hd = layer(MW, MH), H = G.head, pitch = H === 'muzzle' ? (deer ? -0.42 : col0 ? -0.25 : -0.1) : 0, cp = Math.cos(pitch), sp = Math.sin(pitch), hp = (lx, ly) => [hx + (lx * cp - ly * sp) * sr, hy + (lx * sp + ly * cp) * sr];
  const head = (p) => poly(hd, HC, p.flatMap((v, i) => (i % 2 ? [] : hp(v, p[i + 1])))); let tipX = hx + sr, tipY = hy;
  if (H === 'muzzle') { const L = 1.9 + G.bulk * 0.45; [tipX, tipY] = hp(L, -0.3); head(HEADS.muzzle(L)); }
  else if (H === 'snout') { tipX = hx + sr * 1.2; tipY = hy - sr * 0.2; head(HEADS.snout()); }
  else if (H === 'point') { const L = 1.9 + G.len * 0.35; tipX = hx + sr * L; tipY = hy - sr * 0.35; head(HEADS.point(L)); }
  else if (H === 'round') { tipX = hx + sr * 1.25; tipY = hy - sr * 0.3; head(HEADS.round()); }
  else if (H === 'wide') head(HEADS.wide());
  else if (H === 'jaw') { const J = 6 + G.len * 3; tipX = hx + sr + J; head([-1, 0.6, 0, 1.3, 0.7, 1.3, 1, 0.5]); poly(hd, HC, [hx - sr, hy + sr * 0.6, hx + sr, hy + sr * 0.5, tipX - 1.5, hy + 0.6, tipX, hy + 1.4, tipX, hy - 2.2, hx - sr, hy - sr * 0.9]); }
  else if (H === 'plain') { tipX = hx + sr * 1.05; head(HEADS.plain()); }
  else head(HEADS.beak());
  hd.globalCompositeOperation = 'source-atop';
  if (G.coat === 'belly') { hd.fillStyle = G.c2; hd.fillRect(0, rnd(Y(hy - sr * 0.4)), MW, MH); }
  if (H === 'snout') { hd.fillStyle = tone(HC, 0.4); hd.fillRect(rnd(X(tipX)), 0, 3, MH); }
  if (H === 'round') { hd.fillStyle = tone(HC, 0.5); hd.fillRect(rnd(X(hx + sr * 0.6)), rnd(Y(hy)), MW, MH); }
  b.drawImage(hd.canvas, 0, 0); g.drawImage(b.canvas, 0, 0);

  // ---- on the body
  if (G.spike > 0.12 && !m.slug) {                                         // quills follow the line of the back and lean toward the tail
    const n = 5 + rnd(G.len * 4 + G.spike * 4), sh = 1.5 + G.spike * 4.5, u0 = -0.98, u1 = G.neck > 0.08 ? 0.5 : 0.62;
    for (let i = 0; i < n; i++) { const u = u0 + (i / (n - 1)) * (u1 - u0), [sx, sy] = top(u), k = sh * (0.75 + 0.25 * Math.sin((i / (n - 1)) * Math.PI)), lean = -0.5 - Math.max(0, -u) * 0.9; poly(g, i % 2 ? D : tone(C, -0.62), [sx - 1.6, sy - 1.2, sx + lean * k * 0.7, sy + k * (0.9 - Math.max(0, -u - 0.5) * 0.9), sx + 1.6, sy - 0.8]); }
  }
  if (G.wing > 0.25 && !bat) { const k = G.wing, wp = (dy, col) => poly(g, col, [m.hl * 0.45, cy + m.rb * 0.5 + dy, -A * 0.75 - k * 3, cy + m.rb * 0.25 + k * 1.5 + dy, -m.hl * 0.5, cy - m.rb * 0.35 + dy, m.hl * 0.35, cy - m.rb * 0.15 + dy]); wp(-1, tone(C, -0.4)); wp(0, tone(C, -0.16)); }
  if (bat) batWing(0, 0, D, tone(C, -0.62));
  if (G.shell > 0.12) {
    const Sc = G.c2 === BONE || G.c2 === '#fff3dc' ? P.coral : G.c2, Sd = tone(Sc, -0.4);
    if (m.slug || H === 'stalk') {                                         // a snail's spiral
      const r = 2.5 + G.shell * 6.3, sx = X(-m.hl * 0.35 - 2.5), sy = Y(cy + m.rb * 0.4 + r * 0.55);
      g.fillStyle = Sc; g.beginPath(); g.arc(sx, sy, r, 0, 7); g.fill();
      g.strokeStyle = Sd; g.lineWidth = 1.4; g.beginPath(); for (let a = 0; a < 9.5; a += 0.3) { const q = 0.6 + (a / 9.5) * (r - 2); if (a === 0) g.moveTo(sx + q, sy); else g.lineTo(sx + Math.cos(a) * q, sy + Math.sin(a) * q); } g.stroke();
    } else {                                                               // a tortoise's dome, with scutes
      const rx = A * (0.62 + G.shell * 0.4), ry = m.rb * (0.7 + G.shell * 0.75), by = cy - m.rb * 0.25, d = layer(MW, MH);
      d.fillStyle = Sc; d.beginPath(); d.ellipse(X(-0.5), Y(by), rx, ry, 0, Math.PI, TAU); d.fill(); d.fillRect(X(-0.5 - rx), Y(by), rx * 2, 1.5); d.globalCompositeOperation = 'source-atop';
      d.fillStyle = Sd; const y0 = rnd(Y(by)); for (let y = y0 - 1; y > 0; y -= 4) { d.fillRect(0, y, MW, 1); for (let x = ((y0 - y) / 4) % 2 ? 2 : 0; x < MW; x += 5) d.fillRect(x, y - 3, 1, 3); }
      d.fillStyle = 'rgba(255,244,200,0.3)'; d.fillRect(0, 0, MW, rnd(Y(by + ry * 0.62)));
      g.drawImage(d.canvas, 0, 0);
    }
  }
  earAt(0, G.trunk > 0.4 ? S : HC, G.c2); hornAt(0.8, BONE);
  if (eleph && G.ears > 0.15) { const e = 2.2 + G.ears * 2.6, ear = (col, k, dx) => shape(g, col, hx - sr * 0.75 + dx, hy + sr * 0.75, e * k, [-1, 0, -0.2, 0.25, 0.9, 0, 1, -1.6, 0.3, -2.5, -0.7, -2.2, -1.15, -1.1]); ear(S, 1, 0); ear(G.c2, 0.62, 0.2); }
  if (G.horns > 0.45 && H === 'muzzle') poly(g, tone(HC, -0.2), [tipX - 1.6, tipY - sr * 0.4, tipX - 0.4, tipY - sr * 0.4 - 3.2, tipX + 0.6, tipY - sr * 0.3]);   // a goat's beard
  if (G.trunk > 0.15) {                                                  // hangs from the face, curls forward at the tip, sways at a run
    const L = 4 + G.trunk * 14, sw2 = run ? Math.sin(ph * TAU) * 1.5 : 0, bx = tipX - 1.4, by = hy - sr * 0.2, end = Math.max(1.6, by - L), wd = 2.2 + G.trunk * 1.8;
    chain(g, [[bx - 0.5, by, wd + 2], [bx + 1.2 + sw2 * 0.4, (by + end) / 2, wd], [bx + 0.8 + sw2, end + 1.5, wd * 0.75], [bx + 3.4 + sw2, end + 0.8, wd * 0.6]], HC);
  }
  if (G.tusk > 0.12) { const L = 2.5 + G.tusk * 4.5, ty0 = eleph ? hy - sr * 0.75 : tipY - 2.2; line(g, BONE, 1.7, [tipX - 2, ty0, tipX + L * 0.5, ty0 - 2.2, tipX + L * 0.95, ty0 + 0.6], 1); }
  if (G.nose > 0.1) { const L = 2.5 + G.nose * 6; poly(g, BONE, [tipX - 2.4, tipY + 1, tipX + L * 0.2, tipY + 1.8 + L, tipX + 0.8, tipY]); }
  // the face
  const ex = hx + sr * 0.2, ey = hy + sr * 0.45;
  if (H === 'beak') { poly(g, P.orange, [hx + sr - 1, hy + 1.3, hx + sr + 4.6, hy - 0.7, hx + sr - 1, hy - 2]); eye(g, ex, ey, big); if (G.neck < 0.45 && G.horns < 0.1 && G.antler < 0.1) { px(g, hx - 1.5, hy + sr + 1.6, 3, 2, G.c2); px(g, hx - 0.5, hy + sr + 2.4, 2, 1, G.c2); px(g, hx + sr - 1.5, hy - 1.8, 1, 2, G.c2); } }
  else if (H === 'snout') { px(g, tipX + 1, tipY + 1, 1, 2, tone(HC, -0.45)); eye(g, ex, ey + 0.4, big); }
  else if (H === 'muzzle') { px(g, tipX - 0.6, tipY + 1.2, 1, 1, D); eye(g, ...hp(0.15, 0.45), big); }
  else if (H === 'point' || H === 'round') { px(g, tipX - 1, tipY + 1, 2, 2, INK); eye(g, ex, ey, big); }
  else if (H === 'wide') { eye(g, hx + 0.2, hy + sr * 1.0, 0, 1); line(g, D, 1, [hx - 1, hy - sr * 0.3, hx + sr * 1.1, hy - sr * 0.15]); }
  else if (H === 'jaw') { const J = tipX - hx - sr; px(g, hx + sr - 1, hy - 0.6, rnd(J), 1, tone(HC, -0.5)); g.fillStyle = '#ffffff'; for (let i = 1; i < J - 1; i += 2) g.fillRect(rnd(X(hx + sr + i)), rnd(Y(hy - 0.6)), 1, 1); eye(g, hx + 0.6, hy + sr + 0.6, 0); px(g, tipX - 1.5, hy + 1.2, 1, 1, D); }
  else if (H === 'plain') eye(g, hx + sr * 0.35, ey, big);
  else {                                                                   // eyes on stalks
    const sw2 = run ? Math.sin(ph * TAU) : 0.3;
    for (const [dx, hgt] of [[-1.2, 5.5], [2.4, 5]]) { const sx = hx + dx + sw2 * 0.9, sy = hy + sr - 1 + hgt; line(g, S, 1.4, [hx + dx * 0.5, hy + sr - 1, sx, sy]); eye(g, sx, sy, 0, 1); }
    px(g, hx + sr * 0.3, hy - 0.5, 2, 1, D);
  }

  // ---- in front: near legs and the pincers
  legs(false);
  if (G.claw > 0.12) {                                                   // a pincer held out in front, open
    const k = 2.5 + G.claw * 3.5, [ax, ay0] = Bp(0.8, 0), ay = ay0 - m.rb * 0.1, cx = Math.max(ax, hx) + 3 + k, cyy = ay + 2.5 + (run ? Math.sin(ph * TAU) : 0);
    line(g, S, 2, [ax - 2, ay, cx - k * 0.6, cyy]);
    disc(g, C, cx, cyy, k * 0.7); poly(g, C, [cx - k * 0.3, cyy + k * 0.65, cx + k * 1.5, cyy + k * 1.1, cx + k * 0.6, cyy + 0.3]); poly(g, D, [cx - k * 0.2, cyy - k * 0.65, cx + k * 1.4, cyy - k * 0.5, cx + k * 0.6, cyy - 0.3]);
  }
}
/** Hard pixels the way the animals want them: no ink line. The underside of every shape drops a tone, and the rim outside is a darker shade of whatever it touches, so a green frog still reads on grass. Whatever is on g.thin (legs, tails, horns) gets no rim, so it stays thin. */
function finish(g) {
  const { width: w, height: h } = g.canvas, img = g.getImageData(0, 0, w, h), d = img.data, solid = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) { if (d[i * 4 + 3] >= 110) { solid[i] = 1; d[i * 4 + 3] = 255; } else d[i * 4 + 3] = 0; }
  const mixTo = (i, j, k) => { for (let c = 0; c < 3; c++) d[i * 4 + c] = Math.round(d[j * 4 + c] + ([46, 31, 62][c] - d[j * 4 + c]) * k); d[i * 4 + 3] = 255; };
  // clean the edge the way a pixel artist would: fill one-pixel notches, then take off one-pixel spurs
  const nb = (i, x, y) => (x > 0 && solid[i - 1]) + (x < w - 1 && solid[i + 1]) + (y > 0 && solid[i - w]) + (y < h - 1 && solid[i + w]);
  const fill = [], spur = [], thin = g.thin ? g.thin.getImageData(0, 0, w, h).data : null, rim = (i) => solid[i] && !(thin && thin[i * 4 + 3] >= 110);   // thin parts get no rim
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, n = nb(i, x, y); if (!solid[i] && n >= 3) fill.push(i); else if (solid[i] && n === 0) spur.push(i); }
  for (const i of fill) { const j = solid[i - 1] ? i - 1 : solid[i + 1] ? i + 1 : i - w; for (let c = 0; c < 4; c++) d[i * 4 + c] = d[j * 4 + c]; solid[i] = 1; }
  for (const i of spur) { solid[i] = 0; d[i * 4 + 3] = 0; }
  for (let y = h - 2; y >= 0; y--) for (let x = 0; x < w; x++) { const i = y * w + x; if (solid[i] && !solid[i + w]) mixTo(i, i, 0.24); }
  if (EDGE) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; if (solid[i]) continue;
    const j = y > 0 && rim(i - w) ? i - w : x > 0 && rim(i - 1) ? i - 1 : x < w - 1 && rim(i + 1) ? i + 1 : y < h - 1 && rim(i + w) ? i + w : -1;
    if (j >= 0) mixTo(i, j, EDGE);
  }
  g.putImageData(img, 0, 0); return g.canvas;
}
let EDGE = 0.5;
/** For the contact sheet: how dark the rim around an animal is (0 for none). */
export const setEdge = (v) => { EDGE = v; };
/** How much the saddle bobs with the mount in a frame, in art pixels (up is positive). Slugs glide and hoppers get their bounce from the stage. */
export const mountBob = (G, frame) => (frame === 0 || G.legs < 0.06 || G.hop > 0.45 ? 0 : Math.abs(Math.sin(((frame - 1) / 4) * 2 * Math.PI)) * 1.1);
export const mountKey = (G) => 'jm7_' + hashStr([...GENES, ...Object.keys(PARTS), 'c1', 'c2'].map((k) => G[k]).join('|')).toString(36);

function sheet(scene, key, w, h, n, paint, snap = snapInk) {
  if (scene.textures.exists(key)) return key;
  const c = document.createElement('canvas'); c.width = w * n; c.height = h; const out = c.getContext('2d');
  for (let i = 0; i < n; i++) { const g = layer(w, h); paint(g, i); out.drawImage(snap(g), i * w, 0); }
  const tex = scene.textures.addCanvas(key, c); for (let i = 0; i < n; i++) tex.add(i, 0, i * w, 0, w, h);
  return key;
}
/** The sprite sheet for one genome (made once, then reused by key). */
export function mountTexture(scene, G) {
  return sheet(scene, mountKey(G), MW, MH, MOUNT_FRAMES, (g, f) => paintMount(g, G, f > 0, f > 0 ? (f - 1) / 4 : 0, mountBob(G, f)), finish);
}

// ---------------------------------------------------------------- the knight
export const RW = 30, RH = 36, RCX = 15, RCY = 21;         // rider canvas; (RCX, RCY) is the middle of the body
export const RIDER_STANCES = ['lean', 'up', 'duck'], RIDER_MOODS = ['normal', 'shock', 'dead'];
export const riderFrame = (stance, mood) => RIDER_STANCES.indexOf(stance) * 3 + RIDER_MOODS.indexOf(mood);
const METALS = [
  { hi: '#c3cad9', mid: '#8d97ae', lo: '#5d6680', deep: '#3d4460' },          // iron
  { hi: '#8a90a6', mid: '#5a607a', lo: '#3d4460', deep: '#2a2f48' },          // blackened
  { hi: '#f2c98a', mid: '#c8935a', lo: '#8f5f3a', deep: '#5f3d28' },          // bronze
];
const polished = (m) => ({ hi: '#ffffff', mid: tone(m.hi, 0.35), lo: m.mid, deep: m.lo }), GOLD = '#ffd84d';
const SKIN = ['#f6c9a0', '#e0a878', '#b9774f', '#8a5a3c'];
/**
 * The knight: a grown rider in full plate, seen from the side, all straight edges, drawn in whole pixels and never rotated (leaning is a
 * row-by-row shear). `look` picks the shapes (see LOOK in the model): helm, visor, crest, surcoat pattern, build and metal. The shop
 * upgrades what is there: helm and plate turn polished with gold trim; shield, plume and cape are added.
 */
export function riderTexture(scene, color, accent, gear = [], look = null) {
  const K = cleanLook(look), has = (k) => gear.includes(k), M = METALS[K.metal], H = has('helm') ? polished(M) : M, B = has('plate') ? polished(M) : M, L = M;
  const skin = SKIN[hashStr(color) % SKIN.length], broad = K.build === 1 ? 1 : 0;
  return sheet(scene, `jr5_${color}${accent}${[...gear].sort().join('')}${LOOK_KEYS.map((k) => K[k]).join('')}`, RW, RH, 9, (g, i) => {
    const stance = RIDER_STANCES[Math.floor(i / 3)], mood = RIDER_MOODS[i % 3], r = (c, x, y, w, hh) => { g.fillStyle = c; g.fillRect(x, y, w, hh); };
    if (stance === 'lean') g.transform(1, 0, -0.22, 1, 6, 0); if (stance === 'duck') g.translate(0, 3);
    if (has('cape')) { g.fillStyle = accent; g.beginPath(); g.moveTo(12, 13); g.lineTo(2, 27); g.lineTo(8, 27); g.lineTo(13, 21); g.fill(); r(tone(accent, -0.3), 5, 23, 1, 4); r(tone(accent, -0.3), 8, 19, 1, 4); }
    if (has('plume')) { r(accent, 9, 0, 7, 2); r(accent, 5, 1, 6, 2); r(accent, 3, 3, 4, 3); r(accent, 2, 6, 3, 3); r(tone(accent, -0.3), 6, 3, 4, 1); r(tone(accent, -0.3), 4, 6, 1, 3); }
    // leg: thigh forward along the saddle, knee cop, greave down, sabaton
    r(L.mid, 12, 23, 6, 3); r(L.lo, 12, 25, 6, 1); r(L.hi, 17, 23, 2, 3); r(L.mid, 15, 26, 4, 5); r(L.lo, 15, 26, 1, 5); r(L.hi, 18, 27, 1, 3); r(L.deep, 15, 31, 6, 2); r(L.lo, 15, 31, 5, 1);
    // surcoat in the player's colour over the hips: a darker fold, a hem in the second colour, and the chosen pattern
    r(color, 11 - broad, 18, 8 + broad, 5); r(tone(color, -0.3), 11 - broad, 18, 2, 5); r(color, 10 - broad, 22, 3, 2);
    if (K.coat === 1) r(accent, 15, 18, 2, 5); else if (K.coat === 2) { r(P.cream, 15, 18, 2, 5); r(P.cream, 13, 19, 6, 1); } else if (K.coat === 3) r(accent, 15, 18, 4, 5);
    r(accent, 11 - broad, 22, 8 + broad, 1); r(P.ink, 11 - broad, 20, 8 + broad, 1); r(GOLD, 15, 20, 2, 1);
    // breastplate and gorget
    r(B.mid, 11 - broad, 13, 8 + broad, 5); r(B.lo, 11 - broad, 13, 2, 5); r(B.hi, 16, 14, 2, 3); r(B.deep, 12, 12, 6, 1); if (has('plate')) { r(GOLD, 11 - broad, 17, 8 + broad, 1); r(GOLD, 18, 13, 1, 4); }
    // helm: four shapes on the same head
    if (K.helm === 0) { r(H.mid, 11, 4, 9, 8); r(H.mid, 12, 3, 7, 1); }
    else if (K.helm === 1) { r(H.mid, 11, 5, 9, 7); r(H.mid, 12, 3, 7, 2); r(H.mid, 13, 2, 5, 1); }
    else if (K.helm === 2) { r(H.mid, 11, 5, 9, 7); r(H.mid, 12, 3, 7, 2); r(H.mid, 13, 2, 5, 1); r(H.mid, 14, 1, 3, 1); r(H.mid, 15, 0, 1, 1); r(H.mid, 20, 8, 2, 2); }
    else { r(H.mid, 10, 3, 11, 10); r(H.deep, 10, 3, 11, 1); }
    r(H.lo, K.helm === 3 ? 10 : 11, 5, 2, 7); r(H.hi, 15, 4, 3, 2); if (K.helm !== 3) { r(H.mid, 20, 8, 1, 3); r(H.lo, 12, 11, 8, 1); }
    // visor: a slit, bars, or an open face
    const eyes = (c1, c2) => { if (mood === 'normal') { r(c1, 16, 7, 1, 2); r(c1, 19, 7, 1, 2); } else if (mood === 'shock') { r(c2, 15, 7, 2, 2); r(c2, 18, 7, 2, 2); } else { r(H.lo, 15, 8, 1, 1); r(H.lo, 18, 8, 1, 1); } };
    if (K.visor === 0) { r(P.ink, 14, 7, 7, 2); eyes(GOLD, '#ffffff'); if (K.helm === 3) r(P.ink, 17, 6, 1, 6); else { r(H.deep, 17, 10, 1, 1); r(H.deep, 19, 10, 1, 1); } }
    else if (K.visor === 1) { r(P.ink, 14, 6, 7, 5); eyes(GOLD, '#ffffff'); for (const x of [15, 17, 19]) r(H.mid, x, 6, 1, 5); r(H.hi, 14, 8, 7, 1); }
    else { r(skin, 14, 6, 6, 5); r(tone(skin, -0.25), 14, 10, 6, 1); r(skin, 20, 8, 1, 2); if (mood === 'dead') { r(P.ink, 17, 7, 2, 1); r(P.ink, 17, 10, 2, 1); } else { r(P.ink, 17, 7, 1, mood === 'shock' ? 3 : 2); r(tone(skin, -0.5), 17, 10, mood === 'shock' ? 2 : 3, 1); } }
    // crest
    if (K.crest === 1) { r(H.hi, 12, K.helm === 2 ? 1 : 2, 6, 1); r(H.mid, 10, 3, 2, 2); r(H.lo, 9, 4, 1, 3); }
    else if (K.crest === 2) { for (const [x, d] of [[10, -1], [19, 1]]) { r(P.cream, x, 2, 2, 3); r(P.cream, x + d, 0, 2, 3); r(tone(P.cream, -0.3), x, 4, 2, 1); } }
    else if (K.crest === 3) { r(P.cream, 8, 3, 4, 2); r(P.cream, 6, 1, 4, 2); r(P.cream, 5, 0, 2, 1); r(tone(P.cream, -0.25), 9, 5, 3, 1); r(tone(P.cream, -0.25), 7, 3, 2, 1); }
    if (has('helm')) { r(GOLD, K.helm === 3 ? 10 : 11, 5, K.helm === 3 ? 11 : 10, 1); r(GOLD, K.helm === 3 ? 10 : 11, 12, K.helm === 3 ? 11 : 9, 1); }
    // pauldron, then the lance arm: upper arm, forearm, gauntlet
    r(B.mid, 10 - broad, 12 - broad, 6 + broad, 4 + broad); r(B.hi, 11 - broad, 12 - broad, 4 + broad, 1); r(B.lo, 10 - broad, 15, 6 + broad, 1); if (has('plate')) r(GOLD, 10 - broad, 14, 6 + broad, 1);
    r(L.mid, 13, 16, 3, 3); r(L.mid, 15, 17, 5, 3); r(L.hi, 15, 17, 4, 1); r(L.lo, 13, 19, 7, 1); r(L.deep, 19, 16, 3, 4); r(L.lo, 19, 16, 2, 1);
    if (has('shield')) {
      g.fillStyle = L.deep; g.beginPath(); g.moveTo(17, 12); g.lineTo(27, 12); g.lineTo(27, 21); g.lineTo(22, 27); g.lineTo(17, 21); g.fill();
      g.fillStyle = accent; g.beginPath(); g.moveTo(18, 13); g.lineTo(26, 13); g.lineTo(26, 20.5); g.lineTo(22, 25.5); g.lineTo(18, 20.5); g.fill();
      r(P.cream, 21, 14, 2, 10); r(P.cream, 19, 16, 7, 2); r(tone(accent, -0.3), 18, 13, 1, 7);
    }
  });
}
export const BW = 20, BH = 28, B_OX = 17, B_FRAMES = 4;     // banner canvas; the pole stands at x = B_OX, its foot at the bottom edge
/** The banner: a pole with a swallow-tailed flag in the player's colours, four frames of waving. It trails behind the knight. */
export function bannerTexture(scene, color, accent) {
  return sheet(scene, `jb_${color}${accent}`, BW, BH, B_FRAMES, (g, f) => {
    for (let x = 0; x < 15; x++) {                                           // x counts away from the pole
      const dy = Math.round(Math.sin(x * 0.55 - (f / B_FRAMES) * 2 * Math.PI) * (0.4 + x * 0.12)), cut = x > 10 ? x - 10 : 0;
      g.fillStyle = color; g.fillRect(B_OX - 2 - x, 3 + dy, 1, 5 - cut); g.fillRect(B_OX - 2 - x, 8 + dy + cut, 1, 5 - cut);
      g.fillStyle = accent; g.fillRect(B_OX - 2 - x, 7 + dy, 1, 2 - Math.min(2, cut));
    }
    g.fillStyle = P.cream; g.fillRect(B_OX - 1, 2, 2, BH - 2); g.fillStyle = P.yellow; g.fillRect(B_OX - 2, 0, 4, 3);
  });
}

// ---------------------------------------------------------------- props
export const SDW = 22, SDH = 16, SD_OX = 11, SD_OY = 4;    // saddle canvas; (SD_OX, SD_OY) is where it rests on the mount's back
/** Saddle: a blanket in the player's colour with a cream hem and tassels, a leather seat with pommel and cantle, a stirrup. */
export function saddleTexture(scene, color, accent) {
  return sheet(scene, `js2_${color}${accent}`, SDW, SDH, 1, (g) => {
    g.fillStyle = color; g.beginPath(); g.roundRect(5, 3.5, 12, 5.5, 2); g.fill();
    g.fillStyle = P.cream; g.fillRect(5, 7.2, 12, 1.2);
    g.fillStyle = accent; for (let x = 6.5; x < 16; x += 3.4) { g.beginPath(); g.moveTo(x, 9); g.lineTo(x + 2.2, 9); g.lineTo(x + 1.1, 11); g.fill(); }
    g.fillStyle = WOOD; g.beginPath(); g.ellipse(11, 3.6, 6.4, 2.3, 0, 0, 7); g.fill(); g.beginPath(); g.arc(16.4, 2.6, 1.9, 0, 7); g.fill(); g.beginPath(); g.arc(5.4, 2.4, 2.1, 0, 7); g.fill();
    g.fillStyle = tone(WOOD, 0.3); g.fillRect(8, 2.4, 5, 1);
    g.strokeStyle = P.plum; g.lineWidth = 1; g.beginPath(); g.moveTo(12.5, 5.5); g.lineTo(12.5, 9.5); g.stroke(); g.fillStyle = STEEL; g.fillRect(11, 9.2, 3.4, 2);
  });
}
export const LW = 48, LH = 11, L_OX = 6, L_OY = 5.5;       // lance canvas; (L_OX, L_OY) is the grip. Tip at 12 track units from it.
/** Lance, frame 0 whole and frame 1 broken: a barber-pole shaft in the player's colour, a steel guard and tip. */
export function lanceTexture(scene, color) {
  return sheet(scene, 'jl_' + color, LW, LH, 2, (g, broken) => {
    const end = broken ? 19 : L_OX + 12 * PX - 3;
    for (let x = 3; x < end; x += 1) { g.fillStyle = Math.floor((x + 1) / 3.5) % 2 ? color : P.cream; const w = x < 12 ? 2.6 : 2.6 - ((x - 12) / 34) * 1.1; g.fillRect(x, L_OY - w / 2, 1.05, w); }
    g.fillStyle = P.plum; g.fillRect(3, L_OY - 1.5, 4.5, 3);
    g.fillStyle = STEEL; g.beginPath(); g.moveTo(8, L_OY - 3.6); g.lineTo(12.5, L_OY - 1.3); g.lineTo(12.5, L_OY + 1.3); g.lineTo(8, L_OY + 3.6); g.fill();
    if (broken) { g.fillStyle = P.cream; for (const [dx, dy] of [[0, -1.5], [2, 0.5], [0.5, 1.6]]) { g.beginPath(); g.moveTo(end, L_OY + dy - 0.8); g.lineTo(end + 2.5 + dx, L_OY + dy); g.lineTo(end, L_OY + dy + 0.8); g.fill(); } }
    else { g.fillStyle = STEEL; g.beginPath(); g.moveTo(end, L_OY - 1.4); g.lineTo(end + 4.5, L_OY); g.lineTo(end, L_OY + 1.4); g.fill(); }
  });
}
/** The tilt: a wooden rail on posts with bunting, as a tile that repeats along the lane. Its bottom edge is the ground. */
export const TILT_W = 48, TILT_H = 16;
export function tiltTexture(scene) {
  return sheet(scene, 'j_tilt', TILT_W, TILT_H, 1, (g) => {
    g.fillStyle = tone(WOOD, -0.25); g.fillRect(4, 5, 3, 11); g.fillRect(28, 5, 3, 11);
    g.fillStyle = WOOD; g.fillRect(0, 5, TILT_W, 3); g.fillStyle = tone(WOOD, 0.3); g.fillRect(0, 5, TILT_W, 1);
    [P.pink, P.yellow, P.sky, P.cream, P.coral, P.lilac].forEach((c, i) => { const x = 1 + i * 8; g.fillStyle = c; g.beginPath(); g.moveTo(x, 8); g.lineTo(x + 6, 8); g.lineTo(x + 3, 13); g.fill(); });
  });
}
/** A pennant on a pole for each end of a lane, in the player's colour. */
export function pennantTexture(scene, color) {
  return sheet(scene, 'j_pen' + color, 14, 30, 1, (g) => {
    g.fillStyle = P.cream; g.fillRect(2, 2, 1.8, 28); g.fillStyle = P.yellow; g.beginPath(); g.arc(2.9, 2.4, 1.7, 0, 7); g.fill();
    g.fillStyle = color; g.beginPath(); g.moveTo(3.8, 4); g.lineTo(13, 7); g.lineTo(3.8, 11); g.fill();
  });
}
