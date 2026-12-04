// Stage: runs a Phaser 4 scene as the renderer of one phone's slice of the shared table.
//
// What stays ours: the server, the room, layouts, clock sync, interpolation, input and haptics. What Phaser adds: sprites, tweens, particles,
// cameras. The two meet in the cameras:
//   - main camera  = this phone's footprint in the world (zoom, 90° rotation, shared shake), exactly like Surface does for Canvas 2D games
//   - ui camera    = this phone's own screen, upright, in mm (scoreboards, buttons, banners)
// A client game opts in by exporting `stage = { background, create(scene, f), update(scene, f) }`. `scene.world` and `scene.ui` are the
// two containers to add things to (the right camera draws each). `f` is the same frame object `draw()` gets.
import { shakeOffset } from './juice.js';

let loading;
/** Phaser is 1.3 MB: load it only when a game asks for it, and only once. */
export function loadPhaser() {
  if (window.Phaser) return Promise.resolve(window.Phaser);
  return (loading ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = '/vendor/phaser.min.js';
    s.onload = () => (window.Phaser ? resolve(window.Phaser) : reject(new Error('Phaser did not initialise')));
    s.onerror = () => { loading = null; reject(new Error('Phaser failed to load')); };
    document.head.appendChild(s);
  }));
}

export class Stage {
  /** @param {{surface, spec, frame: () => object}} o  spec = the game's `stage` export; frame() builds the per-frame info object */
  static async create(o) { return new Stage(await loadPhaser(), o); }

  constructor(Phaser, { surface, spec, frame }) {
    this.Phaser = Phaser; this.surface = surface; this.spec = spec; this.frame = frame;
    const canvas = (this.canvas = document.createElement('canvas'));
    canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:1';       // touches fall through to our own pointer pipeline
    surface.canvas.after(canvas);
    const stage = this;
    class Main extends Phaser.Scene {
      constructor() { super('main'); }
      create() {
        const W = this.scale.width, H = this.scale.height;
        this.world = this.add.container(0, 0); this.ui = this.add.container(0, 0);
        this.ui.setDepth(1000);
        this.uiCam = this.cameras.add(0, 0, W, H);
        this.cameras.main.ignore(this.ui); this.uiCam.ignore(this.world);
        this.cameras.main.setBackgroundColor(spec.background || '#0b0d12');
        stage.scene = this;
        stage.fit(stage.frame());
        spec.create(this, stage.frame());
      }
      update() { const f = stage.frame(); if (!f) return; stage.fit(f); spec.update(this, f); }
    }
    this.game = new Phaser.Game({
      type: Phaser.WEBGL, canvas, width: Math.max(1, canvas.width = innerWidth * surface.dpr), height: Math.max(1, canvas.height = innerHeight * surface.dpr),
      pixelArt: true, roundPixels: true, backgroundColor: spec.background || '#0b0d12',
      scale: { mode: Phaser.Scale.NONE },
      audio: { noAudio: true },                                  // sound comes from lib/sfx.js
      input: { mouse: false, touch: false, keyboard: false, gamepad: false },
      banner: false, scene: Main,
    });
  }

  /** Point both cameras at this phone: same maths as Surface.begin(), expressed with Phaser cameras. */
  fit(f) {
    const sc = this.scene, v = this.surface.view; if (!sc || !f) return;
    this.canvas.style.display = v ? 'block' : 'none';
    if (!v) return;
    const z = (sc.pxZoom = this.surface.pxPerMm * this.surface.dpr), main = sc.cameras.main, ui = sc.uiCam, sh = shakeOffset(f.state, f.now) || { x: 0, y: 0 };
    main.setZoom(z); main.setRotation((-(v.rot || 0) * Math.PI) / 180);
    main.centerOn(v.x + v.w / 2 + sh.x, v.y + v.h / 2 + sh.y);
    ui.setZoom(z); ui.centerOn(v.dw / 2, v.dh / 2);
  }

  resize() {
    const d = this.surface.dpr, w = innerWidth * d, h = innerHeight * d;
    this.game.scale.resize(w, h);
    const sc = this.scene; if (sc) for (const c of [sc.cameras.main, sc.uiCam]) c.setSize(w, h);
  }

  /** A game's spec may have a `destroy()` of its own: called first, for what Phaser does not own (loops of sound, say). */
  destroy() { try { this.spec.destroy?.(); this.game.destroy(true); } finally { this.canvas.remove(); } }
}
