// Table Defense as a miniature diorama (Three.js): low-poly flat-shaded towers with faces, lumpy enemy blobs, a castle guarded by tentacles.
// Same state, same router, same palette as the Phaser version (td.stage.js); only the renderer differs. See docs/ART.md.
import { ENEMIES } from '../shared/td-model.js';
import { CELL, cellCenter } from '../shared/td-grid.js';
import { tentacleMesh } from '../lib/tentacle-3d.js';
import { newEvents } from '../lib/juice.js';
import { syncTd, getRouter, hud } from './td.js';

const COL = { grass: ['#7fd36b', '#72c75f'], lane: '#6cbf5a', wood: 0x8a5a3c, ink: 0x2e1f3e, g: 0xffd84d, b: 0xff8a5c, f: 0x6ccdf2 };
export const stage3d = { background: '#2a2238', create, update, hud };

const hex = (c) => parseInt(String(c).slice(1, 7), 16);
const lam = (THREE, color) => new THREE.MeshLambertMaterial({ color, flatShading: true });
const shadowed = (m) => { m.castShadow = true; m.receiveShadow = true; return m; };

function create(c, f) {
  const { THREE, world } = c, S = (c.td = { THREE, towers: new Map(), enemies: new Map(), pool: { shot: [], ring: [] }, parts: [], boardKey: '', last: f.now, seen: {}, shake: 0 });
  S.board = new THREE.Group(); world.add(S.board);
  S.things = new THREE.Group(); world.add(S.things);
  S.dots = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.9, 0.9, 0.25, 8), new THREE.MeshBasicMaterial({ color: 0xfff3dc }), 600);
  S.dots.frustumCulled = false; S.dots.count = 0; world.add(S.dots);
  S.arms = [];
}

/** The table: a thick wooden slab with a grass top, a hole to crawl out of, a castle at the other end. Rebuilt only when the grid changes. */
function board(c, s) {
  const S = c.td, { THREE } = S, g = s.grid, W = g.cols * CELL, H = g.rows * CELL;
  S.board.clear(); S.arms.length = 0;
  const cv = document.createElement('canvas'); cv.width = g.cols * 4; cv.height = g.rows * 4;
  const x = cv.getContext('2d');
  for (let cy = 0; cy < g.rows; cy++) for (let cx = 0; cx < g.cols; cx++) {
    x.fillStyle = cx < 3 || cx >= g.cols - 3 ? COL.lane : COL.grass[(cx + cy) % 2]; x.fillRect(cx * 4, cy * 4, 4, 4);
    x.fillStyle = 'rgba(26,28,44,0.10)'; x.fillRect(cx * 4, cy * 4, 4, 1); x.fillRect(cx * 4, cy * 4, 1, 4);
  }
  const tex = new THREE.CanvasTexture(cv); tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter; tex.colorSpace = THREE.SRGBColorSpace;
  const top = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshLambertMaterial({ map: tex })); top.rotation.x = -Math.PI / 2; top.position.set(W / 2, 0, H / 2); top.receiveShadow = true;
  const slab = shadowed(new THREE.Mesh(new THREE.BoxGeometry(W + 6, 8, H + 6), lam(THREE, COL.wood))); slab.position.set(W / 2, -4.05, H / 2);
  S.board.add(slab, top);
  const [ex, ey] = cellCenter(g, g.ex, g.ey), [sx, sy] = cellCenter(g, g.sx, g.sy);
  const hole = new THREE.Mesh(new THREE.CylinderGeometry(6, 6, 0.3, 10), new THREE.MeshBasicMaterial({ color: 0x2a1a14 })); hole.position.set(sx, 0.2, sy); S.board.add(hole);
  const keep = shadowed(new THREE.Mesh(new THREE.BoxGeometry(12, 9, 12), lam(THREE, 0xe8e0d0))); keep.position.set(ex, 4.5, ey);
  const roof = shadowed(new THREE.Mesh(new THREE.ConeGeometry(10, 7, 4), lam(THREE, 0xf25c6e))); roof.position.set(ex, 12.5, ey); roof.rotation.y = Math.PI / 4;
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.6, 4, 3), lam(THREE, COL.ink)); door.position.set(ex - 6.1, 2, ey);
  S.board.add(keep, roof, door);
  S.castle = { x: ex, z: ey };
  for (const [i, dz] of [-7, 0, 7].entries()) {                                         // three tentacle guards, waving at whatever comes close
    const t = tentacleMesh(THREE, { color: [0xff7aa8, 0x9b7bf0, 0x58c98b][i], length: 22, radius: 1.7, segments: 9, lift: 4.5, amp: 1.5 });
    S.board.add(t.group); S.arms.push({ t, base: { x: ex - 7.5, z: ey + dz }, rest: { x: ex - 24, z: ey + dz * 1.6 } });
  }
}

function towerMesh(S, t) {
  const { THREE } = S, g = new THREE.Group(), col = hex(t.o);
  const base = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(CELL * 0.92, CELL * 1.0, 2, 8), lam(THREE, col)));
  base.position.y = 1; g.add(base);
  const head = new THREE.Group(); head.position.y = 2; g.add(head);
  let body;
  if (t.k === 'b') body = shadowed(new THREE.Mesh(new THREE.IcosahedronGeometry(4.6, 1), lam(THREE, COL.b)));
  else if (t.k === 'f') body = shadowed(new THREE.Mesh(new THREE.OctahedronGeometry(5, 0), lam(THREE, COL.f)));
  else body = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(3.4, 4.2, 6, 7), lam(THREE, COL.g)));
  body.position.y = t.k === 'g' ? 3.6 : 5; head.add(body);
  const face = new THREE.Group(); face.position.y = body.position.y + (t.k === 'g' ? 3.1 : 3.3);                       // a face on top, so even from straight above it is a character
  for (const s of [-1, 1]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.25, 0.3, 8), new THREE.MeshBasicMaterial({ color: 0xffffff })); w.position.set(0, 0, s * 1.7);
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.35, 6), new THREE.MeshBasicMaterial({ color: COL.ink })); p.position.set(0.5, 0.05, s * 1.7);
    face.add(w, p);
  }
  head.add(face);
  if (t.k === 'g') { const barrel = shadowed(new THREE.Mesh(new THREE.BoxGeometry(5.5, 1.6, 1.6), lam(THREE, 0x444a66))); barrel.position.set(4.2, 4.2, 0); head.add(barrel); }
  const pips = new THREE.Group(); g.add(pips);
  Object.assign(g, { head, pips, sv: 0, sd: 6, lv: 0, aim: 0 });
  return g;
}

function enemyMesh(S, kind) {
  const { THREE } = S, E = ENEMIES[kind] || ENEMIES.grunt, g = new THREE.Group();
  const body = shadowed(new THREE.Mesh(new THREE.IcosahedronGeometry(E.r * 1.1, 1), lam(THREE, hex(E.color)))); body.position.y = E.r * 0.95; body.scale.set(1.12, 0.95, 1);
  g.add(body);
  for (const s of [-1, 1]) {
    const w = new THREE.Mesh(new THREE.SphereGeometry(E.r * 0.32, 6, 5), new THREE.MeshBasicMaterial({ color: 0xffffff })); w.position.set(E.r * 0.75, E.r * 1.45, s * E.r * 0.45);
    const p = new THREE.Mesh(new THREE.SphereGeometry(E.r * 0.16, 5, 4), new THREE.MeshBasicMaterial({ color: COL.ink })); p.position.set(E.r * 1.0, E.r * 1.45, s * E.r * 0.45);
    g.add(w, p);
  }
  const bw = Math.max(6, E.r * 2.4);
  const back = new THREE.Sprite(new THREE.SpriteMaterial({ color: COL.ink, depthTest: false })), fill = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0x58c98b, depthTest: false }));
  for (const sp of [back, fill]) { sp.center.set(0, 0.5); sp.renderOrder = 5; sp.position.set(-bw / 2, E.r * 2.9 + 2, 0); g.add(sp); }
  back.scale.set(bw + 0.8, 1.9, 1); fill.scale.set(bw, 1.2, 1);
  const ring = new THREE.Mesh(new THREE.RingGeometry(E.r * 1.1, E.r * 1.4, 12), new THREE.MeshBasicMaterial({ color: 0x6ccdf2, side: THREE.DoubleSide })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.3; ring.visible = false; g.add(ring);
  Object.assign(g, { body, fill, ring, bw, r: E.r, hp: undefined, sv: 0, sd: 0, phase: Math.random() * 6 });
  return g;
}

function pooled(S, kind, make) {
  const p = S.pool[kind], free = p.find((o) => !o.visible);
  if (free) return free;
  const o = make(); S.things.add(o); p.push(o); return o;
}

function burst(S, x, z, color, n = 7) {
  const { THREE } = S;
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.1, 1.1), lam(THREE, color)); m.position.set(x, 3, z); m.castShadow = true;
    const a = Math.random() * 6.28, v = 14 + Math.random() * 16;
    S.parts.push({ m, vx: Math.cos(a) * v, vy: 22 + Math.random() * 16, vz: Math.sin(a) * v, life: 0.7 });
    S.things.add(m);
  }
}

function update(c, f) {
  const s = f.state, S = c.td, { THREE } = S, now = f.now; if (!s.grid) return;
  syncTd(f);
  const dt = Math.max(0.001, Math.min(0.05, (now - S.last) / 1000)); S.last = now;
  const bk = `${s.grid.cols}x${s.grid.rows}`; if (bk !== S.boardKey) { S.boardKey = bk; board(c, s); }
  const R = getRouter(s);

  // marching dots along the way they will walk
  const guide = R.guide() || [], dm = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
  let n = 0;
  for (let i = 0; i < guide.length - 1 && n < 600; i += 2) {
    const k = (i / 2 + now / 220) % 3, sc = k < 1 ? 0.6 + k * 0.6 : 0.0001;
    dm.compose(new THREE.Vector3(guide[i][0], 0.25, guide[i][1]), q, one.clone().setScalar(sc)); S.dots.setMatrixAt(n++, dm);
  }
  S.dots.count = n; S.dots.instanceMatrix.needsUpdate = true;

  // towers
  const seen = new Set();
  for (const t of s.towers) {
    seen.add(t.id);
    let g = S.towers.get(t.id);
    if (!g) { g = towerMesh(S, t); g.position.set(t.x, 0, t.y); S.things.add(g); S.towers.set(t.id, g); burst(S, t.x, t.y, hex(t.o), 5); }
    if (g.lv !== t.lv) {
      g.lv = t.lv; g.sd += 7; g.pips.clear();
      for (let i = 0; i < t.lv; i++) { const p = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.3, 1.3), new THREE.MeshBasicMaterial({ color: 0xffffff })); p.position.set(-CELL * 0.8, 1.5, (i - (t.lv - 1) / 2) * 2.2); g.pips.add(p); }
    }
    for (const h of s.shots) if (h.x0 === t.x && h.y0 === t.y && now - h.t0 < 250) { g.aim = Math.atan2(h.y1 - h.y0, h.x1 - h.x0); if (!g.fired || g.fired !== h.t0) { g.fired = h.t0; g.sd += 2.5; } }
    g.sd += (-110 * g.sv - 9 * g.sd) * dt; g.sv = Math.max(-0.5, Math.min(0.5, g.sv + g.sd * dt));       // the same damped jelly spring as the blobs
    g.head.scale.set(1 - g.sv * 0.25, 1 + g.sv * 0.5, 1 - g.sv * 0.25);
    const want = -g.aim; g.head.rotation.y += (Math.atan2(Math.sin(want - g.head.rotation.y), Math.cos(want - g.head.rotation.y))) * 0.2;
    if (t.k === 'f') g.head.rotation.y += dt * 1.5;
  }
  for (const [id, g] of S.towers) if (!seen.has(id)) { burst(S, g.position.x, g.position.z, 0xffd84d, 6); S.things.remove(g); S.towers.delete(id); }

  // enemies
  const alive = new Set(); let nearest = null;
  for (const e of s.enemies) {
    if (e.tb > now) continue;
    const E = ENEMIES[e.kind] || ENEMIES.grunt, p = R.pos(e, now); alive.add(e.id);
    let g = S.enemies.get(e.id);
    if (!g) { g = enemyMesh(S, e.kind); S.things.add(g); S.enemies.set(e.id, g); }
    g.position.set(p.x, 0, p.y); g.rotation.y = -p.a;
    g.phase += dt * (8 + E.r);
    g.sd += (-110 * g.sv - 9 * g.sd) * dt; g.sv = Math.max(-0.45, Math.min(0.45, g.sv + g.sd * dt));
    const hop = Math.abs(Math.sin(g.phase)) * E.r * 0.35;
    g.body.position.y = E.r * 0.95 + hop; g.body.scale.set(1.12 - g.sv * 0.3 + hop * 0.01, 0.95 + g.sv * 0.5, 1 - g.sv * 0.3);
    if (g.hp !== undefined && e.hp < g.hp) g.sd += 3;
    g.hp = e.hp; g.fill.scale.x = Math.max(0.01, g.bw * (e.hp / e.max));
    g.ring.visible = !!(e.slowUntil && now < e.slowUntil);
    const dx = p.x - S.castle.x, dz = p.y - S.castle.z, d = Math.hypot(dx, dz);
    if (d < 45 && (!nearest || d < nearest.d)) nearest = { d, x: p.x, z: p.y };
  }
  for (const [id, g] of S.enemies) if (!alive.has(id)) { burst(S, g.position.x, g.position.z, g.body.material.color.getHex(), 8); S.things.remove(g); S.enemies.delete(id); }

  // tentacle guards: wave around, lean towards the nearest enemy
  for (const a of S.arms) a.t.update(dt, a.base, nearest ? { x: nearest.x, z: nearest.z } : a.rest);

  // shots and rings
  for (const o of [...S.pool.shot, ...S.pool.ring]) o.visible = false;
  for (const h of s.shots) {
    const k = (now - h.t0) / Math.max(1, h.t1 - h.t0);
    if (k >= 0 && k <= 1) {
      const m = pooled(S, 'shot', () => new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: 0xffffff })));
      m.visible = true; m.material.color.setHex(COL[h.k] || COL.g); m.scale.setScalar(h.k === 'b' ? 1.7 : 1);
      m.position.set(h.x0 + (h.x1 - h.x0) * k, 5 + Math.sin(Math.PI * k) * (h.k === 'b' ? 9 : 2), h.y0 + (h.y1 - h.y0) * k);
    } else if (k > 1 && k < 1.5 && h.k !== 'g') {
      const a = (k - 1) * 2, m = pooled(S, 'ring', () => new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 18), new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false })));
      m.visible = true; m.rotation.x = -Math.PI / 2; m.material.color.setHex(COL[h.k]); m.material.opacity = 1 - a; m.scale.setScalar(4 + a * (h.k === 'b' ? 12 : 9)); m.position.set(h.x1, 0.4, h.y1);
    }
  }
  for (const p of s.pings) {
    const a = (now - p.t) / 700; if (a < 0 || a > 1) continue;
    const m = pooled(S, 'ring', () => new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 18), new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false })));
    m.visible = true; m.rotation.x = -Math.PI / 2; m.material.color.setHex(p.ok ? 0x78ffa0 : 0xff5a5a); m.material.opacity = 1 - a; m.scale.setScalar(4 + a * 10); m.position.set(p.x, 0.5, p.y);
  }
  for (const e of newEvents(s.fx, S.seen, now)) void e;

  // confetti cubes from builds and kills
  for (let i = S.parts.length - 1; i >= 0; i--) {
    const p = S.parts[i]; p.life -= dt; p.vy -= 90 * dt;
    p.m.position.x += p.vx * dt; p.m.position.y = Math.max(0.5, p.m.position.y + p.vy * dt); p.m.position.z += p.vz * dt; p.m.rotation.x += dt * 8; p.m.rotation.y += dt * 6;
    if (p.life <= 0) { S.things.remove(p.m); p.m.geometry.dispose(); p.m.material.dispose(); S.parts.splice(i, 1); }
  }
}
