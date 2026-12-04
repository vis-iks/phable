// @ts-check
// Tiny Joust: the mess a hit makes. A burst of hard-pixel droplets flies from the point of contact the way
// the lance was travelling, and where they land they stay, as stains on the field, for the rest of the game.
// Slapstick, not horror: a few chunky squares in two or three reds.
//
// Nothing here is random on its own account, and nothing is sent droplet by droplet. The server keeps one
// small record per duel in the public state (duelMark in the model: the seed, where the knights met, how
// hard each was hit, where a thrown knight landed), and every phone works the same droplets and the same
// stains out of it: stains lie in table coordinates, so one can lie across the seam between two phones, and
// a phone that joins late sees the field as everybody else does.
//
// Plain data and arithmetic only; the stage (joust.stage.js) and the Canvas fallback (joust.js) draw it.
import { rng } from '../../src/engine/rng.js';
import { BODY, LANCE, TORSO, MAX_MARKS } from '../shared/joust-model.js';
import { P } from '../shared/palette.js';
import { trackLayout, lanePlaces } from './joust.ui.js';

/** @typedef {import('../shared/joust-types.js').Side} Side */
/**
 * One droplet, in the track units of its own duel: x along the track, y up from the ground line. It leaves
 * (x0, y0) at `t0` seconds after the burst with speed (vx, vy) and lands `t` seconds after the burst at
 * (x, -depth), where it stays as a stain `size` track units across. tone picks its red (0 lightest).
 * A smear has no flight: it appears where it lies.
 * @typedef {Object} Drop
 * @property {Side} from  the knight it comes from (the one who was hit)
 * @property {number} x0
 * @property {number} y0
 * @property {number} vx
 * @property {number} vy
 * @property {number} t0
 * @property {number} t
 * @property {number} x
 * @property {number} depth
 * @property {number} size
 * @property {number} tone
 */
/**
 * A stain on the table, mm: a square blot. age is how many rounds ago it was made.
 * @typedef {{ x: number, y: number, size: number, tone: number, age: number }} Stain
 */

/** How fast a droplet falls, track units per second squared. */
export const BLOOD_GRAVITY = 70;
/** Droplets per blood level (see bloodLevel in the model): none, a few drops, a spray, a big fan. */
const DROPS = [0, 5, 12, 22];
/** A droplet leaves at this speed (track units per second, more for a harder hit), this far above level. */
const SPEED = { least: 7, most: 24, perLevel: 0.22 };
const ELEVATION = { least: -8, most: 68 };
/** A stain is this many track units across, by how often each size is drawn. */
const SIZES = [0.9, 0.9, 1.2, 1.2, 1.6, 2.2];
/** A stain lies up to this far in front of the ground line and this far behind it, track units. */
const DEPTH = { front: 1.5, back: 0.5 };
/** A droplet lands at most this far along the track from where it left. */
const MAX_THROW = 34;
/** A thrown knight skids this far (track units) and leaves this many blots, this far apart in time. */
const SMEAR = { length: 5, blots: 7, seconds: 0.05 };
/** The field keeps at most this many stains; the oldest go first. */
export const MAX_STAINS = 600;
/** Fresh blood, lightest first, and what it dries to after a round, and after three. */
export const BLOOD = {
  fresh: [P.rose, '#c9364f', '#8f1f3a'],
  dried: ['#b8454f', '#96303f', '#6f2233'],
  old: ['#8f4a42', '#733a36', '#57302e'],
};
/** Stains this many rounds old count as dried, and as old. */
const DRIED_AFTER = 1;
const OLD_AFTER = 3;

/**
 * The colour of a stain.
 * @param {number} tone
 * @param {number} age  rounds
 */
export function bloodColour(tone, age) {
  const set = age >= OLD_AFTER ? BLOOD.old : age >= DRIED_AFTER ? BLOOD.dried : BLOOD.fresh;
  return set[tone % set.length];
}

/**
 * Every droplet of a duel, from its mark. The same mark gives the same droplets on every phone.
 * @param {number[]} mark  see duelMark in the model
 * @returns {Drop[]}
 */
export function spatter(mark) {
  const [, , , , seed, xa, ha, hb, bloodA, bloodB, landA, landB] = mark;
  const R = rng(seed ^ 0x5bd1e995);
  const xb = xa + 2 * BODY + LANCE;
  /** @type {Drop[]} */
  const drops = [];
  /**
   * The burst from one knight: `dir` is the way the lance that hit him was travelling.
   * @param {Side} from @param {number} x @param {number} saddle @param {number} level @param {number} dir
   */
  const burst = (from, x, saddle, level, dir) => {
    for (let i = 0; i < DROPS[level]; i++) {
      const speed = R.range(SPEED.least, SPEED.most) * (1 + SPEED.perLevel * level);
      const angle = (R.range(ELEVATION.least, ELEVATION.most) * Math.PI) / 180;
      const vx = dir * speed * Math.cos(angle);
      const vy = speed * Math.sin(angle);
      const y0 = saddle + TORSO + R.range(-1, 1);
      const t = (vy + Math.sqrt(vy * vy + 2 * BLOOD_GRAVITY * y0)) / BLOOD_GRAVITY;
      drops.push({
        from,
        x0: x,
        y0,
        vx,
        vy,
        t0: 0,
        t,
        x: x + Math.max(-MAX_THROW, Math.min(MAX_THROW, vx * t)),
        depth: R.range(-DEPTH.back, DEPTH.front),
        size: R.pick(SIZES),
        tone: R.int(3),
      });
    }
  };
  /**
   * The smear where a thrown knight lands and skids on, away from the blow.
   * @param {Side} from @param {number} at @param {number} dir @param {number} after
   */
  const smear = (from, at, dir, after) => {
    for (let i = 0; i < SMEAR.blots; i++) {
      const x = at + dir * (i / (SMEAR.blots - 1)) * SMEAR.length;
      const t = after + i * SMEAR.seconds;
      drops.push({
        from,
        x0: x,
        y0: 0,
        vx: 0,
        vy: 0,
        t0: t,
        t,
        x,
        depth: R.range(-0.2, 0.6),
        size: i < 2 ? 2.2 : R.pick(SIZES),
        tone: R.int(3),
      });
    }
  };
  // a is hit by a lance travelling left, b by one travelling right; each is thrown the way the blow went
  burst('a', xa, ha, bloodA, -1);
  burst('b', xb, hb, bloodB, 1);
  if (landA >= 0) smear('a', landA, -1, flightSeconds(xa, landA));
  if (landB >= 0) smear('b', landB, 1, flightSeconds(xb, landB));
  return drops;
}

/**
 * About how long a thrown knight is in the air, from how far he lands: enough for his smear to appear when
 * he comes down and not before.
 * @param {number} from  track x where he was hit
 * @param {number} to  track x where he lands
 */
const flightSeconds = (from, to) => 0.75 + Math.abs(to - from) / 60;

/**
 * Where on the table the droplets of a mark are drawn: the lane and the scale of the round the duel was
 * ridden in, on the table as it is now. Droplets are placed from the knight they come from, at the scale the
 * knights were drawn at, so they leave from where the hit was shown, also when the lane height caps the
 * scale (see trackLayout). Everything is kept inside the lane and on the table.
 * @param {number[]} mark
 * @param {{ w: number, h: number }} world  the table, mm
 */
export function markPlaces(mark, world) {
  const [, lane, lanes, need, , xa] = mark;
  const layout = trackLayout(world, lanes, need);
  const xb = xa + 2 * BODY + LANCE;
  const places = lanePlaces(layout, { a: xa, b: xb });
  const at = /** @type {{ a: number, b: number }} */ (places.meet);
  const ground = layout.groundY(lane);
  const top = lane * layout.laneHeight;
  const bottom = layout.bottomY(lane);
  const meet = { a: xa, b: xb };
  const unit = layout.unit;
  return {
    unit,
    /** Table x of a place `x` on the track near knight `from`. @param {Side} from @param {number} x */
    x: (from, x) => Math.max(0.5, Math.min(world.w - 0.5, at[from] + (x - meet[from]) * unit)),
    /** Table y of a height above the ground line (negative: in front of it). @param {number} y */
    y: (y) => Math.max(top + 0.5, Math.min(bottom - 0.5, ground - y * unit)),
  };
}

/**
 * Where a droplet is `seconds` after the burst, on the table (mm). Null before it has left; after it has
 * landed it stays where it fell.
 * @param {Drop} drop
 * @param {ReturnType<typeof markPlaces>} places
 * @param {number} seconds
 */
export function dropAt(drop, places, seconds) {
  if (seconds < drop.t0) return null;
  if (seconds >= drop.t) return { x: places.x(drop.from, drop.x), y: places.y(-drop.depth), landed: true };
  const x = drop.x0 + drop.vx * seconds;
  const y = drop.y0 + drop.vy * seconds - 0.5 * BLOOD_GRAVITY * seconds * seconds;
  return { x: places.x(drop.from, x), y: places.y(y), landed: false };
}

/** The longest any droplet or smear of a duel takes to come to rest, seconds: after this the field is still. */
export const SETTLE_SECONDS = 2.6;

/**
 * The stains on the field: what the given marks have left, on the table as it is now, oldest first. At
 * most MAX_STAINS of them, and of at most MAX_MARKS duels; when there are more the oldest go.
 * @param {number[][]} marks
 * @param {{ w: number, h: number }} world  the table, mm
 * @param {number} round  the round being played, for how dry each stain is
 * @returns {Stain[]}
 */
export function stains(marks, world, round) {
  /** @type {Stain[]} */
  const out = [];
  for (const mark of marks.slice(-MAX_MARKS)) {
    const places = markPlaces(mark, world);
    const age = Math.max(0, round - mark[0]);
    for (const drop of spatter(mark)) {
      out.push({
        x: places.x(drop.from, drop.x),
        y: places.y(-drop.depth),
        size: Math.max(0.5, drop.size * places.unit),
        tone: drop.tone,
        age,
      });
    }
  }
  return out.slice(-MAX_STAINS);
}
