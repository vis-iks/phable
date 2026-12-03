// Stage3D: runs a Three.js scene as the renderer of one phone's slice of the shared table (the 3D sibling of lib/stage.js).
//
// Same promise as the Phaser stage: our server, room, layouts, clock sync, input and haptics stay ours; the camera is this phone's slice.
//   - Phone slice: an orthographic camera looking straight DOWN at the table, framed and turned exactly like Surface does (footprint centre,
//     rotation 0/90/180/270, shared shake). Straight down is what keeps seams between phones perfect; height shows through shading and shadows.
//   - A single screen that shows the whole table (big screen, or one phone) leans the camera back for a real miniature-diorama view.
//   - Low-res on purpose: the scene renders at ~0.5 mm per pixel and is scaled up with nearest-neighbour filtering. Chunky, like the 2D games.
//   - HUD: a transparent 2D canvas on top, drawn by the game's `hud(ctx, f)` in upright own-screen mm (same as `surface.screen`).
// A game opts in with `stage3d = { background, create(ctx, f), update(ctx, f), hud?(ctx, f) }`, ctx = { THREE, scene, world, camera, light }.
import { shakeOffset } from './juice.js';
import { Surface } from './surface.js';

let loading;
/** Three.js is 700 KB: load it only when a game asks for it, and only once. */
export function loadThree() {
  return (loading ??= import('/vendor/three.module.min.js').catch((e) => { loading = null; throw e; }));
}

const TEXEL_MM = 0.5;                                      // one rendered pixel = this many mm of table
const LIGHT_DIR = [-0.55, 1, -0.35];                       // the sun leans in from the upper left of the table, whatever way a phone is turned

export class Stage3D {
  static async create(o) { return new Stage3D(await loadThree(), o); }

  constructor(THREE, { surface, client, spec, frame }) {
    Object.assign(this, { THREE, surface, spec, frame, tilt: 0, dead: false, sizeKey: '' });
    const mk = (z) => { const c = document.createElement('canvas'); c.style.cssText = `position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:${z}`; return c; };
    this.canvas = mk(1); this.canvas.style.imageRendering = 'pixelated';
    this.hudCanvas = mk(2);
    surface.canvas.after(this.canvas); this.canvas.after(this.hudCanvas);
    this.hudSurface = new Surface(this.hudCanvas, client, { alpha: true });
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: false, powerPreference: 'high-performance' }));
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene(); this.scene.background = new THREE.Color(spec.background || '#2a2238');
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1000, 1000);
    this.world = new THREE.Group(); this.scene.add(this.world);
    this.light = new THREE.DirectionalLight(0xffffff, 1.7); this.light.castShadow = true; this.light.shadow.mapSize.set(1024, 1024); this.light.shadow.bias = -0.0008;
    this.scene.add(this.light, this.light.target, new THREE.HemisphereLight(0xfff1d6, 0x7a6a9a, 1.5));
    this.ctx = { THREE, scene: this.scene, world: this.world, camera: this.camera, light: this.light, stage: this };
    this.started = false;
    const tick = () => { if (this.dead) return; this.raf = requestAnimationFrame(tick); this.frameOnce(); };
    this.raf = requestAnimationFrame(tick);
  }

  frameOnce() {
    const f = this.frame(); if (!f) return;
    const v = this.surface.view;
    this.canvas.style.display = this.hudCanvas.style.display = v ? 'block' : 'none';
    if (!v) return;
    this.fit(f);
    if (!this.started) { this.started = true; this.spec.create(this.ctx, f); }
    this.spec.update(this.ctx, f);
    this.renderer.render(this.scene, this.camera);
    const hud = this.hudSurface.begin(null);
    if (this.spec.hud) this.spec.hud(hud, { ...f, surface: this.hudSurface });
  }

  /** Point the camera at this phone's slice: the same maths as Surface.begin() and the Phaser stage, with a camera. */
  fit(f) {
    const v = this.surface.view, THREE = this.THREE, W = f.world; if (!v) return;
    const key = `${v.dw}x${v.dh}|${this.surface.dpr}`;
    if (key !== this.sizeKey) {                              // render low-res, show scaled up
      this.sizeKey = key;
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(Math.max(8, Math.round(v.dw / TEXEL_MM)), Math.max(8, Math.round(v.dh / TEXEL_MM)), false);
      this.camera.left = -v.dw / 2; this.camera.right = v.dw / 2; this.camera.top = v.dh / 2; this.camera.bottom = -v.dh / 2; this.camera.updateProjectionMatrix();
      this.hudSurface.resize();
    }
    const sh = shakeOffset(f.state, f.now) || { x: 0, y: 0 }, r = ((v.rot || 0) * Math.PI) / 180;
    const cx = v.x + v.w / 2 + sh.x, cz = v.y + v.h / 2 + sh.y;
    const whole = v.w >= W.w - 1 && v.h >= W.h - 1 && !(v.rot || 0);
    this.tilt += ((whole ? 0.5 : 0) - this.tilt) * 0.08;      // radians: lean back only when nobody else's screen needs to line up
    const ux = Math.sin(r), uz = -Math.cos(r), a = this.tilt, D = 300;
    this.camera.up.set(ux, 0, uz);
    this.camera.position.set(cx - ux * D * Math.sin(a), D * Math.cos(a), cz - uz * D * Math.sin(a));
    this.camera.lookAt(cx, 0, cz);
    const R = Math.hypot(v.dw, v.dh) / 2 + 20, L = this.light;
    L.position.set(cx + LIGHT_DIR[0] * R, LIGHT_DIR[1] * R, cz + LIGHT_DIR[2] * R); L.target.position.set(cx, 0, cz);
    const sc = L.shadow.camera; if (sc.right !== R) { sc.left = -R; sc.right = R; sc.top = R; sc.bottom = -R; sc.near = 1; sc.far = R * 4; sc.updateProjectionMatrix(); }
    void THREE;
  }

  resize() { this.hudSurface.resize(); this.sizeKey = ''; }
  destroy() { this.dead = true; cancelAnimationFrame(this.raf); try { this.renderer.dispose(); } finally { this.canvas.remove(); this.hudCanvas.remove(); } }
}
