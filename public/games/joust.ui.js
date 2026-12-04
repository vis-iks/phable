// @ts-check
// Tiny Joust, client side without Phaser: this phone's choice (which animal to start on, later which partner
// to breed with) and the duel playback, so the Phaser stage and the Canvas fallback draw exactly the same thing
// from the same closed form.
import {
  options,
  carriedBy,
  canBuy,
  cleanLook,
  GEAR_KEYS,
  LOOK,
  LOOK_KEYS,
  kitOf,
  trackX,
  runV,
  hopY,
  TRACK,
  LANCE,
  SHOULDER,
} from '../shared/joust-model.js';
import { SEAT_HEIGHT } from './joust-art/rig.js';

/** @typedef {import('../shared/joust-types.js').Genome} Genome */
/** @typedef {import('../shared/joust-types.js').Duel} Duel */
/** @typedef {import('../shared/joust-types.js').Side} Side */
/** @typedef {import('../shared/joust-types.js').Pose} Pose */
/** @typedef {import('../shared/joust-types.js').Option} Option */
/** @typedef {import('../shared/joust-types.js').GearKey} GearKey */
/** @typedef {import('../shared/joust-types.js').Rect} Rect */
/** @typedef {import('../shared/joust-types.js').Panel} Panel */
/** @typedef {import('../shared/joust-types.js').View} View */
/** @typedef {import('../shared/joust-types.js').Frame} Frame */
/** @typedef {import('../shared/joust-types.js').JoustInput} JoustInput */

/**
 * What this phone is doing in the fitting room.
 * @type {{
 *   sel: string | null,
 *   view: View | null,
 *   active: boolean,
 *   locked: boolean,
 *   round: number,
 *   opts: Option[],
 *   coins: number,
 *   gear: GearKey[],
 *   tab: 'mount' | 'knight',
 *   look: import('../shared/joust-types.js').Look,
 * }}
 */
export const ui = {
  sel: null, // the key of the option I tapped
  view: null, // this phone's slice of the table
  active: false, // the fitting room is open
  locked: false, // I pressed RIDE
  round: -1, // the round the fields above belong to
  opts: [], // what I can pick
  coins: 0,
  gear: [],
  tab: 'mount', // which grid is showing
  look: cleanLook(),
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

// ------------------------------------------------------------------ the fitting room
// Layout of the controls, in mm of this phone's own screen.
const COLUMNS = 3;
const MARGIN = 3;
const SHOP_ROW_HEIGHT = 7.5;
const SHOP_ROW_GAP = 0.8;
const SHOP_ROWS = 2;
const CELL_MAX_HEIGHT = 15;
const CELL_GAP = 1;
const TAB_HEIGHT = 6;
const LOCK_HEIGHT = 10;

/**
 * Control rectangles in this phone's own screen mm, bottom up: the lock button, two rows of shop, and above
 * that the grid of partners (or knight parts) with its two tabs. n is the number of cells in the grid.
 * @param {number} dw  screen width
 * @param {number} dh  screen height
 * @param {number} n
 * @returns {Panel}
 */
export function panel(dw, dh, n) {
  const rows = Math.ceil(n / COLUMNS);
  const x = MARGIN;
  const width = dw - 2 * MARGIN;
  const cellWidth = width / COLUMNS;
  const shopY = dh - 13 - SHOP_ROWS * (SHOP_ROW_HEIGHT + SHOP_ROW_GAP);
  const cellHeight = Math.min(CELL_MAX_HEIGHT, (dh * 0.5 - 36) / rows);
  const gridY = shopY - 4 - rows * (cellHeight + CELL_GAP);
  /** @type {('mount' | 'knight')[]} */
  const tabKeys = ['mount', 'knight'];
  return {
    top: gridY - 8,
    gridY,
    tabs: tabKeys.map((k, i) => ({ k, x: x + i * (width / 2), y: gridY - 7, w: width / 2, h: TAB_HEIGHT })),
    shopY,
    cells: Array.from({ length: n }, (_, i) => ({
      x: x + (i % COLUMNS) * cellWidth,
      y: gridY + Math.floor(i / COLUMNS) * (cellHeight + CELL_GAP),
      w: cellWidth,
      h: cellHeight,
    })),
    shop: GEAR_KEYS.map((k, i) => ({
      k,
      x: x + (i % COLUMNS) * cellWidth,
      y: shopY + Math.floor(i / COLUMNS) * (SHOP_ROW_HEIGHT + SHOP_ROW_GAP),
      w: cellWidth,
      h: SHOP_ROW_HEIGHT,
    })),
    lock: { x, w: width, y: dh - 12, h: LOCK_HEIGHT },
  };
}

/** Whether a point is in a rectangle. @param {Rect} r @param {number} x @param {number} y */
const inside = (r, x, y) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

/**
 * Called every frame: what can I pick, and did a new round start?
 * @param {Frame} f
 */
export function sync(f) {
  const s = f.state;
  const view = f.surface?.view || null;
  ui.view = view;
  const playing = !!s.mounts?.[f.me];
  ui.look = cleanLook(s.looks?.[f.me]);
  if (s.phase === 'setup' && ui.round !== s.round) {
    ui.round = s.round;
    ui.locked = false;
    ui.sel = null;
    ui.tab = 'mount';
    if (s.round === 1 && playing && f.client?.sendInput) {
      // bring my knight from last time
      const mine = storedLook();
      for (const k of LOOK_KEYS) {
        if (mine[k] !== ui.look[k]) f.client.sendInput({ k: 'r', ph: `${k}:${mine[k]}` });
      }
    }
  }
  ui.active = !!view && s.phase === 'setup' && playing && !ui.locked;
  ui.coins = s.coins?.[f.me] || 0;
  ui.gear = s.gear?.[f.me] || [];
  ui.opts = ui.active ? options(s, f.me) : [];
  if (ui.active && !ui.opts.some((o) => o.key === ui.sel)) ui.sel = s.picks?.[f.me] || null;
}

/**
 * The mount I will ride if nothing changes: the child of my current pick, or the mount I have.
 * @param {Frame} f
 * @returns {Genome | undefined}
 */
export const preview = (f) => ui.opts.find((o) => o.key === ui.sel)?.child || f.state.mounts?.[f.me];

/**
 * What a mount carries without showing it, cut down to what the fitting room has room for: a few words (the
 * last one ends in "+2" when two more did not fit) and the hidden colours as swatches. A purebred animal
 * carries nothing.
 * @param {Genome} genome
 * @param {number} room  how many words fit
 * @param {boolean} [looks]  also name hidden heads, tails, feet and builds, not only features and coats
 * @returns {{ words: string[], swatches: string[] }}
 */
export function carriedShort(genome, room, looks = false) {
  const hidden = carriedBy(genome);
  const labels = hidden
    .filter((trait) => trait.kind === 'feature' || trait.key === 'coat' || (looks && trait.kind === 'part'))
    .map((trait) => trait.label);
  const words = labels.slice(0, room);
  if (labels.length > room && room > 0) words[room - 1] += ` +${labels.length - room}`;
  return { words, swatches: hidden.flatMap((trait) => (trait.colour ? [trait.colour] : [])) };
}

/**
 * The same as one line, as long as fits in `letters` letters: "carries wings, stripes +3", or nothing for
 * an animal that carries nothing worth a word.
 * @param {Genome} genome
 * @param {number} letters
 */
export function carriedLine(genome, letters) {
  for (let room = 4; room > 0; room--) {
    const { words } = carriedShort(genome, room, true);
    const line = words.length ? `carries ${words.join(', ')}` : '';
    if (line.length <= letters || room === 1) return line;
  }
  return '';
}

/** How many cells the grid has right now: partners, or knight parts. */
export const cellCount = () => (ui.tab === 'knight' ? LOOK_KEYS.length : ui.opts.length);

/** The one-line instruction the client shows for this game. */
export const hint = 'Pick a partner for your mount, spend coins on your knight, then RIDE';

/**
 * A tap in the fitting room. Returns the message to send to the server, or null when the tap only changed
 * something on this phone (or hit nothing).
 * @param {{ type: string, lx?: number, ly?: number }} e  a pointer event; (lx, ly) is in this phone's screen mm
 * @returns {JoustInput | null}
 */
export function pointer(e) {
  if (!ui.active || !ui.view || e.lx === undefined || e.ly === undefined || e.type !== 'down') return null;
  const { lx, ly } = e;
  const controls = panel(ui.view.dw, ui.view.dh, cellCount());

  const tab = controls.tabs.find((r) => inside(r, lx, ly));
  if (tab) {
    ui.tab = tab.k;
    return null;
  }

  const cell = controls.cells.findIndex((r) => inside(r, lx, ly));
  if (cell >= 0 && ui.tab === 'knight') {
    // tap a part: the next shape
    const part = LOOK_KEYS[cell];
    const next = (ui.look[part] + 1) % LOOK[part].length;
    try {
      localStorage.setItem(STORE, JSON.stringify({ ...ui.look, [part]: next }));
    } catch {
      /* private mode: it just will not be remembered */
    }
    return { k: 'r', ph: `${part}:${next}` };
  }
  if (cell >= 0) {
    ui.sel = ui.opts[cell].key;
    return { k: 'b', ph: ui.sel };
  }

  const item = controls.shop.find((r) => inside(r, lx, ly));
  if (item) return canBuy(ui.coins, ui.gear, item.k) ? { k: 'g', ph: item.k } : null;

  if (inside(controls.lock, lx, ly)) {
    ui.locked = true;
    ui.active = false;
    return { k: 'l' };
  }
  return null;
}

// ------------------------------------------------------------------ playback
// Units: track x 0..100, y up from the ground, seconds.

/** How fast an unseated knight falls, track units per second squared. */
const GRAVITY = 60;
/**
 * A knight carries his lance upright, tipped a little forward: this many degrees above level. It stays there
 * while he waits and for most of the charge, clear of his mount's head.
 */
export const LANCE_CARRY = 76;
/** He swings it down to his aim in this many seconds, and has it there this long before the lances meet. */
const LANCE_SWING = 0.5;
const LANCE_SET = 0.08;

/**
 * The angle of the lance before the impact, degrees above level: carried upright, then swung down to the aim
 * over the last stretch of the charge (slow, fast, slow). Looks only: the duel was decided with the aim.
 * @param {number} aim  where the duel has the lance at the impact, degrees
 * @param {number} t  seconds since the start of the charge
 * @param {number} impactT  when the lances meet
 */
export function lanceAngle(aim, t, impactT) {
  const swung = Math.max(0, Math.min(1, (t - (impactT - LANCE_SET - LANCE_SWING)) / LANCE_SWING));
  const eased = swung * swung * (3 - 2 * swung);
  return LANCE_CARRY + (aim - LANCE_CARRY) * eased;
}
/** After the impact a mount coasts on, losing speed at this rate per second; */
const COAST_DECAY = 2;
/** a hop dies away at this rate; */
const HOP_DECAY = 4;
/** a thrown knight drifts sideways for this long and spins for this long. */
const DRIFT_SECONDS = 2.2;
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
 * @param {Duel} d
 * @param {Side} side
 * @param {number} now  ms
 * @returns {Pose}
 */
export function pose(d, side, now) {
  const g = side === 'a' ? d.ga : d.gb;
  const k = kitOf(g, d.phases[side]);
  const result = side === 'a' ? d.a : d.b;
  const dir = side === 'a' ? 1 : -1;
  const t = (now - d.t0) / 1000;
  const impactT = d.impactT;
  const impact = t >= impactT;

  // the mount: standing, charging, then coasting on past the point where they met
  let x;
  if (t <= 0) {
    x = trackX(k, side, 0);
  } else if (t < impactT) {
    x = trackX(k, side, t);
  } else {
    const since = t - impactT;
    x = trackX(k, side, impactT) + (runV(k, impactT) * dir * (1 - Math.exp(-COAST_DECAY * since))) / 2;
  }
  x = Math.max(MOUNT_MARGIN, Math.min(TRACK - MOUNT_MARGIN, x));
  const running = t > 0 && t < impactT;
  let hop = 0;
  if (t > 0) hop = hopY(k, Math.min(t, impactT)) * (t < impactT ? 1 : Math.exp(-HOP_DECAY * (t - impactT)));

  const saddleY = k.h + SEAT_HEIGHT;
  /** @type {Pose} */
  const out = {
    x,
    g,
    k,
    dir,
    impact,
    t,
    hit: result.hit,
    hop,
    running,
    rider: { x, y: saddleY, rot: 0, down: false },
    lance: { x, y: k.h + SHOULDER, ang: lanceAngle(result.aim, t, impactT), len: LANCE, broken: false },
  };
  if (impact) {
    out.lance.broken = result.hit;
    if (result.hit) out.lance.len = LANCE * BROKEN_LENGTH;
  }
  if (result.falls && result.fly && impact) {
    // the knight flies off in an arc and stays where he lands
    const since = t - impactT;
    const fly = result.fly;
    const impactX = trackX(k, side, impactT);
    const y = saddleY + fly.vy * since - 0.5 * GRAVITY * since * since;
    const landed = y <= 0;
    out.rider = {
      x: Math.max(
        RIDER_MARGIN,
        Math.min(TRACK - RIDER_MARGIN, impactX + fly.vx * Math.min(since, DRIFT_SECONDS)),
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
 * Short word for how a duel ended.
 * @param {Duel} d
 */
export function verdict(d) {
  const gored = (d.a.gored && d.b.falls) || (d.b.gored && d.a.falls);
  const unseated = gored ? 'GORED!' : 'UNSEATED!';
  const words = {
    a: unseated,
    b: unseated,
    tie: 'DOUBLE KO!',
    clashA: 'CLASH!',
    clashB: 'CLASH!',
    pass: 'MISSED!',
  };
  return words[d.outcome];
}
