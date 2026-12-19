// @ts-check
// The animals of the breeding page, on plain canvases: the painter and the live parts of Tiny Joust without
// Phaser. A Pet is an animal that is alive (it blinks, hops, runs, its trunk and tail swing, it can be pleased
// or put out); a portrait is a still picture cut to the size of the animal. One art pixel is one canvas
// pixel; the page scales the canvases up with hard pixels.
import { bionic } from '../shared/joust-model.js';
import { MW, MH } from '../games/joust-art/canvas.js';
import { ICON_SIZE, drawIcon } from '../games/joust-art/icons.js';
import { MOUNT_FRAMES, liveMount, mountEye, mountTexture } from '../games/joust-art/mount.js';
import { canvasHost } from '../games/joust-art/sheet.js';
import { drawLive, makeLive, setParts, stepLive } from '../games/joust.live.js';

/** @typedef {import('../shared/joust-types.js').Genome} Genome */
/** How an animal feels about what is going on: pleased, put out, or nothing in particular. @typedef {'win' | 'loss' | null} Mood */

/** Stands in for a Phaser scene: it keeps the sprite sheets of the painter by key. */
const host = canvasHost();
/** With more sheets than this in the host, the ones no animal on the page uses are thrown away. */
const MAX_SHEETS = 48;
/** The keys of the live layers nobody uses any more, to be used again. @type {string[]} */
const freeLayers = [];
let layerCount = 0;
/** Every pet there is. Only those on the page are stepped. @type {Set<Pet>} */
const pets = new Set();

/** A step of the run cycle lasts this long, ms, and a running animal moves this fast, art pixels a second. */
const RUN_FRAME_MS = 85;
const RUN_SPEED = 70;
/** An animal blinks for this long, ms, and waits this long between blinks. */
const BLINK_MS = 130;
const BLINK_EVERY_MS = [1800, 5200];
/** A little hop: how high in art pixels, how long in ms, and how long an idle animal waits for the next. */
const HOP = { height: 4, ms: 320, everyMs: [2600, 7000] };
/** A pleased animal hops this often, ms. */
const HAPPY_HOP_MS = 420;
/** An animal that is put out shakes this fast, ms per swing. */
const SHIVER_MS = 45;
/** An eye with more machine than this in the animal is a lamp, and lamps do not blink (see bionic.js). */
const LAMP_LEVEL = 0.75;
/** Colour of the line of a closed eye. */
const LID = '#2e1f3e';

/** A random time between two. @param {number[]} range */
const between = ([low, high]) => low + Math.random() * (high - low);

/** The 2d context of a canvas. @param {HTMLCanvasElement} canvas */
const contextOf = (canvas) => /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));

/** Throw away the sprite sheets that no pet on the page is drawn from, once there are many. */
function prune() {
  if (host.canvases.size <= MAX_SHEETS) return;
  const used = new Set();
  for (const pet of pets) used.add(pet.sheetKey).add(pet.live.key);
  for (const key of freeLayers) used.add(key);
  for (const key of [...host.canvases.keys()]) if (!used.has(key)) host.canvases.delete(key);
}

/** An animal that is alive, on a canvas of its own (MW by MH art pixels). */
export class Pet {
  /**
   * @param {Genome} genome
   * @param {{ flip?: boolean }} [how]  flip: it looks to the left
   */
  constructor(genome, { flip = false } = {}) {
    prune();
    this.genome = genome;
    this.canvas = document.createElement('canvas');
    this.canvas.width = MW;
    this.canvas.height = MH;
    this.canvas.className = flip ? 'pet flip' : 'pet';
    this.context = contextOf(this.canvas);
    const mount = liveMount(host, genome);
    this.sheetKey = mount.key;
    this.sheet = /** @type {HTMLCanvasElement} */ (host.canvases.get(mount.key));
    this.live = makeLive(host, freeLayers.pop() ?? `breed_live_${layerCount++}`);
    setParts(this.live, mount);
    this.layer = /** @type {HTMLCanvasElement} */ (host.canvases.get(this.live.key));
    this.eye = bionic(genome) > LAMP_LEVEL ? null : mountEye(genome);
    /** @type {Mood} */
    this.mood = null;
    this.running = false;
    this.blinkAt = performance.now() + between(BLINK_EVERY_MS);
    this.hopAt = performance.now() + between(HOP.everyMs);
    this.shock = false;
    pets.add(this);
  }

  /** Give it a start: its parts jump as if something hit it. */
  startle() {
    this.shock = true;
  }

  /** Hop now. */
  hop() {
    this.hopAt = performance.now();
  }

  /** The animal is gone from the page for good: its live layer can be used by another. */
  remove() {
    if (!pets.delete(this)) return;
    this.canvas.remove();
    freeLayers.push(this.live.key);
  }

  /**
   * How far off the ground it is right now, in art pixels.
   * @param {number} now
   */
  lift(now) {
    if (this.running) return 0;
    if (this.mood === 'win') return Math.abs(Math.sin((now / HAPPY_HOP_MS) * Math.PI)) * HOP.height;
    if (this.mood === 'loss') return 0;
    if (now > this.hopAt + HOP.ms) this.hopAt = now + between(HOP.everyMs);
    const along = (now - this.hopAt) / HOP.ms;
    return along > 0 && along < 1 ? Math.sin(along * Math.PI) * HOP.height : 0;
  }

  /**
   * Step the live parts and draw the animal.
   * @param {number} now  ms
   * @param {number} dt  seconds since the last step
   */
  step(now, dt) {
    const frame = this.running ? 1 + (Math.floor(now / RUN_FRAME_MS) % (MOUNT_FRAMES - 1)) : 0;
    const lift = this.lift(now);
    stepLive(this.live, {
      now,
      dt,
      frame,
      speed: this.running ? RUN_SPEED : 0,
      running: this.running,
      lift,
      shock: this.shock,
      outcome: this.running ? null : this.mood,
    });
    this.shock = false;
    drawLive(this.live);
    const g = this.context;
    const up = Math.round(lift);
    const aside = this.mood === 'loss' && !this.running ? Math.round(Math.sin(now / SHIVER_MS)) : 0;
    g.clearRect(0, 0, MW, MH);
    g.drawImage(this.sheet, frame * MW, 0, MW, MH, aside, -up, MW, MH);
    if (this.live.parts.length) g.drawImage(this.layer, aside, -up);
    this.blink(now, frame, aside, up);
  }

  /**
   * Close the eye for a moment, now and then; an animal that is put out keeps it half shut.
   * @param {number} now
   * @param {number} frame
   * @param {number} aside
   * @param {number} up
   */
  blink(now, frame, aside, up) {
    if (!this.eye || frame !== 0) return;
    if (now > this.blinkAt + BLINK_MS) this.blinkAt = now + between(BLINK_EVERY_MS);
    if (now < this.blinkAt && this.mood !== 'loss') return;
    const { x, y, width, height, skin } = this.eye;
    const g = this.context;
    g.fillStyle = skin;
    g.fillRect(x + aside, y - up, width, height);
    g.fillStyle = LID;
    g.fillRect(x + aside, y - up + height - 1, width, 1);
  }
}

let last = 0;
/** Every frame: step the pets that are on the page. @param {number} now */
function tick(now) {
  const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
  last = now;
  for (const pet of pets) if (pet.canvas.isConnected) pet.step(now, dt);
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

/**
 * The still pictures made so far, by dna (painting one takes a moment), each with how far the middle of the
 * animal is to the right of the middle of its full canvas, in art pixels.
 * @type {Map<string, { cut: HTMLCanvasElement, shift: number }>}
 */
const portraits = new Map();
const MAX_PORTRAITS = 200;

/**
 * The picture of a standing animal cut to its size, one canvas pixel per art pixel. Kept by dna.
 * @param {Genome} genome
 */
function cutOf(genome) {
  const known = portraits.get(genome.dna);
  if (known) return known;
  prune();
  const sheet = /** @type {HTMLCanvasElement} */ (host.canvases.get(mountTexture(host, genome)));
  const pixels = contextOf(sheet).getImageData(0, 0, MW, MH).data;
  let [left, top, right, bottom] = [MW, MH, 0, 0];
  for (let y = 0; y < MH; y++) {
    for (let x = 0; x < MW; x++) {
      if (!pixels[(y * MW + x) * 4 + 3]) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  const cut = document.createElement('canvas');
  cut.width = Math.max(1, right - left + 1);
  cut.height = Math.max(1, bottom - top + 1);
  contextOf(cut).drawImage(sheet, -left, -top);
  if (portraits.size >= MAX_PORTRAITS) portraits.clear();
  const made = { cut, shift: (left + right + 1) / 2 - MW / 2 };
  portraits.set(genome.dna, made);
  return made;
}

/**
 * How large a standing animal is, in art pixels, and how far its middle is to the right of the middle of a
 * Pet's canvas.
 * @param {Genome} genome
 * @returns {{ width: number, height: number, shift: number }}
 */
export function sizeOf(genome) {
  const { cut, shift } = cutOf(genome);
  return { width: cut.width, height: cut.height, shift };
}

/**
 * A still picture of an animal, cut to its size, on a new canvas (class "portrait").
 * @param {Genome} genome
 * @returns {HTMLCanvasElement}
 */
export function portrait(genome) {
  const { cut } = cutOf(genome);
  const canvas = document.createElement('canvas');
  canvas.width = cut.width;
  canvas.height = cut.height;
  canvas.className = 'portrait';
  canvas.style.width = `calc(${cut.width}px * var(--portrait, 1))`;
  canvas.style.height = `calc(${cut.height}px * var(--portrait, 1))`;
  contextOf(canvas).drawImage(cut, 0, 0);
  return canvas;
}

/**
 * An icon of the Joust icon sheet on a canvas of its own (class "icon").
 * @param {string} name
 * @returns {HTMLCanvasElement}
 */
export function icon(name) {
  const canvas = document.createElement('canvas');
  canvas.width = ICON_SIZE;
  canvas.height = ICON_SIZE;
  canvas.className = 'icon';
  drawIcon(contextOf(canvas), name, ICON_SIZE / 2, ICON_SIZE / 2, ICON_SIZE);
  return canvas;
}
