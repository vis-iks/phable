# Phaser 4 renderer

Games can be drawn with **Phaser 4** (pinned: 4.2.1) instead of Canvas 2D. Phaser draws; everything else stays ours: the server, rooms, layouts,
clock sync, interpolation, input, haptics and sound. A game opts in by exporting `stage` from its client module and keeps a Canvas `draw()`
as a fallback. All eight games have a stage (`public/games/<id>.stage.js`), built on the shared kit in `public/lib/kit.js`. Pointer handling stays in `<id>.js`; games that need it expose a small `sync*(f)` that the stage calls every frame (course, td) because `draw()` is not called while the stage runs.

**Kit notes:** all text goes through `word()` (one glyph atlas; many separate Phaser `Text` objects overflow the 16-textures-per-batch limit and chop glyphs, and rotated nearest-filtered text shreds). Unknown characters render as `?`, so use ASCII names (no emoji). `poke()` is clamped and the jelly spring is clamped at +/-0.45, or repeated hits flatten a blob; debounce anything that pokes from a per-frame check.

```
phone ── WebSocket/WebRTC ──> client.js (state, history, clock) ──> app.js frameInfo() ──┬─> mod.draw(ctx, f)        Canvas 2D (fallback / other games)
                                                                                          └─> Stage → Phaser scene     WebGL, sprites, tweens
```

## How a phone's slice becomes a Phaser camera (`public/lib/stage.js`)

- **Main camera** = this phone's footprint of the shared table: `zoom = pxPerMm × dpr`, `rotation = −rot`, centred on the footprint plus the shared
  screen shake. This is the same transform `Surface` applies for Canvas, so phones using different renderers or turned differently still line up.
  `tools/stage-check.mjs` proves it: at 0/90/180/270° the camera and `Surface.toWorld` agree to 0.000 mm.
- **UI camera** = the phone's own screen in mm, upright. Put scoreboards, buttons and banners there.
- `scene.world` and `scene.ui` are the two containers; the right camera draws each. Units are mm. `scene.add.*` objects that go straight on the scene
  are drawn by both cameras, so always add to a container.
- The Phaser canvas sits above ours with `pointer-events: none`. Touches still go through `pointer()`, so input, prediction and haptics are unchanged.

## Writing a stage game

```js
// public/games/mygame.js
export { stage } from './mygame.stage.js';        // + keep draw()/pointer()/hint as before; draw() is the fallback if WebGL is unavailable

// public/games/mygame.stage.js
export const stage = {
  background: '#262b44',
  create(scene, f) { /* build textures and containers once */ },
  update(scene, f) { /* every frame: read f.state / f.now / f.me, move sprites, start tweens */ },
};
```

`f` is the same frame object `draw()` receives (`state`, `now` = synced server time, `me`, `world`, `surface`, `history`…).
Use `f.now`, not the scene clock, for anything that must match across phones. Build "cutscenes" with `scene.tweens` and `scene.time`, started when the
server's phase changes (see `overlay()` in `sports.stage.js`).

**Pixel art without asset files:** `public/lib/pixel.js` turns text maps into textures (`pixelTexture`, `blobTexture`, …). No files means no extra
requests on a cafe network and nothing to license.

## Costs and limits (read before relying on it)

- **Size:** `phaser.min.js` is 1.38 MB (354 KB gzipped). It is loaded only when a stage game starts, cached for a day, and the server compresses it
  once and keeps it in memory. The lobby and Canvas games never load it.
- **WebGL required.** If it cannot load or start, that phone falls back to the game's `draw()`; the rest of the room is unaffected.
- **Pixel unevenness:** sprites keep one world size so seams match, which means one texel is not a whole number of device pixels. Pixels can differ
  by a device pixel in width; it is visible only when you look for it.
- **Text:** build all text from one glyph atlas (`word()` in `sports.stage.js`), not from many `Text` objects. Each `Text` is its own canvas texture, and
  a frame with more than ~16 of them overflows Phaser's texture batch: we saw glyphs chopped in half. Rotating `Text` under nearest-neighbour
  filtering also shreds glyphs, so the atlas is smooth-filtered and drawn at about one texel per device pixel. Limits: the atlas has Latin letters,
  digits and common punctuation (other characters show as `?`), and it uses the system monospace font; a custom font needs a file served from `/vendor`.
- **Sound** is not Phaser's: it comes from `lib/sfx.js`, driven by the same server events as before.
- **Unverified:** checked only in headless Chromium with software WebGL (SwiftShader). Not tried on real phones, iOS Safari, or low-end Android,
  and no real frame-rate measurement exists. Do that before porting more games.
- The Phaser `scene` and Arcade/Matter physics are deliberately unused: the server owns the simulation.

## The look: Sokpop-style, not just "16-bit"

Pixel sprites are the base, but the feel comes from the goofiness: characters with moods (`FACES` in `lib/pixel.js`: normal, blink, happy, strain, shock, dead)
and silly hats, jelly squash from a damped spring that every tap kicks, shouted onomatopoeia (`shout()`), bouncing letters, a loud flat colour world per minigame
with slowly scrolling patterns (a pure function of server time, so all phones scroll together), tilted cards with hard shadows, and tween cutscenes.
Keep new games in that spirit: every event should *do* something to a character.
