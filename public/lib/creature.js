// Creatures: the one character everything in PartyTable is made of. A lumpy body built from circles along a spine, two-tone with a
// pattern, googly eyes, a mouth with moods, two-bone legs that walk, and optional bits (tail, arms, horns, spikes, antenna). Drawn soft
// with ordinary canvas calls at one canvas pixel per art pixel, then snapped to hard pixels with a 1px ink outline.
// The technique and the look follow the creature drawer of Darwin Was Wrong (client/src/creature/sim.ts); the design here is seeded
// from a name, so every player gets their own creature without anything being sent.
import { snapOutline } from './pixelart.js';
import { ACCENTS, P } from '../shared/palette.js';

export const CW = 44, CH = 42, GROUND = 38;                  // art pixels; the body is centred on CW / 2
export const MOODS = ['normal', 'blink', 'happy', 'strain', 'shock', 'dead'];
export const FRAMES = 6;                                     // 0-1 idle (breathing), 2-5 one walk cycle
export { ACCENTS };
const BONE = P.cream, MOUTH = '#8a2440', DARK = P.ink;

const SHAPES = {
  bean: [[-6, 0, 6.5], [0, -1, 8], [6, -2.5, 7]],
  ball: [[-2, 0, 8.5], [2, -1, 9]],
  egg: [[-0.5, 1, 7.5], [0, -4, 8], [0.8, -8.5, 6.3]],
  long: [[-9, 0, 5], [-3, -0.5, 6.5], [3, -1, 6.5], [8.5, -3.5, 6]],
  pear: [[-3, 1, 9], [3, -5, 6.5]],
  loaf: [[-7, 0, 6], [0, -0.5, 6.8], [7, -1, 6]],
};
export const SHAPE_KEYS = Object.keys(SHAPES);

function mulberry(seed) { let a = seed | 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const hashStr = (str) => { let h = 2166136261; for (const c of String(str)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
/** Mix a colour towards the shadow tone (f < 0) or the light tone (f > 0). */
export function tone(hex, f) {
  const n = parseInt(hex.slice(1, 7), 16), to = f < 0 ? [70, 30, 95] : [255, 246, 214], a = Math.abs(f), ch = (v, i) => Math.round(v + (to[i] - v) * a);   // shadows lean plum, lights lean cream
  return `rgb(${ch(n >> 16, 0)},${ch((n >> 8) & 255, 1)},${ch(n & 255, 2)})`;
}
const frac = (v) => v - Math.floor(v);

/**
 * A creature for a name and a colour. Same input, same creature, on every phone. opts.shape forces a body ('bean', 'ball', 'egg',
 * 'long', 'pear', 'loaf'); opts.plain leaves the extras off (for crowds of small units).
 */
export function design(look, color, opts = {}) {
  const seed = hashStr(look) % 97, R = mulberry(seed * 7919 + 13), pick = (list) => list[Math.floor(R() * list.length)];
  const shape = opts.shape || pick(['bean', 'bean', 'ball', 'ball', 'egg', 'long', 'pear', 'loaf']);
  const leg = shape === 'egg' || shape === 'pear' ? 4 + Math.floor(R() * 3) : 5 + Math.floor(R() * 5);
  let c2 = pick(ACCENTS); if (c2.toLowerCase() === String(color).toLowerCase()) c2 = P.cream;
  const d = {
    key: `${seed}|${color}|${shape}|${opts.plain ? 1 : 0}`, shape, color, c2, leg,
    pattern: Math.floor(R() * 4), pairs: shape === 'long' || shape === 'loaf' || R() < 0.25 ? 2 : 1,
    eyes: R() < 0.72 ? 2 : R() < 0.75 ? 1 : 3, eyeR: 2.3 + R() * 1.1, smile: R() < 0.5, tooth: R() < 0.5,
    tail: opts.plain ? 0 : pick([0, 0, 1, 1, 2]), arms: !opts.plain && R() < 0.35, horns: opts.plain ? 0 : pick([0, 0, 0, 1, 2]),
    spikes: !opts.plain && R() < 0.22, antenna: !opts.plain && R() < 0.2,
  };
  if (d.horns) d.antenna = false;
  // absolute node positions: the lowest belly sits a leg length above the ground
  const raw = SHAPES[shape], low = Math.max(...raw.map(([, y, r]) => y + r)), by = GROUND - leg - low + 0.5;
  d.nodes = raw.map(([x, y, r]) => ({ x: CW / 2 + x, y: by + y, r }));
  d.cx = CW / 2; d.cy = d.nodes.reduce((a, n) => a + n.y, 0) / d.nodes.length;
  d.top = Math.min(...d.nodes.map((n) => n.y - n.r));
  d.head = d.nodes[d.nodes.length - 1];
  return d;
}

function spineAt(nodes, t) {
  const max = nodes.length - 1, tt = Math.min(max, Math.max(0, t)), i = Math.min(max - 1, Math.floor(tt)), u = tt - i, a = nodes[i], b = nodes[i + 1];
  return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, r: a.r + (b.r - a.r) * u };
}

let buf = null, body = null;
function scratch() {
  if (buf) return;
  const mk = () => { const c = document.createElement('canvas'); c.width = CW; c.height = CH; return c; };
  buf = mk().getContext('2d', { willReadFrequently: true }); body = mk().getContext('2d');
}

/** Draw one frame of a creature into ctx at (0, 0): CW x CH art pixels, hard edged, outlined. */
export function drawCreature(ctx, d, mood = 'normal', frame = 0) {
  scratch();
  const g = buf, C1 = d.color, C2 = d.c2, LIMB = tone(C1, -0.32), FAR = tone(C1, -0.58);
  g.clearRect(0, 0, CW, CH); g.lineCap = 'round'; g.lineJoin = 'round';
  const walking = frame >= 2, phase = walking ? (frame - 2) / 4 : 0;
  const bob = mood === 'dead' ? 1.5 : walking ? Math.abs(Math.sin(phase * 2 * Math.PI)) * 1.1 : frame === 1 ? -0.9 : 0;   // up is positive
  const squat = !walking && frame === 1 ? 0.5 : 0;
  const N = d.nodes.map((n) => ({ x: n.x, y: n.y - bob + (mood === 'strain' ? 0.6 : 0), r: n.r + squat * 0.35 })), H = N[N.length - 1];
  const sway = walking ? Math.sin(phase * 2 * Math.PI) : frame === 1 ? 0.4 : 0;

  // legs: hips spread under the body, far side first and darker
  const hips = d.pairs === 2 ? [N[0].x + 1, H.x - 2] : [(N[0].x + H.x) / 2 - 1];
  const leg = (hx, i, far, colour) => {
    const L = d.leg + 3, x0 = hx + far * 2.6, s0 = spineAt(N, ((x0 - N[0].x) / Math.max(1, H.x - N[0].x)) * (N.length - 1)), hy = s0.y + s0.r * 0.55;
    let fx = x0 + 0.5, fy = GROUND;
    if (mood === 'dead') { fx = x0 + (far ? 3 : -3); fy = hy + L * 0.75; }
    else if (walking) {
      const u = frac(phase + far * 0.5 + i * 0.27), stride = 0.9 * d.leg + 2;
      if (u < 0.62) fx = x0 + stride * (0.5 - u / 0.62);
      else { const s = (u - 0.62) / 0.38; fx = x0 + stride * (-0.5 + s); fy = GROUND - Math.sin(Math.PI * s) * L * 0.4; }
    }
    let dx = fx - x0, dy = fy - hy, dist = Math.hypot(dx, dy) || 0.01;
    if (dist > L) { fx = x0 + (dx / dist) * L; fy = hy + (dy / dist) * L; dx = fx - x0; dy = fy - hy; dist = L; }
    const bend = Math.sqrt(Math.max(0, (L / 2) ** 2 - (dist / 2) ** 2)), kx = x0 + dx / 2 + (dy / dist) * bend, ky = hy + dy / 2 - (dx / dist) * bend;
    g.strokeStyle = colour; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x0, hy); g.lineTo(kx, ky); g.lineTo(fx, fy); g.stroke();
    g.fillStyle = colour; g.fillRect(fx - 1.4, fy - 2, 4.6, 2.6);
  };
  hips.forEach((hx, i) => leg(hx, i, 1, FAR));

  // tail
  if (d.tail) {
    const a = N[0], n = 5, len = d.tail === 2 ? 9 : 6;
    let x = a.x - a.r * 0.7, y = a.y - a.r * 0.2;
    for (let i = 1; i <= n; i++) {
      const k = i / n, nx = a.x - a.r * 0.7 - len * k, ny = a.y - a.r * 0.2 - Math.sin(k * 1.9) * len * 0.55 + sway * k * 1.6;
      g.strokeStyle = LIMB; g.lineWidth = Math.max(1.3, 3 * (1 - k * 0.7)); g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke(); x = nx; y = ny;
    }
    if (d.tail === 2) { g.fillStyle = C2; g.beginPath(); g.arc(x, y, 2, 0, 7); g.fill(); }
  }

  // body on its own layer, so the pattern and the shading stay inside it
  const b = body; b.globalCompositeOperation = 'source-over'; b.clearRect(0, 0, CW, CH); b.fillStyle = C1;
  for (let t = 0; t <= N.length - 1 + 1e-6; t += 0.08) { const s = spineAt(N, t); b.beginPath(); b.arc(s.x, s.y + Math.sin(phase * 2 * Math.PI - t * 1.4) * (walking ? 0.35 : 0), s.r, 0, 7); b.fill(); }
  b.globalCompositeOperation = 'source-atop'; b.fillStyle = C2;
  if (d.pattern === 1) for (let x = -10; x < CW + 10; x += 7) { b.beginPath(); b.moveTo(x, 0); b.lineTo(x + 3, 0); b.lineTo(x - 5, CH); b.lineTo(x - 8, CH); b.fill(); }
  else if (d.pattern === 2) for (let x = 2; x < CW; x += 7) for (let y = 2; y < CH; y += 6) { b.beginPath(); b.arc(x + ((y / 6) % 2 ? 3 : 0), y, 1.7, 0, 7); b.fill(); }
  else if (d.pattern === 3) b.fillRect(0, d.cy + 1.5 - bob, CW, CH);
  b.fillStyle = 'rgba(255,244,200,0.3)'; b.fillRect(0, 0, CW, d.cy - 3 - bob);
  b.fillStyle = 'rgba(80,30,120,0.2)'; b.fillRect(0, d.cy + 4.5 - bob, CW, CH);
  g.drawImage(body.canvas, 0, 0);

  // things on the skin
  const thorn = (x, y, ang, length, half, lean, colour) => {
    const nx = Math.cos(ang), ny = Math.sin(ang);
    g.fillStyle = colour; g.beginPath(); g.moveTo(x - ny * half - nx, y + nx * half - ny); g.lineTo(x + ny * half - nx, y - nx * half - ny); g.lineTo(x + nx * length + lean, y + ny * length); g.fill();
  };
  if (d.spikes) for (let i = 0; i < 3; i++) { const s = spineAt(N, (i + 0.4) * ((N.length - 1) / 3)); thorn(s.x, s.y - s.r + 0.8, -Math.PI / 2 - 0.25, 4.2, 1.7, 0, BONE); }
  if (d.horns) { thorn(H.x + 1, H.y - H.r + 1, -Math.PI / 2 + 0.25, 6.5, 2, 2, BONE); if (d.horns === 2) thorn(H.x - 3.5, H.y - H.r + 1.6, -Math.PI / 2 - 0.2, 5, 1.8, -1, BONE); }
  if (d.antenna) { const ax = H.x - 1, ay = H.y - H.r + 1, tx = ax - 2 + sway * 1.2, ty = ay - 7; g.strokeStyle = LIMB; g.lineWidth = 1.4; g.beginPath(); g.moveTo(ax, ay); g.quadraticCurveTo(ax - 2, ay - 4, tx, ty); g.stroke(); g.fillStyle = C2; g.beginPath(); g.arc(tx, ty, 1.9, 0, 7); g.fill(); }

  // face: on the head end, looking right
  const er = d.eyeR + (mood === 'shock' ? 0.8 : 0), ey = H.y - H.r * 0.25, ex = H.x + H.r * 0.28;
  const spots = d.eyes === 1 ? [[ex - 0.5, ey, er + 0.9]] : d.eyes === 3 ? [[ex - er * 1.9, ey + 0.6, er * 0.8], [ex, ey - 0.4, er], [ex + er * 1.5, ey + 0.8, er * 0.7]] : [[ex - er * 1.05, ey + 0.3, er * 0.86], [ex + er * 0.95, ey - 0.2, er]];
  for (const [x, y, r] of spots) {
    if (mood === 'blink') { g.fillStyle = LIMB; g.fillRect(x - r, y - 0.2, r * 2, 1.6); continue; }
    if (mood === 'happy') { g.strokeStyle = DARK; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y + r * 0.5, r * 0.95, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); continue; }
    if (mood === 'dead') { g.strokeStyle = DARK; g.lineWidth = 1.4; g.beginPath(); g.moveTo(x - r * 0.75, y - r * 0.75); g.lineTo(x + r * 0.75, y + r * 0.75); g.moveTo(x + r * 0.75, y - r * 0.75); g.lineTo(x - r * 0.75, y + r * 0.75); g.stroke(); continue; }
    if (mood === 'strain') { g.fillStyle = '#ffffff'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.fillStyle = LIMB; g.fillRect(x - r - 0.5, y - r - 0.6, r * 2 + 1, r * 0.95); g.fillStyle = DARK; g.beginPath(); g.arc(x + r * 0.2, y + r * 0.3, Math.max(0.9, r * 0.42), 0, 7); g.fill(); continue; }
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    g.fillStyle = DARK; g.beginPath(); g.arc(x + r * (mood === 'shock' ? 0.1 : 0.35), y + r * 0.1, mood === 'shock' ? Math.max(0.8, r * 0.28) : Math.max(0.9, r * 0.47), 0, 7); g.fill();
  }
  const mx = H.x + H.r * 0.35, my = H.y + H.r * 0.5;
  if (mood === 'happy') { g.fillStyle = MOUTH; g.beginPath(); g.arc(mx, my - 1, 3.3, 0, Math.PI); g.fill(); g.fillStyle = '#ff8fb1'; g.fillRect(mx - 1.4, my + 0.4, 2.8, 1.4); }
  else if (mood === 'shock') { g.fillStyle = MOUTH; g.beginPath(); g.ellipse(mx, my, 1.8, 2.4, 0, 0, 7); g.fill(); }
  else if (mood === 'strain') { g.fillStyle = MOUTH; g.fillRect(mx - 3.4, my - 1.4, 6.8, 3); g.fillStyle = '#ffffff'; g.fillRect(mx - 2.9, my - 0.9, 5.8, 1.9); g.fillStyle = MOUTH; for (let i = 1; i < 3; i++) g.fillRect(mx - 2.9 + i * 1.95, my - 0.9, 0.5, 1.9); }
  else if (mood === 'dead') { g.strokeStyle = DARK; g.lineWidth = 1.2; g.beginPath(); g.moveTo(mx - 3, my); g.lineTo(mx - 1, my - 1); g.lineTo(mx + 1, my); g.lineTo(mx + 3, my - 1); g.stroke(); g.fillStyle = '#ff8fb1'; g.fillRect(mx + 0.5, my, 2, 2.4); }
  else if (d.smile) { g.strokeStyle = DARK; g.lineWidth = 1.3; g.beginPath(); g.arc(mx, my - 2, 3, Math.PI * 0.2, Math.PI * 0.8); g.stroke(); }
  else { g.fillStyle = MOUTH; g.beginPath(); g.ellipse(mx, my, 2.6, 1.5, 0, 0, 7); g.fill(); if (d.tooth) { g.fillStyle = '#ffffff'; g.fillRect(mx - 0.2, my - 1.4, 1.5, 1.4); } }

  // near legs and arms on top
  hips.forEach((hx, i) => leg(hx, i, 0, LIMB));
  if (d.arms) {
    const s = spineAt(N, (N.length - 1) * 0.55), x0 = s.x + 1, y0 = s.y + s.r * 0.2, sw = walking ? Math.sin(phase * 2 * Math.PI + Math.PI) * 0.6 : mood === 'happy' ? -2.2 : 0.15 + sway * 0.2;
    const a1 = Math.PI / 2 - 0.5 + sw, e1x = x0 + Math.cos(a1) * 3.4, e1y = y0 + Math.sin(a1) * 3.4, a2 = a1 * 0.5 + Math.PI / 4, hx = e1x + Math.cos(a2) * 3, hy = e1y + Math.sin(a2) * 3;
    g.strokeStyle = LIMB; g.lineWidth = 2; g.beginPath(); g.moveTo(x0, y0); g.lineTo(e1x, e1y); g.lineTo(hx, hy); g.stroke();
    g.strokeStyle = BONE; g.lineWidth = 1.1; for (const off of [-0.6, 0, 0.6]) { g.beginPath(); g.moveTo(hx, hy); g.lineTo(hx + Math.cos(a2 + off) * 2.2, hy + Math.sin(a2 + off) * 2.2); g.stroke(); }
  }

  const img = g.getImageData(0, 0, CW, CH); snapOutline(img.data, CW, CH); g.putImageData(img, 0, 0);
  ctx.drawImage(buf.canvas, 0, 0);
}

/** Every mood and frame of one creature on one canvas: rows are MOODS, columns are FRAMES. */
export function creatureSheet(d) {
  const c = document.createElement('canvas'); c.width = CW * FRAMES; c.height = CH * MOODS.length;
  const g = c.getContext('2d');
  MOODS.forEach((m, r) => { for (let f = 0; f < FRAMES; f++) { g.save(); g.translate(f * CW, r * CH); drawCreature(g, d, m, f); g.restore(); } });
  return c;
}
/** The sheet as a Phaser texture with frames named mood + frame number ('normal0', 'happy3'); returns its key. Built once per design. */
export function creatureTexture(scene, d) {
  const key = 'cr|' + d.key;
  if (scene.textures.exists(key)) return key;
  const tex = scene.textures.addCanvas(key, creatureSheet(d));
  MOODS.forEach((m, r) => { for (let f = 0; f < FRAMES; f++) tex.add(m + f, 0, f * CW, r * CH, CW, CH); });
  return key;
}
/** A soft-looking but hard-pixel ground shadow. */
export function shadowTexture(scene) {
  if (scene.textures.exists('cr_shadow')) return 'cr_shadow';
  const c = document.createElement('canvas'); c.width = 26; c.height = 8;
  const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#2e1f3e'; g.beginPath(); g.ellipse(13, 4, 12, 3.2, 0, 0, 7); g.fill();
  const img = g.getImageData(0, 0, 26, 8); snapOutline(img.data, 26, 8, { outline: false }); g.putImageData(img, 0, 0);
  scene.textures.addCanvas('cr_shadow', c); return 'cr_shadow';
}
