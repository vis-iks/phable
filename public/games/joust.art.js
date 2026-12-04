// Tiny Joust art: five mounts, the knight who rides them, the saddle, the lance and the tilt fence. Everything is drawn with soft
// canvas calls at one canvas pixel per art pixel and snapped to hard pixels with an ink outline (the creature technique, see
// lib/creature.js). One art pixel is 1 / PX of a track unit, so sprites agree with the duel model: a saddle sits at MOUNTS[k].h.
import { snapOutline } from '../lib/pixelart.js';
import { tone } from '../lib/creature.js';
import { P } from '../shared/palette.js';

export const PX = 3.2;                                    // art pixels per track unit
export const MW = 76, MH = 60, MG = 55;                   // mount canvas and its ground line
export const MOUNT_FRAMES = 5;                            // 0 standing, 1-4 one run cycle
/** Where the saddle sits (art pixels: x from the canvas centre, y above the ground) and how far one run cycle carries the mount (track units). */
export const SEAT = { goose: [-2, 19.2], pig: [0, 11.2], llama: [-1, 24], snail: [5, 6.4], frog: [-1, 12.8] };
export const STRIDE = { goose: 9, pig: 7, llama: 11, snail: 2.5, frog: 10 };
const frac = (v) => v - Math.floor(v);
const STEEL = '#cfd6e4', WOOD = P.brown;

function layer(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.lineCap = 'round'; g.lineJoin = 'round'; return g; }
function snap(g) { const { width: w, height: h } = g.canvas, img = g.getImageData(0, 0, w, h); snapOutline(img.data, w, h); g.putImageData(img, 0, 0); return g.canvas; }
const X = (x) => MW / 2 + x, Y = (y) => MG - y;
/** Circles swept along a path of [x, y, r] (y up from the ground): the lumpy body. */
function sweep(g, pts, colour) {
  g.fillStyle = colour;
  for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1]; for (let t = 0; t <= 1.001; t += 0.1) { g.beginPath(); g.arc(X(a[0] + (b[0] - a[0]) * t), Y(a[1] + (b[1] - a[1]) * t), a[2] + (b[2] - a[2]) * t, 0, 7); g.fill(); } }
}
/** A body with a second colour, a light top and a plum-ish belly, all kept inside its own outline. */
function skin(g, pts, c1, opts = {}) {
  const b = layer(MW, MH); sweep(b, pts, c1);
  b.globalCompositeOperation = 'source-atop';
  if (opts.belly) { b.fillStyle = opts.belly; b.fillRect(0, Y(opts.bellyY), MW, MH); }
  if (opts.spots) { b.fillStyle = opts.spots; for (let x = 3; x < MW; x += 7) for (let y = 2; y < MH; y += 6) { b.beginPath(); b.arc(x + ((y / 6) % 2 ? 3 : 0), y, 1.6, 0, 7); b.fill(); } }
  const cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
  b.fillStyle = 'rgba(255,244,200,0.3)'; b.fillRect(0, 0, MW, Y(cy + 2.5));
  b.fillStyle = 'rgba(80,30,120,0.2)'; b.fillRect(0, Y(cy - 3), MW, MH);
  g.drawImage(b.canvas, 0, 0);
}
/** A two-bone leg from a hip to a foot that walks: on the ground for 62% of the cycle, lifted for the rest. */
function leg(g, hx, hy, L, u, colour, { run, stride = L * 0.9, w = 2.4, foot = 4.2 }) {
  let fx = hx + 0.5, fy = 0;
  if (run) { if (u < 0.62) fx = hx + stride * (0.5 - u / 0.62); else { const s = (u - 0.62) / 0.38; fx = hx + stride * (-0.5 + s); fy = Math.sin(Math.PI * s) * L * 0.4; } }
  let dx = fx - hx, dy = fy - hy, dist = Math.hypot(dx, dy) || 0.01; const LL = L + 2;
  if (dist > LL) { fx = hx + (dx / dist) * LL; fy = hy + (dy / dist) * LL; dx = fx - hx; dy = fy - hy; dist = LL; }
  const bend = Math.sqrt(Math.max(0, (LL / 2) ** 2 - (dist / 2) ** 2)), kx = hx + dx / 2 - (dy / dist) * bend * 0.8, ky = hy + dy / 2 + (dx / dist) * bend * 0.8;
  g.strokeStyle = colour; g.lineWidth = w; g.beginPath(); g.moveTo(X(hx), Y(hy)); g.lineTo(X(kx), Y(ky)); g.lineTo(X(fx), Y(fy)); g.stroke();
  g.fillStyle = colour; g.fillRect(X(fx) - 1.2, Y(fy) - 2, foot, 2.4);
}
function eye(g, x, y, r, look = 0.35) { g.fillStyle = '#ffffff'; g.beginPath(); g.arc(X(x), Y(y), r, 0, 7); g.fill(); g.fillStyle = P.ink; g.beginPath(); g.arc(X(x) + r * look, Y(y) + r * 0.1, Math.max(0.9, r * 0.48), 0, 7); g.fill(); }
function tri(g, colour, ...p) { g.fillStyle = colour; g.beginPath(); g.moveTo(X(p[0]), Y(p[1])); g.lineTo(X(p[2]), Y(p[3])); g.lineTo(X(p[4]), Y(p[5])); g.fill(); }

const PAINT = {
  goose(g, run, ph, bob) {
    const C = '#fff6e6', O = P.orange, nod = run ? Math.sin(ph * 2 * Math.PI) * 1.2 : 0;
    leg(g, -0.5, 8 + bob, 7, frac(ph + 0.5), tone(O, -0.35), { run, w: 1.9, foot: 5 });
    tri(g, tone(C, -0.18), -13, 14 + bob, -18, 21 + bob, -9, 17 + bob);                                    // tail feathers
    skin(g, [[-9, 12 + bob, 5.5], [-2, 12 + bob, 7], [5, 13.5 + bob, 6]], C);
    skin(g, [[6, 15 + bob, 4], [9.5, 20 + bob, 3.2], [11.5 + nod, 26 + bob, 3], [13 + nod, 31 + bob, 3.9]], C);
    g.fillStyle = tone(C, -0.2); g.beginPath(); g.ellipse(X(-3), Y(12.5 + bob), 6.5, 3.6, 0.15, 0, 7); g.fill();     // folded wing
    tri(g, O, 15.5 + nod, 32.5 + bob, 22 + nod, 30 + bob, 15.5 + nod, 28.5 + bob);
    eye(g, 13.8 + nod, 32 + bob, 1.9);
    leg(g, -3.5, 8 + bob, 7, ph, O, { run, w: 1.9, foot: 5 });
  },
  pig(g, run, ph, bob) {
    const C = P.pink, D = tone(C, -0.35), F = tone(C, -0.6);
    leg(g, -4.5, 4 + bob, 2.6, frac(ph + 0.5), F, { run, stride: 4 }); leg(g, 7, 4 + bob, 2.6, frac(ph + 0.77), F, { run, stride: 4 });
    g.strokeStyle = D; g.lineWidth = 1.5; g.beginPath(); g.arc(X(-13.5), Y(9 + bob), 2, 0.5, 5.2); g.stroke();                       // curly tail
    skin(g, [[-7, 6.4 + bob, 5], [0, 6.4 + bob, 5.6], [7, 7 + bob, 5.2]], C, { belly: tone(C, 0.3), bellyY: 4.5 + bob });
    tri(g, D, 5, 11 + bob, 7.5, 16 + bob, 9.5, 11 + bob);
    g.fillStyle = tone(C, 0.35); g.beginPath(); g.ellipse(X(12.6), Y(6.6 + bob), 2.7, 2.5, 0, 0, 7); g.fill();
    g.fillStyle = D; g.fillRect(X(12.2), Y(7.3 + bob), 1, 1.4); g.fillRect(X(13.8), Y(7.3 + bob), 1, 1.4);
    eye(g, 9, 9.4 + bob, 1.7);
    leg(g, -7, 4 + bob, 2.6, ph, D, { run, stride: 4 }); leg(g, 4.5, 4 + bob, 2.6, frac(ph + 0.27), D, { run, stride: 4 });
  },
  llama(g, run, ph, bob) {
    const C = '#f3dfb8', D = tone(C, -0.35), F = tone(C, -0.58), nod = run ? Math.sin(ph * 2 * Math.PI) * 0.9 : 0;
    leg(g, -4, 13 + bob, 11.5, frac(ph + 0.5), F, { run }); leg(g, 6.5, 13 + bob, 11.5, frac(ph + 0.77), F, { run });
    g.fillStyle = C; g.beginPath(); g.arc(X(-12.5), Y(20 + bob), 2.6, 0, 7); g.fill();
    skin(g, [[-7, 17 + bob, 5.5], [0, 17 + bob, 6], [6, 18 + bob, 5.5]], C, { spots: tone(C, -0.14) });
    skin(g, [[7, 20 + bob, 4], [9, 26 + bob, 3.4], [10 + nod, 31 + bob, 3.2], [11 + nod, 36 + bob, 3.9], [14.5 + nod, 35 + bob, 2.5]], C);
    tri(g, D, 8.5 + nod, 39 + bob, 9.5 + nod, 44 + bob, 11 + nod, 39.5 + bob); tri(g, C, 11 + nod, 39.5 + bob, 12.5 + nod, 44.5 + bob, 13.5 + nod, 39 + bob);
    eye(g, 12 + nod, 37 + bob, 1.8);
    g.strokeStyle = P.ink; g.lineWidth = 1; g.beginPath(); g.moveTo(X(13.5 + nod), Y(33.4 + bob)); g.lineTo(X(16.3 + nod), Y(34 + bob)); g.stroke();   // very smug
    g.fillStyle = D; g.fillRect(X(16 + nod), Y(36 + bob), 1, 1);
    leg(g, -7, 13 + bob, 11.5, ph, D, { run }); leg(g, 4, 13 + bob, 11.5, frac(ph + 0.27), D, { run });
  },
  snail(g, run, ph) {
    const C = '#f4cf8e', S = P.coral, w = (i) => (run ? Math.sin(ph * 2 * Math.PI - i * 1.3) * 0.7 : 0), sw = run ? Math.sin(ph * 2 * Math.PI) : 0.3;
    skin(g, [[-15, 2.4 + w(0), 2.3], [-7, 3.2 + w(1), 3.4], [2, 3.6 + w(2), 3.7], [7.5, 5.6 + w(3), 3.3], [9.5, 10.5, 3.3]], C, { belly: tone(C, -0.2), bellyY: 2.2 });
    g.fillStyle = S; g.beginPath(); g.arc(X(-6.5), Y(11.5), 8.6, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,244,200,0.35)'; g.beginPath(); g.arc(X(-8), Y(14), 5, 0, 7); g.fill();
    g.strokeStyle = tone(S, -0.45); g.lineWidth = 1.5; g.beginPath(); for (let a = 0; a < 9.5; a += 0.3) { const r = 0.8 + a * 0.72, x = X(-6.5) + Math.cos(a) * r, y = Y(11.5) + Math.sin(a) * r; if (a === 0) g.moveTo(x, y); else g.lineTo(x, y); } g.stroke();
    for (const [dx, hgt, r] of [[-1.2, 7, 1.7], [2.6, 6.4, 2]]) {
      const tx = 9.5 + dx + sw * 0.9, ty = 13 + hgt; g.strokeStyle = tone(C, -0.3); g.lineWidth = 1.4; g.beginPath(); g.moveTo(X(9.5 + dx * 0.5), Y(13)); g.lineTo(X(tx), Y(ty)); g.stroke(); eye(g, tx, ty, r);
    }
    g.strokeStyle = P.ink; g.lineWidth = 1; g.beginPath(); g.arc(X(11), Y(10.6), 1.6, 0.3, 2.2); g.stroke();
  },
  frog(g, run, ph, bob) {
    const C = P.green, D = tone(C, -0.35), F = tone(C, -0.58), kick = run ? Math.sin(ph * 2 * Math.PI) : -0.6;
    const hind = (col, off) => { const fx = -5 - kick * 5 + off, fy = Math.max(0, kick * 2.5); g.strokeStyle = col; g.lineWidth = 3.4; g.beginPath(); g.moveTo(X(-4 + off), Y(7 + bob)); g.lineTo(X(-9 - kick * 2 + off), Y(3.5 + bob * 0.5)); g.lineTo(X(fx), Y(fy)); g.stroke(); g.fillStyle = col; g.fillRect(X(fx) - 1, Y(fy) - 2, 6.5, 2.4); };
    hind(F, 2.5);
    leg(g, 7.5, 6 + bob, 4.5, frac(ph + 0.5), F, { run, stride: 4, w: 2 });
    skin(g, [[-5, 7 + bob, 6], [2, 8.5 + bob, 6.5], [7.5, 10 + bob, 5.2]], C, { belly: P.lime, bellyY: 6 + bob });
    g.fillStyle = D; g.beginPath(); g.arc(X(8.6), Y(15.6 + bob), 2.5, 0, 7); g.fill();
    g.fillStyle = C; g.beginPath(); g.arc(X(5.6), Y(15.2 + bob), 2.9, 0, 7); g.fill();
    eye(g, 9, 15.8 + bob, 1.7); eye(g, 6, 15.4 + bob, 2.2);
    g.strokeStyle = P.ink; g.lineWidth = 1.1; g.beginPath(); g.moveTo(X(4.5), Y(9.6 + bob)); g.quadraticCurveTo(X(9), Y(8 + bob), X(12.4), Y(10.4 + bob)); g.stroke();
    hind(D, 0);
    leg(g, 5.5, 6 + bob, 4.5, ph, D, { run, stride: 4, w: 2 });
  },
};
/** How much the saddle bobs with the mount in a frame, in art pixels (up is positive). */
export const mountBob = (kind, frame) => (kind === 'snail' || frame === 0 ? 0 : Math.abs(Math.sin(((frame - 1) / 4) * 2 * Math.PI)) * (kind === 'frog' ? 0 : 1.1));

function sheet(scene, key, w, h, n, paint) {
  if (scene.textures.exists(key)) return key;
  const c = document.createElement('canvas'); c.width = w * n; c.height = h; const out = c.getContext('2d');
  for (let i = 0; i < n; i++) { const g = layer(w, h); paint(g, i); out.drawImage(snap(g), i * w, 0); }
  const tex = scene.textures.addCanvas(key, c); for (let i = 0; i < n; i++) tex.add(i, 0, i * w, 0, w, h);
  return key;
}
export function mountTexture(scene, kind) {
  return sheet(scene, 'jm2_' + kind, MW, MH, MOUNT_FRAMES, (g, f) => PAINT[kind](g, f > 0, f > 0 ? (f - 1) / 4 : 0, mountBob(kind, f)));
}

// ---------------------------------------------------------------- the knight
export const RW = 26, RH = 28, RCX = 13, RCY = 16;         // rider canvas; (RCX, RCY) is the middle of the body
export const RIDER_STANCES = ['lean', 'up', 'duck'], RIDER_MOODS = ['normal', 'shock', 'dead'];
export const riderFrame = (stance, mood) => RIDER_STANCES.indexOf(stance) * 3 + RIDER_MOODS.indexOf(mood);
/** A round knight in the player's colour: steel helmet with a visor and a plume, a shield with their second colour, one boot. */
export function riderTexture(scene, color, accent) {
  return sheet(scene, `jr_${color}${accent}`, RW, RH, 9, (g, i) => {
    const stance = RIDER_STANCES[Math.floor(i / 3)], mood = RIDER_MOODS[i % 3];
    g.translate(RCX, RCY + 4); if (stance === 'lean') g.rotate(0.42); if (stance === 'duck') { g.translate(0, 1.5); g.scale(1.12, 0.74); } g.translate(-RCX, -RCY - 4);
    g.strokeStyle = tone(color, -0.5); g.lineWidth = 2.6; g.beginPath(); g.moveTo(12, 19); g.lineTo(13.5, 24); g.stroke(); g.fillStyle = P.plum; g.fillRect(12, 23.4, 4.6, 2.4);   // leg and boot
    g.fillStyle = color; g.beginPath(); g.ellipse(RCX - 0.5, RCY + 1, 5.6, 5.2, 0, 0, 7); g.fill();
    g.fillStyle = 'rgba(80,30,120,0.22)'; g.beginPath(); g.ellipse(RCX - 0.5, RCY + 3.2, 5.2, 3, 0, 0, Math.PI); g.fill();
    g.strokeStyle = accent; g.lineWidth = 2.2; g.beginPath(); g.moveTo(10, 4.5); g.quadraticCurveTo(6, 0.5, 2.5, 3.5); g.stroke();                               // plume
    g.fillStyle = STEEL; g.beginPath(); g.arc(RCX, 9, 5.2, 0, 7); g.fill(); g.fillRect(RCX - 5.2, 9, 10.4, 3);
    g.fillStyle = 'rgba(255,255,255,0.45)'; g.fillRect(RCX - 3, 4.6, 3, 1.4);
    g.fillStyle = P.ink; g.fillRect(RCX - 1.5, 7.6, 6.8, mood === 'shock' ? 3.4 : 2.6);                                                                         // visor slit
    if (mood === 'dead') { g.strokeStyle = '#ffffff'; g.lineWidth = 0.9; for (const x of [RCX + 0.4, RCX + 3.4]) { g.beginPath(); g.moveTo(x - 0.9, 8); g.lineTo(x + 0.9, 9.8); g.moveTo(x + 0.9, 8); g.lineTo(x - 0.9, 9.8); g.stroke(); } }
    else { g.fillStyle = '#ffffff'; const r = mood === 'shock' ? 1.5 : 1; for (const x of [RCX + 0.6, RCX + 3.6]) { g.beginPath(); g.arc(x, 8.9 + (mood === 'shock' ? 0.4 : 0), r, 0, 7); g.fill(); } }
    g.fillStyle = accent; g.beginPath(); g.arc(RCX + 5, RCY + 1.5, 4.2, 0, 7); g.fill();                                                                         // shield
    g.fillStyle = P.cream; g.fillRect(RCX + 4.3, RCY - 1.6, 1.4, 6.2); g.fillRect(RCX + 2, RCY + 0.8, 6, 1.4);
  });
}

// ---------------------------------------------------------------- props
export const SDW = 22, SDH = 16, SD_OX = 11, SD_OY = 4;    // saddle canvas; (SD_OX, SD_OY) is where it rests on the mount's back
/** Saddle: a blanket in the player's colour with a cream hem and tassels, a leather seat with pommel and cantle, a stirrup. */
export function saddleTexture(scene, color, accent) {
  return sheet(scene, `js_${color}${accent}`, SDW, SDH, 1, (g) => {
    g.fillStyle = color; g.beginPath(); g.roundRect(3, 3.5, 16, 8.5, 2.5); g.fill();
    g.fillStyle = P.cream; g.fillRect(3, 9.6, 16, 1.6);
    g.fillStyle = accent; for (let x = 4.5; x < 18; x += 3.4) { g.beginPath(); g.moveTo(x, 12); g.lineTo(x + 2.2, 12); g.lineTo(x + 1.1, 14.4); g.fill(); }
    g.fillStyle = WOOD; g.beginPath(); g.ellipse(11, 3.6, 6.4, 2.3, 0, 0, 7); g.fill(); g.beginPath(); g.arc(16.4, 2.6, 1.9, 0, 7); g.fill(); g.beginPath(); g.arc(5.4, 2.4, 2.1, 0, 7); g.fill();
    g.fillStyle = tone(WOOD, 0.3); g.fillRect(8, 2.4, 5, 1);
    g.strokeStyle = P.plum; g.lineWidth = 1; g.beginPath(); g.moveTo(12.5, 5.5); g.lineTo(12.5, 11); g.stroke(); g.fillStyle = STEEL; g.fillRect(11, 10.6, 3.4, 2);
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
