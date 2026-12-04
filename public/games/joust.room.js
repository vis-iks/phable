// @ts-check
// Tiny Joust on Phaser: the fitting room. One big animal in a carousel (swipe, or tap the arrows), its six
// bars and what it carries hidden as icons, a tab for the knight and one for the shop, a big ride button, and
// after that the knight mounted and waiting. Only this phone shows it; everything is in mm of its own screen.
//
// Where things are and what a touch does is worked out in joust.ui.js (panel, hit, pointer); this file only
// draws. Buttons and bars are painted on one Graphics every frame; words, icons and small animals are kept by
// name and reused.
import { word, hex } from '../lib/kit.js';
import { cue, muted } from './joust.sound.js';
import { P, WORLDS } from '../shared/palette.js';
import * as A from './joust.art.js';
import { iconTexture } from './joust-art/icons.js';
import { makeLive } from './joust.live.js';
import { geom, starter, canBuy, GEAR, LOOK, LOOK_KEYS } from '../shared/joust-model.js';
import {
  ui,
  panel,
  preview,
  dotPlaces,
  slideKind,
  statChanges,
  statTrend,
  carriedChips,
  soundButton,
  LANCE_CARRY,
} from './joust.ui.js';
import { accentFor, originOf, scaleOf, secondsSince, showLiveMount } from './joust.sprites.js';

/** @typedef {import('../shared/joust-types.js').Frame} Frame */
/** @typedef {import('../shared/joust-types.js').JoustPlayer} JoustPlayer */
/** @typedef {import('../shared/joust-types.js').Genome} Genome */
/** @typedef {import('../shared/joust-types.js').Rect} Rect */
/** @typedef {import('../shared/joust-types.js').Panel} Panel */
/** @typedef {import('../shared/joust-types.js').View} View */
/** @typedef {import('../shared/joust-types.js').Option} Option */
/** @typedef {import('./joust.live.js').LiveLayer} LiveLayer */
/** @typedef {import('./joust.sprites.js').Word} Word */
/** @typedef {import('phaser').GameObjects.Image} Image */
/** @typedef {import('phaser').GameObjects.Graphics} Graphics */
/** @typedef {import('phaser').GameObjects.Container} Container */
/**
 * The sprites of the animal on show, in the order of the rig: with saddle, knight and lance for the knight
 * who has locked in.
 * @typedef {Record<import('./joust-art/rig.js').RigPiece, Image>} Fitting
 */
/**
 * Everything the fitting room keeps between frames.
 * @typedef {Object} Room
 * @property {Graphics} g  buttons, bars and boxes, painted anew every frame
 * @property {Fitting} fitting  the animal on show: the first of the rigs
 * @property {Fitting[]} rigs  three mounted knights' worth of sprites: the pair of a duel, a podium
 * @property {Record<string, number>} beats  when each beat of the game was first drawn, ms on the server clock
 * @property {Set<string>} heard  the sounds of the beats that have been played
 * @property {LiveLayer} live  the live parts of the animal on show
 * @property {number} seenAt  when the animal was last drawn, ms
 * @property {Record<string, Word>} labels  the words, by name
 * @property {Record<string, Image>} icons  the icons, by name
 * @property {Record<string, Image>} pictures  the small animals, by name
 * @property {Set<string>} shown  the words, icons and pictures drawn this frame; the rest are hidden
 * @property {number} slides  how many turns of the carousel have been heard
 * @property {number} coins  my coins when last drawn, to hear a purchase
 * @property {number} denied  how many purchases I could not afford have been heard
 * @property {boolean} locked  whether I had locked in when last drawn
 * @property {string} timerKey  the round the timer was started for
 * @property {number} timerTotal  how long that round's fitting takes, ms
 */
/** The Phaser scene, as far as the fitting room needs it. @typedef {import('phaser').Scene & { ui: Container }} RoomScene */
/**
 * What the pieces of the fitting room share while one frame is drawn.
 * @typedef {Object} Hud
 * @property {RoomScene} scene
 * @property {Room} room
 * @property {Frame} f
 * @property {View} view
 * @property {Graphics} g
 * @property {number} clock  ms on this phone's clock, for the animations
 * @property {JoustPlayer | undefined} me
 */

// ---------------------------------------------------------------- colours and sizes
const INK = hex(P.ink);
const PLUM = hex(P.plum);
const CREAM = hex(P.cream);
const YELLOW = hex(P.yellow);
const GREEN = hex(P.green);
const ROSE = hex(P.rose);
const SAND = hex(P.paper);
const GRASS = hex(WORLDS.joust.a);
const GRASS_DARK = hex(WORLDS.joust.b);
/** A button nobody can press right now. */
const DULL = 0xb9aec6;

/** Words are made at this size and scaled to the size asked for. */
const LABEL_BASE = 4;
/** Texture key of the live layer of the animal on show. */
const LIVE_KEY = 'jlive_fit';
/** The run cycle of the animal on show takes this long, ms; stamping after locking in is quicker. */
const CYCLE_MS = 620;
const STAMP_CYCLE_MS = 380;
/** The animal is drawn no larger than this, mm per art pixel. */
const MAX_ZOOM = 1.7;
/**
 * What the carousel allows for around the shape of a mount, in art pixels: a tail behind the rump, a trunk or
 * a horn in front of the head, and wings, a shell or a booster above the back.
 */
const ROOM_FOR = { tail: 11, face: 10, back: 12 };
/** The animal may reach this far under each arrow of the carousel, as a share of the arrow's width. */
const UNDER_ARROW = 0.3;
/** A turn of the carousel: the new animal hops in from this far (mm) in this long (ms), this high, stretching this much. */
const SLIDE = { ms: 280, from: 26, hop: 3.5, stretch: 0.13 };
/** While a finger drags the carousel the animal follows it by this share. */
const DRAG_FOLLOW = 0.6;
/** A button has a hard shadow this far down and right, an outline this thick and corners this round. */
const BUTTON = { shadow: 0.7, line: 0.5, round: 1.6 };
/** The timer bar turns red when this little is left, ms. */
const TIMER_LOW_MS = 5000;
/** The knight in the editor: mm per pixel at most, and how far his feet are below the middle of his sprite. */
const KNIGHT_ZOOM = 1.9;
const KNIGHT_FEET = 13;
/** The colour of a dot of the carousel, by what kind of slide it stands for. */
const DOT_COLOURS = { keep: CREAM, start: CREAM, player: CREAM, wild: GREEN, lab: hex(P.violet) };
/** After locking in the knight drops into the saddle from this high (mm) in this long (ms). */
const MOUNT_UP = { ms: 520, from: 30 };

// ---------------------------------------------------------------- setting up
/**
 * Make what the fitting room keeps: its Graphics, the sprites of the animal on show, the icon sheet. Called
 * once when the scene starts; what is made here lies under everything made later.
 * @param {RoomScene} scene
 * @returns {Room}
 */
export function makeRoom(scene) {
  const g = scene.add.graphics();
  scene.ui.add(g);
  iconTexture(scene);
  const live = makeLive(scene, LIVE_KEY);
  const blank = A.mountTexture(scene, starter('goose'));
  /** The texture each piece starts with. @type {Record<import('./joust-art/rig.js').RigPiece, string>} */
  const textures = {
    lance: A.lanceTexture(scene, P.cream),
    mount: blank,
    live: LIVE_KEY,
    saddle: A.saddleTexture(scene, P.cream, P.cream),
    rider: A.riderTexture(scene, P.cream, P.cream),
    grip: A.gripTexture(scene, P.cream),
  };
  const rigs = Array.from({ length: 3 }, () => {
    const fitting = /** @type {Fitting} */ ({});
    for (const piece of A.RIG_ORDER) {
      fitting[piece] = scene.add
        .image(0, 0, textures[piece], 0)
        .setOrigin(...originOf(piece))
        .setVisible(false);
      scene.ui.add(fitting[piece]);
    }
    return fitting;
  });
  return {
    g,
    fitting: rigs[0],
    rigs,
    beats: {},
    heard: new Set(),
    denied: ui.denied,
    live,
    seenAt: 0,
    labels: {},
    icons: {},
    pictures: {},
    shown: new Set(),
    slides: ui.slide.count,
    coins: 0,
    locked: false,
    timerKey: '',
    timerTotal: 1,
  };
}

// ---------------------------------------------------------------- the pieces every part draws with
/**
 * A word at a place, made on first use and then kept by name. Returns how wide it is, mm.
 * @param {Hud} hud
 * @param {string} name
 * @param {number} x
 * @param {number} y
 * @param {string} text
 * @param {number} size  the height of its letters, mm
 * @param {string} [colour]
 * @param {number} [origin]  0 to start at x, 0.5 to be centred on it, 1 to end there
 */
export function label(hud, name, x, y, text, size, colour = P.cream, origin = 0.5) {
  const { room, scene } = hud;
  /** @type {Word} */
  const w = room.labels[name] || (room.labels[name] = word(scene, scene.ui, 0, 0, ' ', LABEL_BASE, colour));
  room.shown.add(name);
  if (w.ox !== origin) w.setOrigin(origin);
  w.setText(text).setColor(colour);
  // the middle of a line of capitals sits a little above the middle of the line
  w.setVisible(true)
    .setScale(size / LABEL_BASE)
    .setPosition(x, y - size * 0.06);
  return (w.textWidth * size) / LABEL_BASE;
}

/**
 * An icon of the sheet (joust-art/icons.js), its middle at a place, kept by name.
 * @param {Hud} hud
 * @param {string} name
 * @param {string} icon
 * @param {number} x
 * @param {number} y
 * @param {number} size  mm wide and high
 * @param {number} [alpha]
 */
export function icon(hud, name, icon, x, y, size, alpha = 1) {
  const { room, scene } = hud;
  let image = room.icons[name];
  if (!image) {
    image = room.icons[name] = scene.add.image(0, 0, iconTexture(scene), icon);
    scene.ui.add(image);
  }
  room.shown.add(name);
  image.setFrame(icon).setVisible(true).setDisplaySize(size, size).setPosition(x, y).setAlpha(alpha);
}

/**
 * A small animal standing still in a box, kept by name: as large as fits.
 * @param {Hud} hud
 * @param {string} name
 * @param {Genome} genome
 * @param {Rect} box
 */
export function picture(hud, name, genome, box) {
  const { room, scene } = hud;
  let image = room.pictures[name];
  if (!image) {
    image = room.pictures[name] = scene.add.image(0, 0, A.mountTexture(scene, genome), 0);
    image.setOrigin(...originOf('mount'));
    scene.ui.add(image);
  }
  room.shown.add(name);
  const shape = geom(genome);
  const behind = shape.hl + shape.rb + 3;
  const ahead = shape.hx + shape.hr + 3;
  const zoom = Math.min((box.w - 1) / (behind + ahead), (box.h - 1.2) / (shape.top + 2));
  image
    .setTexture(A.mountTexture(scene, genome), 0)
    .setVisible(true)
    .setScale(zoom)
    .setPosition(box.x + box.w / 2 + ((behind - ahead) / 2) * zoom, box.y + box.h - 0.7);
}

/**
 * A chunky button: a flat colour with a dark outline and a hard shadow.
 * @param {Hud} hud
 * @param {Rect} r
 * @param {number} colour
 * @param {number} [inset]  how much smaller than its rectangle it is drawn, on every side
 */
export function button(hud, r, colour, inset = 0.4) {
  const { shadow, line, round } = BUTTON;
  const x = r.x + inset;
  const y = r.y + inset;
  const w = r.w - 2 * inset - shadow;
  const h = r.h - 2 * inset - shadow;
  hud.g.fillStyle(INK, 1).fillRoundedRect(x + shadow, y + shadow, w, h, round);
  hud.g.fillStyle(colour, 1).fillRoundedRect(x, y, w, h, round);
  hud.g.lineStyle(line, INK, 1).strokeRoundedRect(x, y, w, h, round);
}

/** The middle of a button drawn by button(): up and left of the middle of its rectangle, by half the shadow. @param {Rect} r */
export const middle = (r) => ({ x: r.x + r.w / 2 - BUTTON.shadow / 2, y: r.y + r.h / 2 - BUTTON.shadow / 2 });

/**
 * A dashed square: the sign for "it is there, but it does not show".
 * @param {Graphics} g
 * @param {number} x  the middle
 * @param {number} y
 * @param {number} size
 * @param {number} colour
 */
function dashedSquare(g, x, y, size, colour) {
  const dash = size / 5;
  const thick = 0.35;
  const left = x - size / 2;
  const top = y - size / 2;
  g.fillStyle(colour, 0.85);
  for (let i = 0; i < 5; i += 2) {
    g.fillRect(left + i * dash, top, dash, thick);
    g.fillRect(left + i * dash, top + size - thick, dash, thick);
    g.fillRect(left, top + i * dash, thick, dash);
    g.fillRect(left + size - thick, top + i * dash, thick, dash);
  }
}

/** Ease out with a little overshoot, 0..1. @param {number} t */
export const backOut = (t) => 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2;

/**
 * How the thing in the carousel is moved right now: hopping in after a turn (from the side it came from,
 * stretched in the air and squashed on landing), or following a finger. Offsets in mm, scales as factors.
 * @param {number} clock  ms on this phone's clock
 */
function slideMotion(clock) {
  const t = (clock - ui.slide.at) / SLIDE.ms;
  const drag = ui.drag ? ui.drag.dx * DRAG_FOLLOW : 0;
  if (!ui.slide.dir || t < 0 || t >= 1) return { x: drag, y: 0, wide: 1, tall: 1 };
  const stretch = Math.sin(t * 2 * Math.PI) * SLIDE.stretch;
  return {
    x: drag + ui.slide.dir * (1 - backOut(t)) * SLIDE.from,
    y: -Math.sin(t * Math.PI) * SLIDE.hop,
    wide: 1 - stretch,
    tall: 1 + stretch,
  };
}

// ---------------------------------------------------------------- a mounted knight
/**
 * How large a mounted knight with his lance up can be drawn in a box, mm per art pixel, and how far his
 * mount's middle is from the middle of the box so that he stands centred in it.
 * @param {Genome} genome
 * @param {number} width  mm
 * @param {number} height  mm
 * @param {number} [most]  the largest zoom
 */
export function fitRig(genome, width, height, most = MAX_ZOOM) {
  const shape = geom(genome);
  const behind = shape.hl + shape.rb + ROOM_FOR.tail;
  const ahead = shape.hx + shape.hr + ROOM_FOR.face;
  const lanceTop = A.rigOf(genome).lance[1] + (A.LW - A.L_OX) * Math.sin((LANCE_CARRY * Math.PI) / 180) + 2;
  const zoom = Math.min(most, height / Math.max(shape.top + 2, lanceTop), width / (behind + ahead));
  return { zoom, offset: ((behind - ahead) / 2) * zoom };
}

/**
 * Who sits on a mount: colours, gear and look.
 * @typedef {{ color: string, accent: string, gear: string[], look?: import('../shared/joust-types.js').Look }} Knight
 */
/**
 * Show a mounted knight with one of the room's rigs: mount, saddle, knight and lance, his feet on `floor`.
 * Only the first rig has live parts (give it `live`: what the mount is doing); the others show the whole
 * mount as it was painted.
 * @param {Hud} hud
 * @param {number} index  which rig
 * @param {Genome} genome
 * @param {Knight} who
 * @param {{
 *   x: number,
 *   floor: number,
 *   zoom: number,
 *   flip?: boolean,
 *   frame?: number,
 *   drop?: number,
 *   angle?: number,
 *   live?: import('./joust.live.js').LiveStep,
 * }} at  x: the middle of the mount; flip: facing left; drop: how far the knight is above the saddle, mm;
 *   angle: of the lance, degrees above level
 */
export function showRig(hud, index, genome, who, at) {
  const { scene, room } = hud;
  const fitting = room.rigs[index];
  const flip = !!at.flip;
  const dir = flip ? -1 : 1;
  const frame = at.frame ?? 0;
  if (index === 0 && at.live) showLiveMount(scene, fitting, room.live, genome, at.live);
  else {
    fitting.mount.setTexture(A.mountTexture(scene, genome), frame);
    fitting.live.setVisible(false);
  }
  const rig = A.rigOf(genome);
  const bob = A.mountBob(genome, frame) * at.zoom;
  const gear = /** @type {import('../shared/joust-types.js').GearKey[]} */ (who.gear);
  fitting.saddle.setTexture(A.saddleTexture(scene, who.color, who.accent), 0);
  fitting.rider.setTexture(
    A.riderTexture(scene, who.color, who.accent, gear, who.look),
    A.riderFrame('up', 'normal'),
  );
  fitting.lance.setTexture(A.lanceTexture(scene, who.color, gear.includes('banner') ? who.accent : null), 0);
  fitting.grip.setTexture(A.gripTexture(scene, who.color, who.look?.metal || 0), 0);
  const angle = ((at.angle ?? LANCE_CARRY) * Math.PI) / 180;
  for (const piece of A.RIG_ORDER) {
    const image = fitting[piece];
    const [x, y] = rig[piece];
    const held = piece === 'lance' || piece === 'grip';
    const riding = piece === 'mount' || piece === 'live' ? 0 : bob;
    const falling = held || piece === 'rider' ? at.drop || 0 : 0;
    if (piece !== 'live') image.setVisible(true);
    image
      .setFlipX(flip)
      .setOrigin(...originOf(piece, held && flip))
      .setScale(...scaleOf(genome, piece, at.zoom))
      .setRotation(held ? -angle * dir : 0)
      .setPosition(at.x + dir * x * at.zoom, at.floor - y * at.zoom - riding - falling);
  }
}

// ---------------------------------------------------------------- every frame
/**
 * Draw the fitting room for this frame, if this phone is in it: the carousel while I am choosing, the knight
 * mounted and waiting once I have locked in. Returns whether it covers the table.
 * @param {RoomScene} scene
 * @param {Room} room
 * @param {Frame} f
 * @param {View} view
 * @param {JoustPlayer | undefined} me
 * @param {(hud: Hud) => void} [beats]  draws what this phone shows when the fitting room is not open
 */
export function drawRoom(scene, room, f, view, me, beats) {
  const s = f.state;
  const g = room.g.clear();
  room.shown = new Set();
  /** @type {Hud} */
  const hud = { scene, room, f, view, g, clock: Date.now(), me };
  const child = preview(f);
  const mine = s.phase === 'setup' && !!me && !!child;
  for (const rig of room.rigs) for (const image of Object.values(rig)) image.setVisible(false);

  if (mine && ui.active) {
    drawChoosing(hud, me, child);
  } else if (mine && ui.locked) {
    drawWaiting(hud, me, child);
  } else if (s.phase === 'setup' && !s.mounts[f.me]) {
    label(hud, 'spectating', view.dw / 2, view.dh - 20, 'SPECTATING', 3.6);
  }
  const covered = mine && (ui.active || ui.locked);
  if (!covered) beats?.(hud);
  // the sound button, in every phase
  const sound = soundButton(view.dw);
  icon(hud, 'sound', muted() ? 'mute' : 'sound', sound.x + sound.w / 2, sound.y + sound.h / 2, 5.5);
  for (const pool of [room.labels, room.icons, room.pictures]) {
    for (const [name, thing] of Object.entries(pool)) {
      if (!room.shown.has(name)) thing.setVisible(false);
    }
  }
  sounds(room);
  return covered;
}

/**
 * A blip when the carousel turns, a coin when something is bought, a buzz when it costs too much, a fanfare
 * when I lock in.
 * @param {Room} room
 */
function sounds(room) {
  if (ui.slide.count !== room.slides) cue('step');
  if (ui.active && ui.coins < room.coins) cue('buy');
  if (ui.denied !== room.denied) cue('deny');
  if (ui.locked && !room.locked) cue('ride');
  room.denied = ui.denied;
  room.slides = ui.slide.count;
  room.coins = ui.coins;
  room.locked = ui.locked;
}

/**
 * The backdrop: grass with a round patch of darker grass behind the animal, a strip of sand for it to stand
 * on, and a dark board for the controls from `boardY` down.
 * @param {Hud} hud
 * @param {number} floor  the height of the ground
 * @param {number} boardY
 */
function drawBackdrop(hud, floor, boardY) {
  const { g, view } = hud;
  const radius = Math.min(view.dw * 0.46, (floor - 14) * 0.62);
  g.fillStyle(GRASS, 1).fillRect(0, 0, view.dw, view.dh);
  g.fillStyle(GRASS_DARK, 1).fillCircle(view.dw / 2, floor - radius * 0.8, radius);
  g.fillStyle(SAND, 1).fillRoundedRect(view.dw * 0.14, floor - 1.6, view.dw * 0.72, 4, 2);
  g.fillStyle(PLUM, 1).fillRect(0, boardY, view.dw, view.dh - boardY);
  g.fillStyle(INK, 1).fillRect(0, boardY, view.dw, 0.6);
}

/**
 * The time left, as a bar that shrinks: yellow, red at the end.
 * @param {Hud} hud
 * @param {Rect} bar
 */
function drawTimer(hud, bar) {
  const { g, f, room } = hud;
  const left = Math.max(0, f.state.endsAt - f.now);
  const key = `${f.state.round}`;
  if (key !== room.timerKey) {
    room.timerKey = key;
    room.timerTotal = Math.max(1, left);
  }
  const share = Math.min(1, left / room.timerTotal);
  g.fillStyle(INK, 1).fillRoundedRect(bar.x, bar.y, bar.w, bar.h, bar.h / 2);
  if (share > 0) {
    g.fillStyle(left < TIMER_LOW_MS ? ROSE : YELLOW, 1);
    g.fillRoundedRect(
      bar.x + 0.4,
      bar.y + 0.4,
      Math.max(1, (bar.w - 0.8) * share),
      bar.h - 0.8,
      bar.h / 2 - 0.4,
    );
  }
}

/**
 * The fitting room while I am choosing.
 * @param {Hud} hud
 * @param {JoustPlayer} me
 * @param {Genome} child  the mount on the slide the carousel is on
 */
function drawChoosing(hud, me, child) {
  const { view, f } = hud;
  const controls = panel(view.dw, view.dh, ui.tab);
  drawBackdrop(hud, controls.floor, controls.info.y - 1);
  drawTimer(hud, controls.timer);

  if (ui.tab === 'mount') {
    showMount(hud, child, controls);
    drawArrows(hud, controls);
    drawDots(hud, controls, ui.opts.map(slideColour), ui.index);
    label(hud, 'name', controls.name.x, controls.name.y, child.name.toUpperCase(), 4.6);
    if (f.state.round > 1) drawParents(hud, controls);
    drawStats(hud, controls, child);
    drawCarried(hud, controls, child);
  } else {
    showKnight(hud, me, controls);
    if (ui.tab === 'knight') drawKnightParts(hud, controls);
    else drawShop(hud, controls);
  }

  for (const tab of controls.tabs) {
    const on = ui.tab === tab.k;
    button(hud, tab, on ? YELLOW : CREAM);
    const at = middle(tab);
    const size = Math.min(7.5, tab.h - 2.4);
    if (tab.k === 'shop') {
      // the shop tab is also my purse: the bag, and how many coins are in it
      icon(hud, 'tabshop', 'shop', at.x - tab.w * 0.2, at.y, size);
      const width = label(hud, 'coins', at.x + tab.w * 0.36, at.y, `${ui.coins}`, 4.4, P.ink, 1);
      icon(hud, 'coin', 'coin', at.x + tab.w * 0.36 - width - 2.6, at.y, 4.4);
    } else {
      icon(hud, 'tab' + tab.k, tab.k === 'mount' ? 'animal' : tab.k, at.x, at.y, size);
    }
  }
  const lock = controls.lock;
  button(hud, lock, GREEN);
  const at = middle(lock);
  const size = Math.min(6, lock.h * 0.5);
  const width = label(hud, 'lock', at.x + size * 0.6, at.y, 'RIDE!', size, P.white);
  icon(hud, 'lockIcon', 'ride', at.x - width / 2 - size * 0.25, at.y, size * 1.15);
}

/** The colour of the dot of a slide: a player's own colour for their mount. @param {Option} option */
const slideColour = (option) => (option.color ? hex(option.color) : DOT_COLOURS[slideKind(option)]);

/**
 * The two arrows of the carousel.
 * @param {Hud} hud
 * @param {Panel} controls
 */
function drawArrows(hud, controls) {
  for (const [name, r] of /** @type {[string, Rect][]} */ ([
    ['left', controls.prev],
    ['right', controls.next],
  ])) {
    button(hud, r, CREAM);
    const at = middle(r);
    icon(hud, 'arrow' + name, name, at.x, at.y, r.w * 0.62);
  }
}

/**
 * The row of dots under the carousel: one per slide, the one on show larger.
 * @param {Hud} hud
 * @param {Panel} controls
 * @param {number[]} colours  one per slide
 * @param {number} current
 */
function drawDots(hud, controls, colours, current) {
  const { g, view } = hud;
  dotPlaces(view.dw, colours.length).forEach((x, i) => {
    const size = i === current ? 2.4 : 1.5;
    g.fillStyle(INK, 1).fillRect(x - size / 2 - 0.3, controls.dotsY - size / 2 - 0.3, size + 0.6, size + 0.6);
    g.fillStyle(i === current ? YELLOW : colours[i], 1);
    g.fillRect(x - size / 2, controls.dotsY - size / 2, size, size);
  });
}

/**
 * The mount on the slide the carousel is on, alone, large, trotting on the spot with its live parts moving:
 * no knight, no saddle, so that all of what I would ride shows. It hops in when the carousel turns.
 * @param {Hud} hud
 * @param {Genome} child
 * @param {Panel} controls
 */
function showMount(hud, child, controls) {
  const { scene, room, f, view } = hud;
  const shape = geom(child);
  const behind = shape.hl + shape.rb + ROOM_FOR.tail;
  const ahead = shape.hx + shape.hr + ROOM_FOR.face;
  const bodyTop = shape.seatY + ROOM_FOR.back;
  const height = Math.max(shape.top, bodyTop) + 2;
  // as large as fits: between the arrows (a little under them), under the top of the carousel, and with its
  // back under the strip of its parents
  const width = view.dw - 2 * (controls.prev.x + controls.prev.w * (1 - UNDER_ARROW));
  const top = controls.stage.y + 1;
  const stripBottom = f.state.round > 1 ? controls.strip.y + controls.strip.h + 0.5 : top;
  const zoom = Math.min(
    MAX_ZOOM,
    (controls.floor - top) / height,
    (controls.floor - stripBottom) / bodyTop,
    width / (behind + ahead),
  );
  const motion = slideMotion(hud.clock);
  const centreX = view.dw / 2 + ((behind - ahead) / 2) * zoom + motion.x;
  const frame = 1 + Math.floor(((f.now / CYCLE_MS) % 1) * (A.MOUNT_FRAMES - 1));
  const dt = secondsSince(f.now, room.seenAt);
  room.seenAt = f.now;
  const { mount, live } = room.fitting;
  showLiveMount(scene, { mount, live }, room.live, child, { now: f.now, dt, frame, speed: 0 });
  mount.setVisible(true);
  for (const image of [mount, live]) {
    image
      .setFlipX(false)
      .setRotation(0)
      .setScale(zoom * motion.wide, zoom * motion.tall)
      .setPosition(centreX, controls.floor + motion.y);
  }
}

/**
 * Who the parents of the child on show are, small, in the corner of the carousel: my mount, a heart, the
 * partner (with a leaf for a wild animal, a flask for a lab escapee) and whose it is. For "keep": my mount.
 * @param {Hud} hud
 * @param {Panel} controls
 */
function drawParents(hud, controls) {
  const { g, f } = hud;
  const option = ui.opts[ui.index];
  const mine = f.state.mounts[f.me];
  if (!option || !mine) return;
  const strip = controls.strip;
  const side = strip.h;
  /** A box for a parent. @param {number} x @param {number} rim */
  const box = (x, rim) => {
    g.fillStyle(CREAM, 1).fillRoundedRect(x, strip.y, side, side, 1.2);
    g.lineStyle(0.6, rim, 1).strokeRoundedRect(x, strip.y, side, side, 1.2);
    return { x, y: strip.y, w: side, h: side };
  };
  const midY = strip.y + side / 2;
  picture(hud, 'parentMine', mine, box(strip.x, INK));
  if (!option.g) {
    label(hud, 'parentName', strip.x + side + 1.4, midY, 'KEEP', 2.6, P.cream, 0);
    return;
  }
  const gap = strip.w - 2 * side;
  icon(hud, 'parentHeart', 'heart', strip.x + side + gap / 2, midY, gap * 0.8);
  const partnerX = strip.x + side + gap;
  picture(hud, 'parentOther', option.g, box(partnerX, option.color ? hex(option.color) : INK));
  const kind = slideKind(option);
  if (kind === 'wild' || kind === 'lab')
    icon(hud, 'parentKind', kind, partnerX + side - 0.6, strip.y + 0.8, 3.6);
  const whose = kind === 'player' ? option.label : option.g.name;
  label(hud, 'parentName', partnerX + side + 1.4, midY, whose.toUpperCase(), 2.3, option.color || P.cream, 0);
}

/**
 * The six bars of the mount on show: an icon each, a bar, and how it differs from the mount I have now. What
 * it gains is the green end of the bar under an arrow up, what it loses a red stretch under an arrow down.
 * @param {Hud} hud
 * @param {Panel} controls
 * @param {Genome} child
 */
function drawStats(hud, controls, child) {
  const { g, f } = hud;
  const mine = f.state.round > 1 ? f.state.mounts[f.me] : null;
  statChanges(child, mine).forEach((stat, i) => {
    const cell = controls.stats[i];
    const midY = cell.y + cell.h / 2;
    const iconSize = Math.min(4, cell.h - 0.6);
    const arrowSize = 2.8;
    icon(hud, 'stat' + i, stat.key, cell.x + iconSize / 2 + 0.2, midY, iconSize);
    const bar = { x: cell.x + iconSize + 0.9, y: midY - 1.3, w: cell.w - iconSize - arrowSize - 1.8, h: 2.6 };
    const inner = bar.w - 0.8;
    /** A stretch of the bar. @param {number} from @param {number} to @param {number} colour */
    const fill = (from, to, colour) => {
      if (to <= from) return;
      g.fillStyle(colour, 1).fillRect(
        bar.x + 0.4 + inner * from,
        bar.y + 0.4,
        inner * (to - from),
        bar.h - 0.8,
      );
    };
    g.fillStyle(INK, 1).fillRect(bar.x, bar.y, bar.w, bar.h);
    const trend = statTrend(stat);
    const was = stat.was ?? stat.value;
    fill(0, Math.max(0.04, Math.min(stat.value, was)), YELLOW);
    if (trend > 0) fill(was, stat.value, GREEN);
    if (trend < 0) fill(stat.value, was, ROSE);
    if (trend)
      icon(hud, 'trend' + i, trend > 0 ? 'up' : 'down', bar.x + bar.w + arrowSize / 2 + 0.3, midY, arrowSize);
  });
}

/** In the row of hidden traits: the word at its start is this wide, a chip this wide, an icon this large. */
const CHIP = { lead: 13.5, step: 4.7, size: 4.1, icon: 3.3, dot: 2 };

/**
 * What the mount on show carries without showing it: a row of ghostly chips in dashed frames, an icon per
 * hidden feature, coat or part and a dot per hidden colour. That is what it can still give a child.
 * @param {Hud} hud
 * @param {Panel} controls
 * @param {Genome} child
 */
function drawCarried(hud, controls, child) {
  const { g } = hud;
  const row = controls.carries;
  const midY = row.y + row.h / 2;
  const room = Math.floor((row.w - CHIP.lead - 5) / CHIP.step);
  const { chips, more } = carriedChips(child, room);
  if (!chips.length) {
    // a purebred animal: in round 1 that is every one of them, and the row has room for a hint
    const hint = hud.f.state.round > 1 ? 'NOTHING HIDDEN' : 'SWIPE TO PICK YOUR ANIMAL';
    label(hud, 'hidden', row.x + row.w / 2, midY, hint, 2.2, P.lilac);
    return;
  }
  label(hud, 'hidden', row.x + 0.5, midY, 'HIDDEN', 2.2, P.lilac, 0);
  chips.forEach((chip, i) => {
    const x = row.x + CHIP.lead + CHIP.step * (i + 0.5);
    dashedSquare(g, x, midY, CHIP.size, CREAM);
    if (chip.icon) {
      icon(hud, 'chip' + i, chip.icon, x, midY, CHIP.icon, 0.8);
    } else if (chip.colour) {
      g.fillStyle(INK, 1).fillRect(
        x - CHIP.dot / 2 - 0.3,
        midY - CHIP.dot / 2 - 0.3,
        CHIP.dot + 0.6,
        CHIP.dot + 0.6,
      );
      g.fillStyle(hex(chip.colour), 1).fillRect(x - CHIP.dot / 2, midY - CHIP.dot / 2, CHIP.dot, CHIP.dot);
    }
  });
  if (more)
    label(
      hud,
      'hiddenMore',
      row.x + CHIP.lead + CHIP.step * chips.length + 0.6,
      midY,
      `+${more}`,
      2.4,
      P.lilac,
      0,
    );
}

/**
 * My knight, large, in the carousel: on the knight tab the arrows give the part being edited its next shape,
 * in the shop he wears what I have bought.
 * @param {Hud} hud
 * @param {JoustPlayer} me
 * @param {Panel} controls
 */
function showKnight(hud, me, controls) {
  const { scene, room, f, view } = hud;
  const accent = accentFor(me, f.state);
  const zoom = Math.min(KNIGHT_ZOOM, (controls.floor - controls.stage.y - 1) / 34);
  const motion = ui.tab === 'knight' ? slideMotion(hud.clock) : { x: 0, y: 0, wide: 1, tall: 1 };
  room.fitting.rider
    .setTexture(A.riderTexture(scene, me.color, accent, ui.gear, ui.look), A.riderFrame('up', 'normal'))
    .setVisible(true)
    .setFlipX(false)
    .setRotation(0)
    .setScale(zoom * motion.wide, zoom * motion.tall)
    // he does not slide in: it is the same knight in another helmet
    .setPosition(view.dw / 2, controls.floor - KNIGHT_FEET * zoom + motion.y);
}

/**
 * The knight tab: a button per part of the look; the one being edited is lit, and its shapes are the slides
 * of the carousel.
 * @param {Hud} hud
 * @param {Panel} controls
 */
function drawKnightParts(hud, controls) {
  const part = LOOK_KEYS[ui.part];
  const shapes = LOOK[part];
  drawArrows(hud, controls);
  drawDots(
    hud,
    controls,
    shapes.map(() => CREAM),
    ui.look[part],
  );
  label(hud, 'name', controls.name.x, controls.name.y, shapes[ui.look[part]].toUpperCase(), 4);
  LOOK_KEYS.forEach((key, i) => {
    const cell = controls.parts[i];
    button(hud, cell, i === ui.part ? YELLOW : CREAM, 0.3);
    const at = middle(cell);
    icon(hud, 'part' + i, 'l_' + key, at.x, at.y, Math.min(cell.w - 2.4, cell.h - 2.4, 7));
  });
}

/** A shop card this wide (mm) has room for icon, coin and price at full size. */
const SHOP_CARD_WIDTH = 19.5;

/**
 * The shop: a card per piece of gear with its picture and its price in coins. What I own is green and
 * ticked, what I cannot pay for is dull. The card I tapped is lit and says above what the thing does; a second
 * tap buys it.
 * @param {Hud} hud
 * @param {Panel} controls
 */
function drawShop(hud, controls) {
  const looking = ui.item ? GEAR[ui.item] : null;
  const owns = !!ui.item && ui.gear.includes(ui.item);
  label(hud, 'name', controls.name.x, controls.name.y, (looking?.name || 'SHOP').toUpperCase(), 4);
  let advice = 'TAP A THING TO LOOK AT IT';
  if (looking && ui.item) {
    if (owns) advice = `${looking.blurb}: YOURS`;
    else if (canBuy(ui.coins, ui.gear, ui.item)) advice = `${looking.blurb}: TAP AGAIN TO BUY`;
    else advice = `${looking.blurb}: TOO DEAR`;
  }
  label(hud, 'advice', controls.name.x, controls.dotsY - 0.4, advice.toUpperCase(), 2.1, P.ink);
  controls.shop.forEach((card) => {
    const item = GEAR[card.k];
    const owned = ui.gear.includes(card.k);
    const affordable = canBuy(ui.coins, ui.gear, card.k);
    let colour = DULL;
    if (owned) colour = GREEN;
    else if (ui.item === card.k) colour = YELLOW;
    else if (affordable) colour = CREAM;
    button(hud, card, colour);
    const at = middle(card);
    // on a narrow phone the card is narrow: icon, coin and price shrink together
    const fit = Math.min(1, card.w / SHOP_CARD_WIDTH);
    const size = Math.min(6.4, card.h - 2.6) * fit;
    icon(
      hud,
      'gear' + card.k,
      'g_' + card.k,
      card.x + 1.4 + size / 2,
      at.y,
      size,
      owned || affordable ? 1 : 0.6,
    );
    const right = card.x + card.w - BUTTON.shadow - 1.6;
    if (owned) {
      icon(hud, 'own' + card.k, 'check', right - 2.4, at.y, 4.6);
    } else {
      const width = label(hud, 'cost' + card.k, right, at.y, `${item.cost}`, 4.4 * fit, P.ink, 1);
      icon(hud, 'coin' + card.k, 'coin', right - width - 2.5 * fit, at.y, 4.2 * fit);
    }
  });
}

/**
 * Locked in: my knight on the mount he is about to ride, lance up, the animal stamping, until the others are
 * ready too. He drops into the saddle the moment I lock in. Below, who is ready: a square per player.
 * @param {Hud} hud
 * @param {JoustPlayer} me
 * @param {Genome} child
 */
function drawWaiting(hud, me, child) {
  const { room, f, view, g } = hud;
  const s = f.state;
  const controls = panel(view.dw, view.dh, 'mount');
  const floor = Math.min(controls.floor + 6, view.dh * 0.62);
  drawBackdrop(hud, floor, floor + 9);
  drawTimer(hud, controls.timer);

  // the whole rig, as large as fits with the lance up
  const fit = fitRig(child, view.dw - 6, floor - controls.stage.y - 1);
  const frame = 1 + Math.floor(((f.now / STAMP_CYCLE_MS) % 1) * (A.MOUNT_FRAMES - 1));
  const dt = secondsSince(f.now, room.seenAt);
  room.seenAt = f.now;
  // the knight comes down into the saddle and lands with a bump
  const since = ui.lockedAt ? (hud.clock - ui.lockedAt) / MOUNT_UP.ms : 1;
  const who = { color: me.color, accent: accentFor(me, s), gear: ui.gear, look: ui.look };
  showRig(hud, 0, child, who, {
    x: view.dw / 2 + fit.offset,
    floor,
    zoom: fit.zoom,
    frame,
    drop: since < 1 ? (1 - backOut(Math.max(0, since))) * MOUNT_UP.from : 0,
    live: { now: f.now, dt, frame, speed: 0, running: true },
  });

  label(hud, 'ready', view.dw / 2, floor + 16, 'READY!', 6.5, P.yellow);
  const width = label(
    hud,
    'waiting',
    view.dw / 2 + 2.4,
    floor + 23.5,
    'WAITING FOR THE OTHERS',
    2.3,
    P.cream,
  );
  icon(hud, 'waitIcon', 'wait', view.dw / 2 + 2.4 - width / 2 - 2.6, floor + 23.5, 3.8);
  // who is ready
  const ready = new Set(s.lanes.flatMap((lane) => [lane.la ? lane.a : null, lane.lb ? lane.b : null]));
  const riders = s.players.filter((p) => s.mounts[p.id]);
  const step = Math.min(7, (view.dw - 6) / Math.max(1, riders.length));
  riders.forEach((player, i) => {
    const x = view.dw / 2 + (i - (riders.length - 1) / 2) * step;
    const y = floor + 31;
    const size = Math.min(5, step - 1.2);
    g.fillStyle(INK, 1).fillRect(x - size / 2 - 0.4, y - size / 2 - 0.4, size + 0.8, size + 0.8);
    g.fillStyle(hex(player.color), ready.has(player.id) ? 1 : 0.35).fillRect(
      x - size / 2,
      y - size / 2,
      size,
      size,
    );
    if (ready.has(player.id)) icon(hud, 'ready' + i, 'check', x, y, size * 0.9);
  });
}
