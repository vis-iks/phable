// @ts-check
// Tiny Joust, client side without Phaser: this phone's fitting room (a carousel of the animals to start on,
// later of the partners to breed with, plus the knight editor and the shop) and the duel playback, so the
// Phaser stage and the Canvas fallback draw exactly the same thing from the same closed form.
//
// Everything here is plain data and arithmetic: where things are (panel), what a touch is on (hit), what a
// swipe does (swipeStep), what the bars and the hidden traits show. The drawing is in joust.stage.js.
import {
  options,
  carriedBy,
  canBuy,
  cleanLook,
  bars,
  bionic,
  GEAR_KEYS,
  LOOK,
  LOOK_KEYS,
  kitOf,
  trackX,
  runX,
  runV,
  hopY,
  couchAt,
  strikeOf,
  TRACK,
  LANCE,
  BODY,
  SHOULDER,
  PX,
  COUCH,
  FLIGHT,
  QUINTAIN,
  PRESS_WINDOWS,
  MAX_HOLD_EVENTS,
} from '../shared/joust-model.js';

/** @typedef {import('../shared/joust-types.js').Genome} Genome */
/** @typedef {import('../shared/joust-types.js').Duel} Duel */
/** @typedef {import('../shared/joust-types.js').Side} Side */
/** @typedef {import('../shared/joust-types.js').Pose} Pose */
/** @typedef {import('../shared/joust-types.js').Option} Option */
/** @typedef {import('../shared/joust-types.js').GearKey} GearKey */
/** @typedef {import('../shared/joust-types.js').Rect} Rect */
/** @typedef {import('../shared/joust-types.js').Panel} Panel */
/** @typedef {import('../shared/joust-types.js').Tab} Tab */
/** @typedef {import('../shared/joust-types.js').Hit} Hit */
/** @typedef {import('../shared/joust-types.js').StatChange} StatChange */
/** @typedef {import('../shared/joust-types.js').CarriedChip} CarriedChip */
/** @typedef {import('../shared/joust-types.js').View} View */
/** @typedef {import('../shared/joust-types.js').Frame} Frame */
/** @typedef {import('../shared/joust-types.js').JoustInput} JoustInput */
/** @typedef {import('../shared/joust-types.js').HoldEvent} HoldEvent */
/** @typedef {import('../shared/joust-types.js').StrikeQuality} StrikeQuality */

/**
 * What this phone is doing in the fitting room.
 * @type {{
 *   sel: string | null,
 *   index: number,
 *   asked: string | null,
 *   view: View | null,
 *   active: boolean,
 *   locked: boolean,
 *   lockedAt: number,
 *   round: number,
 *   opts: Option[],
 *   coins: number,
 *   gear: GearKey[],
 *   tab: Tab,
 *   part: number,
 *   item: GearKey | null,
 *   drag: { x0: number, dx: number, at: number } | null,
 *   slide: { dir: number, at: number, count: number },
 *   look: import('../shared/joust-types.js').Look,
 *   phase: string,
 *   skew: number,
 *   fingers: Set<number>,
 *   duel: { t0: number, meet: number, side: Side, decided: boolean } | null,
 *   hold: { key: number, events: HoldEvent[] },
 *   skipped: boolean,
 *   again: boolean,
 *   onMute: (() => void) | null,
 *   denied: number,
 * }}
 */
export const ui = {
  sel: null, // the key of the slide the carousel is on: my pick
  index: 0, // which slide that is
  asked: null, // the pick the server was last told about
  view: null, // this phone's slice of the table
  active: false, // the fitting room is open
  locked: false, // I pressed RIDE
  lockedAt: 0, // when, ms on this phone's clock
  round: -1, // the round the fields above belong to
  opts: [], // the slides: what I can pick
  coins: 0,
  gear: [],
  tab: 'mount', // which of the three tabs is showing
  part: 0, // the part of the knight the arrows change, an index into LOOK_KEYS
  item: null, // the piece of gear I am looking at in the shop
  drag: null, // a finger on the carousel: where it came down, how far it has moved, when
  slide: { dir: 0, at: 0, count: 0 }, // the last turn of the carousel, for the hop-in and the blip
  look: cleanLook(),
  phase: '', // the phase of the game, as last seen
  skew: 0, // the server clock minus this phone's clock, ms
  fingers: new Set(), // the fingers that are on the screen right now
  duel: null, // my duel while it is being ridden: when it started, when the knights meet, my side
  hold: { key: 0, events: [] }, // my touches during that duel, on the server clock
  skipped: false, // I tapped the how-to away
  again: false, // I asked for another game
  onMute: null, // what a tap on the sound button does (the stage sets it)
  denied: 0, // how often I tried to buy what I cannot afford
};

/** Where the look of my knight is kept between games. */
const STORE = 'pt_knight';

/** My knight from last time, if this phone remembers one. */
function storedLook() {
  try {
    return cleanLook(JSON.parse(localStorage.getItem(STORE) || '{}'));
  } catch {
    return cleanLook();
  }
}

// ------------------------------------------------------------------ the fitting room: where things are
// Layout of the fitting room, in mm of this phone's own screen. From the top: my name (the stage draws it),
// the timer bar, the carousel with one big animal, what the tab on show adds below it (bars and hidden traits,
// knight parts, or the shop), the three tabs and the ride button.
/** The gap at the edges of the screen, and between rows of controls. */
const MARGIN = 2;
const GAP = 1.5;
/** The carousel starts here, below the name pill and the timer bar. */
const STAGE_TOP = 13;
const TIMER = { y: 10.4, height: 1.8 };
/** The ride button and the tabs are this share of the screen high, within these bounds (mm). */
const LOCK_HEIGHT = { share: 0.115, least: 10, most: 13 };
const TAB_HEIGHT = { share: 0.095, least: 8.5, most: 11 };
/** The arrows of the carousel are this share of the screen wide, within these bounds. */
const ARROW_SIZE = { share: 0.17, least: 9, most: 12 };
/** Mount tab: two rows of three bars, then the row of hidden traits. */
const STAT_COLUMNS = 3;
const STAT_ROW = 4.6;
const CARRIES_ROW = 5.2;
/** Knight tab: a row of part buttons this high. */
const PART_ROW = 10;
/** Shop tab: two rows of three cards this high. */
const SHOP_COLUMNS = 3;
const SHOP_ROW = 9.5;
/** Under the animal: its name this far above the bottom of the carousel, the dots this far. */
const NAME_RISE = 6.2;
const DOTS_RISE = 1.6;
/** The ground the animal stands on is this far above the bottom of the carousel. */
const FLOOR_RISE = 10.5;
/** The strip with the two parents, in the top left corner of the carousel. */
const STRIP = { width: 24, height: 8.5 };

/** @param {number} v @param {number} lo @param {number} hi */
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
/** A length that is a share of the screen, within bounds. @param {number} of @param {{ share: number, least: number, most: number }} rule */
const sized = (of, rule) => clamp(of * rule.share, rule.least, rule.most);

/** The three tabs, left to right. @type {Tab[]} */
export const TABS = ['mount', 'knight', 'shop'];

/**
 * A grid of equal cells filling a rectangle's width, row by row.
 * @param {number} x @param {number} y @param {number} width @param {number} columns @param {number} rowHeight @param {number} count
 * @returns {Rect[]}
 */
function grid(x, y, width, columns, rowHeight, count) {
  const cellWidth = width / columns;
  return Array.from({ length: count }, (_, i) => ({
    x: x + (i % columns) * cellWidth,
    y: y + Math.floor(i / columns) * rowHeight,
    w: cellWidth,
    h: rowHeight,
  }));
}

/**
 * Where everything in the fitting room is, for a screen of dw by dh mm and the tab on show.
 * @param {number} dw  screen width
 * @param {number} dh  screen height
 * @param {Tab} [tab]
 * @returns {Panel}
 */
export function panel(dw, dh, tab = 'mount') {
  const x = MARGIN;
  const width = dw - 2 * MARGIN;
  const lockHeight = sized(dh, LOCK_HEIGHT);
  const lock = { x, y: dh - MARGIN - lockHeight, w: width, h: lockHeight };
  const tabHeight = sized(dh, TAB_HEIGHT);
  const tabs = grid(x, lock.y - GAP - tabHeight, width, TABS.length, tabHeight, TABS.length).map((r, i) => ({
    ...r,
    k: TABS[i],
  }));

  // what the tab adds between the carousel and the tabs
  const statRows = Math.ceil(6 / STAT_COLUMNS);
  const heights = {
    mount: statRows * STAT_ROW + CARRIES_ROW,
    knight: PART_ROW,
    shop: Math.ceil(GEAR_KEYS.length / SHOP_COLUMNS) * SHOP_ROW,
  };
  const info = { x, y: tabs[0].y - GAP - heights[tab], w: width, h: heights[tab] };
  const stage = { x: 0, y: STAGE_TOP, w: dw, h: info.y - GAP - STAGE_TOP };
  const arrow = sized(dw, ARROW_SIZE);
  const arrowY = stage.y + (stage.h - FLOOR_RISE) / 2 - arrow / 2 + 2;
  const stageBottom = stage.y + stage.h;
  return {
    timer: { x, y: TIMER.y, w: width, h: TIMER.height },
    stage,
    floor: stageBottom - FLOOR_RISE,
    prev: { x, y: arrowY, w: arrow, h: arrow },
    next: { x: dw - MARGIN - arrow, y: arrowY, w: arrow, h: arrow },
    strip: { x, y: stage.y + 0.5, w: STRIP.width, h: STRIP.height },
    name: { x: dw / 2, y: stageBottom - NAME_RISE },
    dotsY: stageBottom - DOTS_RISE,
    info,
    stats: tab === 'mount' ? grid(x, info.y, width, STAT_COLUMNS, STAT_ROW, 6) : [],
    carries: { x, y: info.y + statRows * STAT_ROW + 0.4, w: width, h: CARRIES_ROW - 0.4 },
    parts: tab === 'knight' ? grid(x, info.y, width, LOOK_KEYS.length, PART_ROW, LOOK_KEYS.length) : [],
    shop:
      tab === 'shop'
        ? grid(x, info.y, width, SHOP_COLUMNS, SHOP_ROW, GEAR_KEYS.length).map((r, i) => ({
            ...r,
            k: GEAR_KEYS[i],
          }))
        : [],
    tabs,
    lock,
  };
}

/** The dots under the animal are at most this far apart, and all of them fit in this share of the screen. */
const DOT_STEP = 3.2;
const DOTS_SHARE = 0.7;

/**
 * Where the dots of the carousel are: the x of each, in a centred row.
 * @param {number} dw  screen width
 * @param {number} count  how many slides
 * @returns {number[]}
 */
export function dotPlaces(dw, count) {
  const step = Math.min(DOT_STEP, (dw * DOTS_SHARE) / Math.max(1, count));
  return Array.from({ length: count }, (_, i) => dw / 2 + (i - (count - 1) / 2) * step);
}

/** Whether a point is in a rectangle, or within `pad` of it. @param {Rect} r @param {number} x @param {number} y @param {number} [pad] */
const inside = (r, x, y, pad = 0) =>
  x >= r.x - pad && x <= r.x + r.w + pad && y >= r.y - pad && y <= r.y + r.h + pad;

/** A finger is fatter than an arrow: a touch this close to one still counts. */
const ARROW_PAD = 2;

/**
 * What a touch at (x, y) is on: a tab, an arrow of the carousel, a knight part, a piece of gear, the ride
 * button, or the carousel itself (the start of a swipe). Null for nothing. The shop has no arrows.
 * @param {Panel} controls
 * @param {Tab} tab
 * @param {number} x
 * @param {number} y
 * @returns {Hit | null}
 */
export function hit(controls, tab, x, y) {
  const onTab = controls.tabs.find((r) => inside(r, x, y));
  if (onTab) return { kind: 'tab', k: onTab.k };
  if (inside(controls.lock, x, y)) return { kind: 'lock' };
  const part = controls.parts.findIndex((r) => inside(r, x, y));
  if (part >= 0) return { kind: 'part', i: part };
  const item = controls.shop.find((r) => inside(r, x, y));
  if (item) return { kind: 'gear', k: item.k };
  if (tab !== 'shop') {
    if (inside(controls.prev, x, y, ARROW_PAD)) return { kind: 'prev' };
    if (inside(controls.next, x, y, ARROW_PAD)) return { kind: 'next' };
  }
  if (inside(controls.stage, x, y)) return { kind: 'stage' };
  return null;
}

/**
 * A swipe turns the carousel when the finger has gone this far (mm), or less far but fast: at least `flick`
 * mm within `flickMs`.
 */
export const SWIPE = { far: 8, flick: 3, flickMs: 300 };

/**
 * Which way a swipe turns the carousel: 1 for the next slide (a swipe to the left), -1 for the one before,
 * 0 when the finger only rested or wobbled.
 * @param {number} dx  how far the finger moved, mm, right is positive
 * @param {number} ms  how long it was down
 */
export function swipeStep(dx, ms) {
  const far = Math.abs(dx) >= SWIPE.far;
  const flicked = Math.abs(dx) >= SWIPE.flick && ms <= SWIPE.flickMs;
  if (!far && !flicked) return 0;
  return dx < 0 ? 1 : -1;
}

/**
 * The slide `dir` steps on from slide `index` of `count`: the carousel goes round.
 * @param {number} index
 * @param {number} dir
 * @param {number} count
 */
export const wrapIndex = (index, dir, count) => (count > 0 ? (((index + dir) % count) + count) % count : 0);

// ------------------------------------------------------------------ the fitting room: what it shows
/**
 * What kind of slide an option is: keeping my mount, another player's mount, a wild animal or a lab escapee.
 * In round 1 every slide is a starting animal.
 * @param {Option} option
 * @returns {'keep' | 'player' | 'wild' | 'lab' | 'start'}
 */
export function slideKind(option) {
  if (!option.g) return 'keep';
  if (option.key.startsWith('p')) return 'player';
  if (option.key.startsWith('w')) return bionic(option.g) > 0 ? 'lab' : 'wild';
  return 'start';
}

/** The icon of each of the six bars, in the order bars() has them. */
export const STAT_ICONS = ['speed', 'height', 'weight', 'grip', 'weapons', 'hop'];

/**
 * The six bars of a mount, each with what my mount has now (null when there is nothing to compare with).
 * @param {Genome} shown
 * @param {Genome | null} [mine]
 * @returns {StatChange[]}
 */
export function statChanges(shown, mine = null) {
  const now = mine ? bars(mine) : null;
  return bars(shown).map(([, value], i) => ({ key: STAT_ICONS[i], value, was: now ? now[i][1] : null }));
}

/** A bar counts as changed when it moved by more than this. */
export const STAT_CHANGE = 0.02;

/**
 * Which way a bar moved against my mount: 1 up, -1 down, 0 the same or nothing to compare with.
 * @param {StatChange} stat
 */
export function statTrend(stat) {
  if (stat.was === null || Math.abs(stat.value - stat.was) <= STAT_CHANGE) return 0;
  return stat.value > stat.was ? 1 : -1;
}

/** The icon of a hidden part: every coat has its own, the other parts one per kind of part. */
const COAT_ICONS = ['plain', 'belly', 'spots', 'patch', 'stripe', 'band', 'bare'];

/**
 * What a mount carries without showing it, as chips for the fitting room: an icon per hidden feature, coat
 * and part, a dot per hidden colour, features first. At most `room` of them; `more` counts the rest. A
 * purebred animal carries nothing.
 * @param {Genome} genome
 * @param {number} [room]
 * @returns {{ chips: CarriedChip[], more: number }}
 */
export function carriedChips(genome, room = Infinity) {
  /** @type {CarriedChip[]} */
  const all = carriedBy(genome).map((trait) => {
    if (trait.kind === 'colour') return { colour: trait.colour, label: trait.label };
    const coat = trait.key === 'coat' && COAT_ICONS.includes(String(trait.value));
    return { icon: coat ? String(trait.value) : trait.key, label: trait.label };
  });
  // colours are small: they come after everything with an icon
  const sorted = [...all.filter((chip) => chip.icon), ...all.filter((chip) => !chip.icon)];
  const chips = sorted.slice(0, Math.max(0, room));
  return { chips, more: sorted.length - chips.length };
}

/**
 * Called every frame: what can I pick, and did a new round start? Also tells the server which slide the
 * carousel is on when it does not know yet, so that what I see when I press RIDE is what I ride.
 * @param {Frame} f
 */
export function sync(f) {
  const s = f.state;
  const view = f.surface?.view || null;
  ui.view = view;
  const playing = !!s.mounts?.[f.me];
  const send = f.client?.sendInput?.bind(f.client);
  ui.look = cleanLook(s.looks?.[f.me]);
  ui.phase = s.phase;
  ui.skew = f.now - Date.now();
  if (s.phase !== 'howto') ui.skipped = false;
  if (s.phase !== 'done') ui.again = false;
  syncDuel(f, send);
  if (s.phase === 'setup' && ui.round !== s.round) {
    ui.round = s.round;
    ui.locked = false;
    ui.sel = null;
    ui.asked = null;
    ui.index = 0;
    ui.tab = 'mount';
    ui.item = null;
    ui.drag = null;
    if (s.round === 1 && playing && send) {
      // bring my knight from last time
      const mine = storedLook();
      for (const k of LOOK_KEYS) {
        if (mine[k] !== ui.look[k]) send({ k: 'r', ph: `${k}:${mine[k]}` });
      }
    }
  }
  const choosing = !!view && s.phase === 'setup' && playing;
  // a phone that joins the round again finds out here that it had locked in
  if (choosing && s.lanes.some((lane) => (lane.a === f.me && lane.la) || (lane.b === f.me && lane.lb))) {
    ui.locked = true;
  }
  ui.active = choosing && !ui.locked;
  ui.coins = s.coins?.[f.me] || 0;
  ui.gear = s.gear?.[f.me] || [];
  ui.opts = choosing ? options(s, f.me) : [];
  if (!ui.opts.length) return;
  // the carousel stays on my pick; at the start of a round that is the pick the server has, or the first slide
  const picked = s.picks?.[f.me];
  let index = ui.opts.findIndex((o) => o.key === ui.sel);
  if (index < 0)
    index = Math.max(
      0,
      ui.opts.findIndex((o) => o.key === picked),
    );
  ui.index = index;
  ui.sel = ui.opts[index].key;
  if (ui.active && send && picked !== ui.sel && ui.asked !== ui.sel) {
    ui.asked = ui.sel;
    send({ k: 'b', ph: ui.sel });
  }
}

/**
 * My duel, if one is being ridden: when a new one starts my touches start over, and a finger that is
 * already on the screen counts as coming down now.
 * @param {Frame} f
 * @param {((message: JoustInput) => void) | undefined} send
 */
function syncDuel(f, send) {
  const s = f.state;
  const lane = s.phase === 'charge' ? s.lanes.find((l) => l.a === f.me || l.b === f.me) : null;
  const duel = lane?.duel;
  if (!lane || !duel) {
    ui.duel = null;
    return;
  }
  ui.duel = {
    t0: duel.t0,
    meet: duel.t0 + duel.impactT * 1000,
    side: lane.a === f.me ? 'a' : 'b',
    decided: !!duel.outcome,
  };
  if (ui.hold.key === duel.t0) return;
  ui.hold = { key: duel.t0, events: [] };
  if (ui.fingers.size && send) {
    const t = Math.round(f.now);
    ui.hold.events.push([t, 1]);
    send({ k: 'h', down: true, t });
  }
}

/**
 * The mount I will ride if nothing changes: the child on the slide the carousel is on, or the mount I have.
 * @param {Frame} f
 * @returns {Genome | undefined}
 */
export const preview = (f) => ui.opts[ui.index]?.child || f.state.mounts?.[f.me];

/** The one-line instruction the client shows for this game. */
export const hint = 'Swipe to pick a partner for your mount, dress your knight, then RIDE';

/**
 * Turn the carousel one slide on (dir 1) or back (-1). On the mount tab that picks another animal or
 * partner; on the knight tab it gives the part being edited its next shape. Returns the message for the
 * server, or null when there is nothing to turn.
 * @param {number} dir
 * @param {number} now  ms on this phone's clock
 * @returns {JoustInput | null}
 */
function turn(dir, now) {
  if (ui.tab === 'shop') return null;
  ui.slide = { dir, at: now, count: ui.slide.count + 1 };
  if (ui.tab === 'knight') {
    const part = LOOK_KEYS[ui.part];
    const next = wrapIndex(ui.look[part], dir, LOOK[part].length);
    try {
      localStorage.setItem(STORE, JSON.stringify({ ...ui.look, [part]: next }));
    } catch {
      /* private mode: it just will not be remembered */
    }
    return { k: 'r', ph: `${part}:${next}` };
  }
  if (!ui.opts.length) return null;
  ui.index = wrapIndex(ui.index, dir, ui.opts.length);
  ui.sel = ui.opts[ui.index].key;
  ui.asked = ui.sel;
  return { k: 'b', ph: ui.sel };
}

/**
 * A touch in the fitting room: a finger coming down, moving or lifting. Buttons answer when the finger comes
 * down; a finger that comes down on the carousel and moves sideways is a swipe, and turns it when it lifts.
 * Returns the message to send to the server, or null when the touch only changed something on this phone (or
 * hit nothing).
 *
 * Outside the fitting room: during the charge a finger anywhere on the phone lowers the lance for as long as
 * it stays (see holdTouch), a tap puts the how-to away or asks for another game after the ceremony, and the
 * sound button in the corner always answers.
 * @param {{ type: string, id?: number, lx?: number, ly?: number, t?: number }} e  a pointer event; (lx, ly)
 *   is in this phone's screen mm, id says which finger, t the time in ms (now, when left out)
 * @returns {JoustInput | null}
 */
export function pointer(e) {
  const now = e.t ?? Date.now();
  if (ui.view && e.lx !== undefined && e.ly !== undefined) {
    // the sound button answers in every phase, and a touch on it is nothing else
    if (inside(soundButton(ui.view.dw), e.lx, e.ly, 1)) {
      if (e.type === 'down') ui.onMute?.();
      return null;
    }
  }
  const finger = e.id ?? 0;
  if (e.type === 'down') ui.fingers.add(finger);
  else if (e.type === 'up') ui.fingers.delete(finger);
  if (ui.phase === 'howto' || ui.phase === 'done') return tapAway(e.type);
  if (ui.phase === 'charge') return holdTouch(e.type, now + ui.skew);
  if (!ui.active || !ui.view || e.lx === undefined || e.ly === undefined) return null;
  if (e.type === 'move') {
    if (ui.drag) ui.drag.dx = e.lx - ui.drag.x0;
    return null;
  }
  if (e.type === 'up') {
    if (!ui.drag) return null;
    const dir = swipeStep(e.lx - ui.drag.x0, now - ui.drag.at);
    ui.drag = null;
    return dir ? turn(dir, now) : null;
  }
  if (e.type !== 'down') return null;

  const touched = hit(panel(ui.view.dw, ui.view.dh, ui.tab), ui.tab, e.lx, e.ly);
  if (!touched) return null;
  if (touched.kind === 'tab') {
    ui.tab = touched.k;
    ui.drag = null;
    return null;
  }
  if (touched.kind === 'prev' || touched.kind === 'next') return turn(touched.kind === 'next' ? 1 : -1, now);
  if (touched.kind === 'part') {
    // the first tap picks the part for the arrows, a tap on the part already picked gives it its next shape
    if (ui.part === touched.i) return turn(1, now);
    ui.part = touched.i;
    return null;
  }
  if (touched.kind === 'gear') {
    // there are no refunds: the first tap shows what the thing is, a second one buys it
    if (ui.item !== touched.k) {
      ui.item = touched.k;
      return null;
    }
    if (canBuy(ui.coins, ui.gear, touched.k)) return { k: 'g', ph: touched.k };
    if (!ui.gear.includes(touched.k)) ui.denied++;
    return null;
  }
  if (touched.kind === 'lock') {
    ui.locked = true;
    ui.lockedAt = now;
    ui.active = false;
    ui.drag = null;
    return { k: 'l' };
  }
  ui.drag = { x0: e.lx, dx: 0, at: now };
  return null;
}

// ------------------------------------------------------------------ outside the fitting room
/**
 * Where the sound button is: in the top right corner, left of the room owner's menu button.
 * @param {number} dw  screen width, mm
 * @returns {Rect}
 */
export const soundButton = (dw) => ({ x: dw - 17.5, y: 1.2, w: 8, h: 7.6 });

/**
 * A tap during the how-to (skip it) or the ceremony (another game). Once is enough.
 * @param {string} type
 * @returns {JoustInput | null}
 */
function tapAway(type) {
  if (type !== 'down') return null;
  if (ui.phase === 'howto' && !ui.skipped) {
    ui.skipped = true;
    return { k: 's' };
  }
  if (ui.phase === 'done' && !ui.again) {
    ui.again = true;
    return { k: 'a' };
  }
  return null;
}

/**
 * A finger during the charge. The first one to come down lowers the lance, the last one to lift raises it.
 * The touch is kept here with its time on the server clock, so that my own lance answers at once, and the
 * server is told the same time.
 * @param {string} type
 * @param {number} at  ms on the server clock
 * @returns {JoustInput | null}
 */
function holdTouch(type, at) {
  if (!ui.duel || ui.duel.decided || (type !== 'down' && type !== 'up')) return null;
  const events = ui.hold.events;
  const down = type === 'down';
  const held = events.length > 0 && events[events.length - 1][1] === 1;
  // a second finger changes nothing, and neither does one of two fingers lifting
  if (down === held || (!down && ui.fingers.size > 0) || events.length >= MAX_HOLD_EVENTS) return null;
  const t = Math.round(at);
  events.push([t, down ? 1 : 0]);
  return down ? { k: 'h', down: true, t } : { k: 'h', up: true, t };
}

// ------------------------------------------------------------------ the timing cue
/** The cue closes over this many ms before the knights meet. */
export const CUE_MS = 1800;

/**
 * What the timing cue on my phone shows at server time `now`: a ring that closes as the knights close in,
 * and the bands it has to be in when I press. Everything is a share of the cue's size, 1 at the rim and 0 at
 * the middle, and the same for every mount: the cue follows the time to the meet, not the speed.
 * - ring: where the closing ring is
 * - good, perfect: the bands [outer, inner]; pressing while the ring is inside one gives that strike
 * - zone: where the ring is now: 'wait' (too early), 'good', 'perfect' or 'late'
 * - left: ms until the knights meet
 * @param {number} now  ms
 * @param {number} meet  ms
 */
export function cueOf(now, meet) {
  const left = meet - now;
  /** @param {number} ms */
  const share = (ms) => Math.max(0, Math.min(1, ms / CUE_MS));
  const { good, perfect } = PRESS_WINDOWS;
  /** @type {'wait' | 'good' | 'perfect' | 'late'} */
  let zone = 'late';
  if (left > good[0]) zone = 'wait';
  else if (left > good[1]) zone = 'good';
  else if (left >= perfect[1]) zone = 'perfect';
  return {
    left,
    ring: share(left),
    good: [share(good[0]), share(good[1])],
    perfect: [share(perfect[0]), share(perfect[1])],
    zone,
  };
}

/**
 * The strike my touches so far would give if nothing changes until the knights meet. Null when there is no
 * duel of mine being ridden.
 * @returns {StrikeQuality | null}
 */
export const expectedStrike = () => (ui.duel ? strikeOf(ui.hold.events, ui.duel.meet).q : null);

// ------------------------------------------------------------------ the table: lanes and scale
/** The track starts this many mm in from each edge of the table. */
export const TRACK_MARGIN = 12;
/** Two knights at their meeting, mounts and all, are about this many track units across. */
export const MEET_WIDTH = 34;
/** The art is only made bigger than the length of the table allows up to this many mm per track unit. */
export const READABLE_UNIT = 1.15;
/** A knight rides at least this many track units of table (in drawn size) before the meet, however narrow the table. */
const LEAST_RUN = 1;
/**
 * Where the ground line of a lane is, as a share of the lane's height: lower in a low lane, which needs
 * all the height it has for the mounts.
 */
const GROUND = { high: 0.66, low: 0.84, highLane: 70, lowLane: 30 };

/**
 * The share of a lane that is above its ground line.
 * @param {number} laneHeight  mm
 */
export function groundShare(laneHeight) {
  const t = clamp((GROUND.highLane - laneHeight) / (GROUND.highLane - GROUND.lowLane), 0, 1);
  return GROUND.high + (GROUND.low - GROUND.high) * t;
}

/**
 * Where things are on the table for this many lanes, and how big.
 *
 * The art has two limits. Along the table a track unit can be at most `full` mm: the track is as long as
 * the table. And the mounts have to fit their lane: `need` track units (the tallest mount with its knight,
 * a hop and a lance carried upright, see laneNeed in the model) must fit between the ground line and the top
 * of the lane. `unit`, the mm per track unit everything is drawn at, is the smaller of the two; on a long
 * row of phones the lane height decides, and the mounts are smaller than the length of the table would
 * allow. The run is then stretched to the length of the table (see lanePlaces).
 *
 * On a narrow table (one phone alone, phones in a column) a table-long track would make the knights a few
 * mm small while the lanes are much higher than they need. There the art may be bigger than `full`, up
 * to READABLE_UNIT and as long as the two knights at their meeting still fit across the table
 * (MEET_WIDTH), and the run is squeezed instead of stretched.
 * @param {{ w: number, h: number }} world  the table, mm
 * @param {number} laneCount
 * @param {number} [need]  track units; 0 or nothing: the length of the table alone decides
 */
export function trackLayout(world, laneCount, need = 0) {
  const laneHeight = world.h / Math.max(1, laneCount);
  const full = (world.w - 2 * TRACK_MARGIN) / TRACK;
  const share = groundShare(laneHeight);
  const wide = Math.max(full, Math.min(READABLE_UNIT, (world.w - 2 * TRACK_MARGIN) / MEET_WIDTH));
  const unit = need > 0 ? Math.min(wide, (laneHeight * share) / need) : full;
  return {
    world,
    laneHeight,
    /** mm per track unit along a table-long track */
    full,
    /** mm per track unit: the size everything is drawn at */
    unit,
    /** mm per art pixel: the scale of every sprite */
    scale: unit / PX,
    /** track units from the ground line to the top of a lane */
    room: (laneHeight * share) / unit,
    /** The ground line of a lane, mm. @param {number} lane */
    groundY: (lane) => lane * laneHeight + laneHeight * share,
    /** The bottom of a lane, mm. @param {number} lane */
    bottomY: (lane) => (lane + 1) * laneHeight,
  };
}

/**
 * Where on the table a mount is when it is at track x `u`, for one lane.
 *
 * Without a meeting point (nobody is charging) the track simply runs the length of the table. With one,
 * the two knights are drawn exactly as far apart as they are (in mm at the scale they are drawn at) when
 * they meet, around the point of the table where the meet happens, so that the lance tips visibly reach;
 * and each knight's run from his end of the table to that place is stretched to fit. At full scale both
 * are the same thing.
 * @param {ReturnType<typeof trackLayout>} layout
 * @param {{ a: number, b: number } | null} meet  track x of both knights when they meet (b: the quintain)
 */
export function lanePlaces(layout, meet) {
  const { full, unit } = layout;
  /** @param {number} u */
  const along = (u) => TRACK_MARGIN + u * full;
  if (!meet) return { x: (/** @type {Side} */ side, /** @type {number} */ u) => along(u), meet: null };
  const half = ((meet.b - meet.a) / 2) * unit;
  // where they meet on the table: where they meet on the track, but with room for both runs before it
  const least = along(0) + half + LEAST_RUN * unit;
  const most = along(TRACK) - half - LEAST_RUN * unit;
  const middle = least < most ? clamp(along((meet.a + meet.b) / 2), least, most) : along(TRACK / 2);
  const at = { a: middle - half, b: middle + half };
  // mm per track unit of each knight's own run
  const rate = {
    a: meet.a > 0 ? (at.a - along(0)) / meet.a : full,
    b: meet.b < TRACK ? (along(TRACK) - at.b) / (TRACK - meet.b) : full,
  };
  return {
    /** @param {Side} side @param {number} u */
    x: (side, u) => at[side] + (u - meet[side]) * rate[side],
    /** where each knight is when they meet, mm */
    meet: at,
  };
}

/**
 * Track x of both knights of a duel when they meet; for a practice run, of the knight and of the quintain.
 * @param {Duel} d
 */
export function meetOf(d) {
  const a = runX(kitOf(d.ga, d.phases.a), d.impactT);
  return { a, b: d.gb ? TRACK - runX(kitOf(d.gb, d.phases.b), d.impactT) : QUINTAIN.x };
}

/** The reach of a knight in a practice run: from his middle to the tip of his lance, track units. */
export const REACH = BODY + LANCE;

// ------------------------------------------------------------------ playback
// Units: track x 0..100, y up from the ground, seconds.

/**
 * A knight carries his lance upright, tipped a little forward: this many degrees above level. It stays there
 * while he waits and until his player lowers it, clear of his mount's head.
 */
export const LANCE_CARRY = 76;
/** In a low lane he carries it lower, but never lower than this: it still has to read as carried. */
export const LANCE_CARRY_LEAST = 10;
/** From the grip to the very tip of the lance, track units: the steel point reaches a little past LANCE. */
const LANCE_REACH = LANCE + 0.5;
/** A tired arm: the tip wobbles this many degrees at most, this many ms per radian, growing over this long. */
const TIRED = { degrees: 4, ms: 38, growMs: 900 };

/**
 * The angle a knight carries his lance at so that its tip stays inside his own lane: upright where there is
 * room, lower under a low ceiling (a tall mount on a table of many lanes).
 * @param {number} hand  how high he holds the grip, track units above the ground (with the highest hop)
 * @param {number} room  how high the lane is above the ground, track units
 */
export function carryAngle(hand, room) {
  const rise = Math.max(0, Math.min(1, (room - hand) / LANCE_REACH));
  const fits = (Math.asin(rise) * 180) / Math.PI;
  return Math.max(LANCE_CARRY_LEAST, Math.min(LANCE_CARRY, fits));
}

/**
 * The angle of the lance, degrees above level: carried upright, lowered to the aim as far as the player's
 * touches have it (slow, fast, slow), and wobbling once the arm has tired.
 * @param {number} aim  where the knight points it when it is down, degrees
 * @param {import('../shared/joust-types.js').Couch} couch  where the touches have the lance (couchAt)
 * @param {number} now  ms, for the wobble
 * @param {number} [carry]  the angle it is carried at (see carryAngle)
 */
export function lanceAngle(aim, couch, now, carry = LANCE_CARRY) {
  const eased = couch.c * couch.c * (3 - 2 * couch.c);
  const tired = clamp((couch.setFor - COUCH.goodMs) / TIRED.growMs, 0, 1);
  return carry + (aim - carry) * eased + Math.sin(now / TIRED.ms) * TIRED.degrees * tired;
}
/** After the impact a mount coasts on, losing speed at this rate per second; */
const COAST_DECAY = 2;
/** a hop dies away at this rate; */
const HOP_DECAY = 4;
/** a thrown knight spins for this long. */
const SPIN_SECONDS = 1.4;
/** What is left of a lance that hit, and of one dropped by a falling knight, as a share of its length. */
const BROKEN_LENGTH = 0.35;
const DROPPED_LENGTH = 0.5;
/** A dropped lance points this many degrees up. */
const DROPPED_ANGLE = 80;
/** Mounts stay this far from the ends of the track, and thrown knights this far. */
const MOUNT_MARGIN = 2;
const RIDER_MARGIN = 1;

/**
 * Everything on screen for one side of a duel at server time `now`.
 *
 * Until the knights meet, all of it follows from the approach and the touches. When they meet they hold
 * still for a moment (COUCH.stopMs, a hit stop); by the end of it the server has decided the duel and the
 * phone plays the rest: the mounts coast on, a broken lance, a knight in the air. A phone that does not
 * have the outcome yet keeps holding still until it does.
 * @param {Duel} d
 * @param {Side} side
 * @param {number} now  ms
 * @param {number} [carry]  the angle the lance is carried at before it is lowered (see carryAngle)
 * @param {HoldEvent[]} [events]  the touches of this side's player; the server's, when left out
 * @returns {Pose}
 */
export function pose(d, side, now, carry = LANCE_CARRY, events = d.holds[side]) {
  const g = /** @type {Genome} */ (side === 'a' ? d.ga : d.gb);
  const k = kitOf(g, d.phases[side]);
  const result = d.outcome ? (side === 'a' ? d.a : d.b) : undefined;
  const dir = side === 'a' ? 1 : -1;
  const t = (now - d.t0) / 1000;
  const impactT = d.impactT;
  const impact = t >= impactT;
  const meet = d.t0 + impactT * 1000;
  // seconds since the hit stop ended, once the outcome is known
  const since = result ? Math.max(0, t - impactT - COUCH.stopMs / 1000) : 0;

  // the mount: standing, charging, holding still at the meet, then coasting on past it
  const meetX = trackX(k, side, impactT);
  let x = meetX;
  if (t <= 0) x = trackX(k, side, 0);
  else if (t < impactT) x = trackX(k, side, t);
  else x = meetX + (runV(k, impactT) * dir * (1 - Math.exp(-COAST_DECAY * since))) / 2;
  x = Math.max(MOUNT_MARGIN, Math.min(TRACK - MOUNT_MARGIN, x));
  const running = t > 0 && t < impactT;
  const hop = t > 0 ? hopY(k, Math.min(t, impactT)) * Math.exp(-HOP_DECAY * since) : 0;

  const saddleY = k.h + FLIGHT.seat;
  const couch = couchAt(events, Math.min(now, meet), meet);
  /** @type {Pose} */
  const out = {
    x,
    meetX,
    g,
    k,
    dir,
    impact,
    stopped: impact && since === 0,
    t,
    hit: !!result?.hit,
    hop,
    running,
    couch: couch.c,
    rider: { x, y: saddleY, rot: 0, down: false },
    lance: {
      x,
      y: k.h + SHOULDER,
      ang: lanceAngle(d.aims[side], couch, impact ? meet : now, carry),
      len: LANCE,
      broken: false,
    },
  };
  if (!result) return out;
  if (result.hit) {
    out.lance.broken = true;
    out.lance.len = LANCE * BROKEN_LENGTH;
  }
  if (result.falls && result.fly) {
    // the knight flies off in an arc and stays where he lands
    const fly = result.fly;
    const y = saddleY + fly.vy * since - 0.5 * FLIGHT.gravity * since * since;
    const landed = y <= 0;
    out.rider = {
      x: Math.max(
        RIDER_MARGIN,
        Math.min(TRACK - RIDER_MARGIN, meetX + fly.vx * Math.min(since, FLIGHT.drift)),
      ),
      y: landed ? 0.5 : y,
      rot: fly.spin * Math.min(since, SPIN_SECONDS),
      down: landed,
    };
    out.lance = {
      ...out.lance,
      x: out.rider.x,
      y: out.rider.y + 1,
      ang: DROPPED_ANGLE * dir,
      broken: true,
      len: LANCE * DROPPED_LENGTH,
    };
  }
  return out;
}

/**
 * Short word for how a duel ended ('' while it has not).
 * @param {Duel} d
 */
export function verdict(d) {
  if (!d.a || !d.b || !d.outcome) return '';
  if (d.outcome === 'practice') return d.a.hit ? 'BULLSEYE!' : 'MISSED!';
  const gored = (d.a.gored && d.b.falls) || (d.b.gored && d.a.falls);
  const unseated = gored ? 'GORED!' : 'UNSEATED!';
  const words = {
    a: unseated,
    b: unseated,
    tie: 'DOUBLE KO!',
    clashA: 'CLASH!',
    clashB: 'CLASH!',
    pass: 'MISSED!',
    practice: '',
  };
  return words[d.outcome];
}

/** The word for each strike quality, as the phone shows it at the hit. @type {Record<StrikeQuality, string>} */
export const STRIKE_WORDS = {
  perfect: 'PERFECT!',
  good: 'GOOD',
  early: 'EARLY',
  late: 'LATE',
  auto: 'NO HOLD',
  plain: '',
};
