// Tiny Joust art: the mount (drawn from its genome, so every child of every pairing has a picture), the knight who rides it, the saddle, the lance and the tilt fence. Everything is drawn with soft
// canvas calls at one canvas pixel per art pixel and snapped to hard pixels with an ink outline (the creature technique, see
// lib/creature.js). One art pixel is 1 / PX of a track unit, so sprites agree with the duel model: a saddle sits at MOUNTS[k].h.
import { snapOutline } from '../lib/pixelart.js';
import { tone } from '../lib/creature.js';
import { P } from '../shared/palette.js';
import { PX, geom, hashStr, GENES, PARTS } from '../shared/joust-model.js';

export { PX };
export const MW = 88, MH = 74, MG = 67;                   // mount canvas and its ground line
export const MOUNT_FRAMES = 5;                            // 0 standing, 1-4 one run cycle
/** How far one run cycle carries a mount, in track units. */
export const stride = (G) => (G.legs < 0.06 ? 2.5 : 4 + G.legs * 8);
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
function skin(g, chains, c1, opts = {}) {
  if (typeof chains[0][0] === 'number') chains = [chains];
  const b = layer(MW, MH), pts = chains[0]; for (const ch of chains) sweep(b, ch, c1);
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

const BONE = '#f6e3c0';
/** One mount from its genome. Body, neck and head come from geom(); legs, tail, shell, wing, ears and horns scale with their genes. */
function paintMount(g, G, run, ph, bob) {
  const m = geom(G), C = G.c1, D = tone(C, -0.35), F = tone(C, -0.58), cy = m.cy + bob, TAU = 2 * Math.PI;
  const nod = run ? Math.sin(ph * TAU) * (0.4 + G.neck) : 0, hx = m.hx + nod, hy = m.hy + bob, hr = m.hr;
  const legC = G.feet === 'web' ? P.orange : D, legF = G.feet === 'web' ? tone(P.orange, -0.35) : F, hipY = cy - m.rb * 0.45;
  const lo = { run, w: 1.8 + G.bulk * 1.3, foot: { web: 5, hoof: 3.4, pad: 4.4 }[G.feet], stride: Math.max(3.5, hipY * 0.9) };
  const hopper = G.hop > 0.45 && !m.slug, kick = run ? Math.sin(ph * TAU) : -0.6, hipX = G.quad || hopper ? -m.hl * 0.55 : -1;
  const hind = (col, off) => {                                           // the folded jumping leg
    const k = 0.7 + G.hop * 0.5, fx = hipX - 1 - kick * 5 * k + off, fy = Math.max(0, kick * 2.5);
    g.strokeStyle = col; g.lineWidth = 2.4 + G.hop * 1.2; g.beginPath(); g.moveTo(X(hipX + off), Y(hipY + 1)); g.lineTo(X(hipX - 5 * k - kick * 2 + off), Y(hipY * 0.5)); g.lineTo(X(fx), Y(fy)); g.stroke();
    g.fillStyle = col; g.fillRect(X(fx) - 1, Y(fy) - 2, 6.5, 2.4);
  };
  const legs = (far) => {
    if (m.slug) return;
    const col = far ? legF : legC, sh = far ? 0.5 : 0, off = far ? 2.5 : 0;
    if (hopper) hind(col, off); else leg(g, hipX + off, hipY, hipY, frac(ph + sh), col, lo);
    if (G.quad || hopper) leg(g, m.hl * 0.55 + off * 0.8, hipY, hipY, frac(ph + sh + 0.27), col, G.quad ? lo : { ...lo, w: 1.6, foot: 3 });
  };
  legs(true);
  const tx = -m.hl - m.rb * 0.75, ty = cy + m.rb * 0.25;                  // tail
  if (m.slug) { /* the slug's tail is its body */ }
  else if (G.tail === 'feather') tri(g, tone(C, -0.18), tx + 2, ty - 1, tx - 4.5, ty + 5, tx + 3.5, ty + 3);
  else if (G.tail === 'curl') { g.strokeStyle = D; g.lineWidth = 1.5; g.beginPath(); g.arc(X(tx - 0.5), Y(ty + 1), 2, 0.5, 5.2); g.stroke(); }
  else if (G.tail === 'puff') { g.fillStyle = C; g.beginPath(); g.arc(X(tx), Y(ty + 2), 2.6, 0, 7); g.fill(); }
  else if (G.tail === 'stub') tri(g, D, tx + 2.5, ty, tx - 1.5, ty + 3.5, tx + 3, ty + 2.5);
  const w = (i) => (run && m.slug ? Math.sin(ph * TAU - i * 1.3) * 0.7 : 0), belly = G.head === 'wide' || G.head === 'snout' ? { belly: G.head === 'wide' ? G.c2 : tone(C, 0.3), bellyY: cy - m.rb * 0.3 } : {};
  const body = m.slug ? [[-m.hl - 7, 2.3 + w(0), 2.2], [-m.hl * 0.4, cy * 0.9 + w(1), m.rb * 0.75], [m.hl * 0.5, cy + w(2), m.rb * 0.8], [m.nx - 1, cy + 1 + w(3), m.rb * 0.7]]
    : [[-m.hl, cy - m.sit * 0.15, m.rb * 0.88], [0, cy + m.sit * 0.25, m.rb], [m.hl * 0.8, cy + 0.6 + m.sit * 0.7, m.rb * 0.9]];
  const mx = (m.nx + hx) / 2 - G.neck * 2.2 + nod * 0.4, my = (m.ny + bob + hy) / 2 + G.neck * 1.5;                 // long necks rise first, then reach forward
  const neck = [[m.nx - 1.5, m.ny + bob - 1, Math.max(3.9, hr * 0.85)], [mx, my, Math.max(3, hr * 0.8 - G.neck * 2)], [hx - 0.5, hy - 1.5, Math.max(2.9, hr * 0.85)], [hx, hy, hr]];
  skin(g, [body, neck], C, { ...belly, spots: G.spots ? tone(C, -0.14) : null });
  if (G.wing > 0.25) { g.fillStyle = tone(C, -0.2); g.beginPath(); g.ellipse(X(-1.5), Y(cy + 0.8), Math.min(m.hl + 1, 3 + G.wing * 4.5), 1.8 + G.wing * 2.2, 0.15, 0, 7); g.fill(); }
  if (G.shell > 0.12) {
    const r = 2.5 + G.shell * 6.3, sx = X(-m.hl * 0.35 - 2.5), sy = Y(cy + m.rb * 0.4 + r * 0.55), S = G.c2 === BONE || G.c2 === '#fff3dc' ? P.coral : G.c2;
    g.fillStyle = S; g.beginPath(); g.arc(sx, sy, r, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,244,200,0.35)'; g.beginPath(); g.arc(sx - r * 0.2, sy - r * 0.3, r * 0.55, 0, 7); g.fill();
    g.strokeStyle = tone(S, -0.45); g.lineWidth = 1.4; g.beginPath(); for (let a = 0; a < 9.5; a += 0.3) { const q = 0.6 + (a / 9.5) * (r - 2); if (a === 0) g.moveTo(sx + q, sy); else g.lineTo(sx + Math.cos(a) * q, sy + Math.sin(a) * q); } g.stroke();
  }
  // ears and horns sit on top of the head, whatever head it is
  if (G.ears > 0.15) { const e = 2 + G.ears * 4.5; tri(g, D, hx - 3.4, hy + hr - 1.2, hx - 3, hy + hr + e, hx - 0.8, hy + hr - 0.4); tri(g, C, hx - 1.4, hy + hr - 0.8, hx - 0.4, hy + hr + e + 0.5, hx + 1, hy + hr - 0.6); }
  if (G.horns > 0.1) {
    const L = 3 + G.horns * 7;
    for (const [off, col] of [[-1.4, tone(BONE, -0.3)], [0.8, BONE]]) {
      const bx = hx + off + 0.5, by = hy + hr - 0.8; g.strokeStyle = col; g.lineWidth = 1.4 + G.horns * 0.8; g.beginPath(); g.moveTo(X(bx), Y(by)); g.quadraticCurveTo(X(bx + L * 0.1), Y(by + L * 0.95), X(bx - L * 0.6), Y(by + L * 0.8)); g.stroke();
    }
    if (G.head === 'muzzle' && G.horns > 0.45) tri(g, tone(C, -0.2), hx + hr - 2.6, hy - 2.8, hx + hr - 1, hy - 6.5, hx + hr + 0.4, hy - 2.6);
  }
  if (G.head === 'beak') { tri(g, P.orange, hx + hr - 1.4, hy + 1.6, hx + hr + 5.6, hy - 1, hx + hr - 1.4, hy - 2.4); eye(g, hx + 0.8, hy + 1, 1.9); }
  else if (G.head === 'snout') {
    g.fillStyle = tone(C, 0.35); g.beginPath(); g.ellipse(X(hx + hr - 0.2), Y(hy - 0.8), 2.7, 2.5, 0, 0, 7); g.fill();
    g.fillStyle = D; g.fillRect(X(hx + hr - 0.8), Y(hy - 0.1), 1, 1.4); g.fillRect(X(hx + hr + 0.8), Y(hy - 0.1), 1, 1.4); eye(g, hx + 0.2, hy + 1.6, 1.7);
  } else if (G.head === 'muzzle') {
    g.fillStyle = C; g.beginPath(); g.arc(X(hx + hr - 0.4), Y(hy - 1), 2.6, 0, 7); g.fill();
    g.strokeStyle = P.ink; g.lineWidth = 1; g.beginPath(); g.moveTo(X(hx + hr - 1.6), Y(hy - 2.4)); g.lineTo(X(hx + hr + 1.3), Y(hy - 1.9)); g.stroke();
    g.fillStyle = D; g.fillRect(X(hx + hr + 1), Y(hy + 0.3), 1, 1); eye(g, hx + 0.6, hy + 1.2, 1.8);
  } else if (G.head === 'wide') {
    g.fillStyle = D; g.beginPath(); g.arc(X(hx + 2.4), Y(hy + hr - 0.2), 2.4, 0, 7); g.fill(); g.fillStyle = C; g.beginPath(); g.arc(X(hx - 0.6), Y(hy + hr - 0.6), 2.8, 0, 7); g.fill();
    eye(g, hx + 2.8, hy + hr, 1.7); eye(g, hx - 0.2, hy + hr - 0.4, 2.2);
    g.strokeStyle = P.ink; g.lineWidth = 1.1; g.beginPath(); g.moveTo(X(hx - 2), Y(hy - 0.6)); g.quadraticCurveTo(X(hx + 2), Y(hy - 2.4), X(hx + hr + 0.6), Y(hy - 0.2)); g.stroke();
  } else {
    const sw = run ? Math.sin(ph * TAU) : 0.3;
    for (const [dx, hgt, r] of [[-1.2, 6.5, 1.7], [2.4, 6, 2]]) {
      const ex = hx + dx + sw * 0.9, ey = hy + hr - 1 + hgt; g.strokeStyle = tone(C, -0.3); g.lineWidth = 1.4; g.beginPath(); g.moveTo(X(hx + dx * 0.5), Y(hy + hr - 1)); g.lineTo(X(ex), Y(ey)); g.stroke(); eye(g, ex, ey, r);
    }
    g.strokeStyle = P.ink; g.lineWidth = 1; g.beginPath(); g.arc(X(hx + 1.5), Y(hy), 1.6, 0.3, 2.2); g.stroke();
  }
  legs(false);
}
/** How much the saddle bobs with the mount in a frame, in art pixels (up is positive). Slugs glide and hoppers get their bounce from the stage. */
export const mountBob = (G, frame) => (frame === 0 || G.legs < 0.06 || G.hop > 0.45 ? 0 : Math.abs(Math.sin(((frame - 1) / 4) * 2 * Math.PI)) * 1.1);
export const mountKey = (G) => 'jm3_' + hashStr([...GENES, ...Object.keys(PARTS), 'c1', 'c2'].map((k) => G[k]).join('|')).toString(36);

function sheet(scene, key, w, h, n, paint) {
  if (scene.textures.exists(key)) return key;
  const c = document.createElement('canvas'); c.width = w * n; c.height = h; const out = c.getContext('2d');
  for (let i = 0; i < n; i++) { const g = layer(w, h); paint(g, i); out.drawImage(snap(g), i * w, 0); }
  const tex = scene.textures.addCanvas(key, c); for (let i = 0; i < n; i++) tex.add(i, 0, i * w, 0, w, h);
  return key;
}
/** The sprite sheet for one genome (made once, then reused by key). */
export function mountTexture(scene, G) {
  return sheet(scene, mountKey(G), MW, MH, MOUNT_FRAMES, (g, f) => paintMount(g, G, f > 0, f > 0 ? (f - 1) / 4 : 0, mountBob(G, f)));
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
