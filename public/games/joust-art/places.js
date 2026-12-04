// @ts-check
// What of a mount is drawn, and where. Three rules keep the picture readable at forty pixels:
//
//   1. A feature is clearly there or it is not drawn. Every feature has a gene value from which it shows
//      (SHOW[feature].from) and a least size it is then drawn at (SHOW[feature].least): no stubs. An animal
//      that would show fewer than three features this way keeps its strongest ones all the same (KEEP).
//   2. One feature per place. A mount has a few places (PLACES); when several features want the same one, the
//      one with the most gene gets it, and the others move to their second position (see shownFeatures) or
//      are not drawn.
//   3. The knight has his own space (riderSpace): what grows on the mount stays out of it.
//
// Looks only. The duel reads the genes themselves (stats() in the model), and the bars of the fitting room
// show what a hidden gene still does. Pure functions, no canvas: the painter (extras.js, bionic.js, mount.js)
// and through it the live parts (parts.js) draw from what this file says.
import { PX, SPIRAL, bionic, geom, isSlug, isWheeled, spiralShell } from '../../shared/joust-model.js';
import { SEAT_HEIGHT, knightScale } from './rig.js';

/** @typedef {import('../../shared/joust-types.js').Genome} Genome */
/** @typedef {import('../../shared/joust-types.js').GeneKey} GeneKey */

/**
 * The features that scale with a gene.
 * @typedef {'horns' | 'antler' | 'ears' | 'trunk' | 'tusk' | 'nose' | 'shell' | 'wing' | 'spike' | 'jet' | 'arm' | 'claw'} Feature
 */

/**
 * From which gene value each feature is drawn, and the least size it is drawn at (as a gene value: a mount
 * with 0.3 of horns is drawn with the horns of one with 0.5). `from` is low enough that no starting animal
 * loses what it is known for (a tapir its snout, a croc its ridge) and that a weapon that matters in the duel
 * is not hidden; a giraffe's knobs (0.12) go.
 * @type {Record<Feature, { from: number, least: number }>}
 */
export const SHOW = {
  horns: { from: 0.22, least: 0.5 },
  antler: { from: 0.22, least: 0.5 },
  ears: { from: 0.25, least: 0.3 },
  trunk: { from: 0.2, least: 0.25 },
  tusk: { from: 0.22, least: 0.6 },
  nose: { from: 0.22, least: 0.55 },
  shell: SPIRAL,
  wing: { from: 0.3, least: 0.6 },
  spike: { from: 0.25, least: 0.45 },
  jet: { from: 0.2, least: 0.6 },
  arm: { from: 0.2, least: 0.6 },
  claw: { from: 0.22, least: 0.6 },
};
/** With more trunk than this it is an elephant's and hangs; a real trunk is drawn at least this long. */
export const ELEPHANT_TRUNK = 0.4;
const LEAST_ELEPHANT_TRUNK = 0.6;
/** Ears that have lost the top of the head to horns or antlers are drawn no longer than this. */
export const TUCKED_EARS = 0.3;
/** With more pogo spring than this (and no wheels) a mount stands on springs. */
export const MIN_SPRING = 0.3;
/** How bionic an animal has to be (see bionic() in the model) for an antenna, if the top of its head is free. */
export const ANTENNA_LEVEL = 0.45;

/**
 * The places on a mount and the features that want each, the one that wins a tie first.
 *   headTop   horns, antlers, long ears; an antenna if none of them is there
 *   face      nose horn, tusk, trunk
 *   back      shell, wing, quills (saddle and knight sit here too, see riderSpace)
 *   rump      booster; the tail (see the second positions in shownFeatures)
 *   shoulder  claw arm, pincer
 *   under     wheels, pogo springs or legs (see underOf)
 * @type {Record<'headTop' | 'face' | 'back' | 'rump' | 'shoulder', Feature[]>}
 */
export const PLACES = {
  headTop: ['horns', 'antler'],
  face: ['nose', 'tusk', 'trunk'],
  back: ['shell', 'wing', 'spike'],
  rump: ['jet'],
  shoulder: ['claw', 'arm'],
};
/** The tails that sit on top of the rump, where a booster goes; the others hang or lie below it. */
export const RUMP_TOP_TAILS = ['feather', 'curl', 'puff', 'stub'];

/**
 * The size a feature is drawn at by its gene alone, as a gene value: 0 below its threshold, and from there
 * never less than its least size.
 * @param {Feature} feature
 * @param {number} gene
 */
export function shownSize(feature, gene) {
  const { from, least } = SHOW[feature];
  if (!(gene >= from)) return 0;
  if (feature === 'trunk' && gene > ELEPHANT_TRUNK) return Math.max(gene, LEAST_ELEPHANT_TRUNK);
  return Math.max(gene, least);
}

/**
 * Which of the features that want a place gets it: the one with the most gene among those that show at all,
 * the first in the list on a tie. Null when none shows.
 * @param {Genome} genome
 * @param {Feature[]} wanting
 * @returns {Feature | null}
 */
export function winnerOf(genome, wanting) {
  /** @type {Feature | null} */
  let winner = null;
  for (const feature of wanting) {
    if (!shownSize(feature, genome[feature])) continue;
    if (!winner || genome[feature] > genome[winner]) winner = feature;
  }
  return winner;
}

/**
 * What is drawn of a mount: the size of every feature as a gene value (0: not drawn), and the either/or
 * parts that depend on them.
 * @typedef {Record<Feature, number> & {
 *   elephant: boolean,
 *   antenna: boolean,
 *   tail: import('../../shared/joust-types.js').TailKind,
 *   under: 'wheels' | 'springs' | 'legs' | 'none',
 * }} Shown
 */

/**
 * What stands under a mount: wheels take the place of legs, pogo springs the place of legs without wheels, and
 * a slug has nothing.
 * @param {Genome} genome
 * @returns {Shown['under']}
 */
export function underOf(genome) {
  if (isWheeled(genome)) return 'wheels';
  if (isSlug(genome)) return 'none';
  return genome.spring > MIN_SPRING ? 'springs' : 'legs';
}

/** The place each feature wants. Ears have their own, beside whatever is on top of the head. */
const PLACE_OF = /** @type {Record<Feature, keyof typeof PLACES | null>} */ ({ ears: null });
for (const [place, wanting] of Object.entries(PLACES)) {
  for (const feature of wanting) PLACE_OF[feature] = /** @type {keyof typeof PLACES} */ (place);
}

/**
 * An animal keeps its strongest features: when fewer than KEEP.count show by their thresholds, the strongest
 * of the others are drawn too, at their least size, as long as the gene is at least KEEP.from and the place
 * is free. So the grandchild of a goat still has horns to show for it.
 */
export const KEEP = { count: 3, from: 0.1 };

/**
 * Everything that is drawn of this mount, after thresholds and places. The second positions:
 *   ears     next to horns or antlers they are tucked: drawn short, as part of the head
 *   tusk     next to an elephant's trunk it stays, at the corner of the mouth (that is an elephant)
 *   tusk and nose horn  share a face: the horn stands on the nose, the tusk at the corner of the mouth
 *   tail     under a booster a hanging or lying tail (long, thick) stays; one that sits on top of the rump goes
 *   antenna  only on a head with nothing else on top: no horns, no antlers, no ears longer than tucked ones
 * Every other feature that does not get its place is not drawn: horns and antlers have one spot between them,
 * and so have shell, wings and quills. A spiral shell that carries the saddle (see
 * spiralShell() in the model) always has the back, and one too small to sit on is never drawn.
 * @param {Genome} genome
 * @returns {Shown}
 */
export function shownFeatures(genome) {
  const features = /** @type {Feature[]} */ (Object.keys(SHOW));
  /** @type {Record<string, number>} */
  const sizes = {};
  for (const feature of features) sizes[feature] = 0;
  const spiralKind = isSlug(genome) || genome.head === 'stalk';
  /** @type {Set<string>} */
  const taken = new Set();
  for (const [place, wanting] of Object.entries(PLACES)) {
    const winner = place === 'back' && spiralShell(genome) ? 'shell' : winnerOf(genome, wanting);
    if (!winner) continue;
    sizes[winner] = shownSize(winner, genome[winner]);
    taken.add(place);
  }
  sizes.ears = shownSize('ears', genome.ears);
  const elephant = sizes.trunk > ELEPHANT_TRUNK;
  if (elephant) sizes.tusk = shownSize('tusk', genome.tusk);
  if (!sizes.trunk && (sizes.nose || sizes.tusk)) {
    sizes.nose = shownSize('nose', genome.nose);
    sizes.tusk = shownSize('tusk', genome.tusk);
  }

  // the strongest of what is left, while the animal shows fewer than it may keep
  let count = features.filter((feature) => sizes[feature] > 0).length;
  const weak = features
    .filter(
      (feature) => !sizes[feature] && genome[feature] >= KEEP.from && genome[feature] < SHOW[feature].from,
    )
    .sort((a, b) => genome[b] - genome[a]);
  for (const feature of weak) {
    if (count >= KEEP.count) break;
    const place = PLACE_OF[feature];
    if ((place && taken.has(place)) || (feature === 'shell' && spiralKind)) continue;
    sizes[feature] = SHOW[feature].least;
    if (place) taken.add(place);
    count++;
  }

  const headTopTaken = sizes.horns > 0 || sizes.antler > 0;
  if (headTopTaken) sizes.ears = Math.min(sizes.ears, TUCKED_EARS);
  const boosted = sizes.jet > 0;
  return {
    .../** @type {Record<Feature, number>} */ (sizes),
    elephant,
    antenna: bionic(genome) > ANTENNA_LEVEL && !headTopTaken && sizes.ears <= TUCKED_EARS,
    tail: boosted && RUMP_TOP_TAILS.includes(genome.tail) ? 'none' : genome.tail,
    under: underOf(genome),
  };
}

/**
 * The knight's canvas around the point he is held by, in his own pixels: how far he reaches forward (with a
 * shield), back (his body; cape and plume trail further), up (the top of the helm) and down (his foot).
 */
const KNIGHT_REACH = { front: 10, back: 5, up: 21, down: 12 };
/** What grows on the mount keeps this many art pixels away from the knight. */
export const KNIGHT_CLEARANCE = 1.5;

/**
 * The space the knight takes on this mount, in the mount's coordinates (art pixels, x forward from the
 * middle, y up from the ground): nothing of the animal that stands up from it may cross this box at rest.
 * `front` and `back` already include the clearance.
 * @param {Genome} genome
 */
export function riderSpace(genome) {
  const { seatX, seatY } = geom(genome);
  const scale = knightScale(genome);
  return {
    front: seatX + KNIGHT_REACH.front * scale + KNIGHT_CLEARANCE,
    back: seatX - KNIGHT_REACH.back * scale - KNIGHT_CLEARANCE,
    bottom: seatY,
    top: seatY + (SEAT_HEIGHT * PX + KNIGHT_REACH.up) * scale,
  };
}

/**
 * How far back the tip of something that stands on the head may lean, so that it stays in front of the
 * knight: the lean it would like (art pixels, positive is back), cut down to what the knight's space leaves.
 * Never less than nothing: a part whose foot is already beside the knight stands straight up.
 * @param {number} footX  where the part stands, mount x
 * @param {number} lean  how far back it would like its tip to be
 * @param {{ front: number }} space  from riderSpace()
 */
export const leanClearOf = (footX, lean, space) => Math.max(0, Math.min(lean, footX - space.front));
