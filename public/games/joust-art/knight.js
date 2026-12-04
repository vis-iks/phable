// @ts-check
// The knight: a grown rider in full plate, seen from the side, all straight edges, drawn in whole pixels and
// never rotated (leaning is a row-by-row shear). The look picks the shapes (see LOOK in the model): helm,
// visor, crest, surcoat pattern, build and metal. The shop upgrades what is there: helm and plate turn
// polished with gold trim; shield, plume and cape are added.
import { tone } from '../../lib/creature.js';
import { P } from '../../shared/palette.js';
import { cleanLook, hashStr, LOOK_KEYS } from '../../shared/joust-model.js';
import { GOLD, WHITE, fillPath, inkedSheet, rect } from './canvas.js';

/** @typedef {import('../../shared/joust-types.js').Layer} Layer */
/** @typedef {import('../../shared/joust-types.js').Look} Look */
/** @typedef {import('../../shared/joust-types.js').GearKey} GearKey */
/** @typedef {import('../../shared/joust-types.js').TextureHost} TextureHost */

/** Width and height of the rider canvas. */
export const RW = 30;
export const RH = 36;
/** (RCX, RCY) is the middle of the rider's body: the point that sits on the saddle. */
export const RCX = 15;
export const RCY = 21;

/** How the knight sits, and the look on the face. A frame of the sheet is one stance in one mood. */
export const RIDER_STANCES = ['lean', 'up', 'duck'];
export const RIDER_MOODS = ['normal', 'shock', 'dead'];
/**
 * The frame of the rider sheet for a stance and a mood: three moods for each of the three stances.
 * @param {string} stance
 * @param {string} mood
 */
export const riderFrame = (stance, mood) =>
  RIDER_STANCES.indexOf(stance) * RIDER_MOODS.length + RIDER_MOODS.indexOf(mood);

/**
 * The gauntlet of the lance arm, in pixels of the upright knight's canvas: the middle of the fist. The lance
 * is held here (see handOf).
 */
const HAND = { x: 20.5, y: 18 };

/** Leaning into the charge shears the knight forward by this much per row, and shifts him to stay centred. */
const LEAN_SHEAR = -0.22;
const LEAN_SHIFT = 6;
/** Ducking lowers the knight by this many pixels. */
const DUCK_DROP = 3;

/**
 * Where the knight's lance hand is in a stance, in his own pixels from the point that sits on the saddle:
 * [forward, up]. Leaning shears the hand forward with the rest of him, ducking lowers it.
 * @param {string} [stance]  one of RIDER_STANCES
 * @returns {[number, number]}
 */
export function handOf(stance = 'up') {
  const lean = stance === 'lean' ? LEAN_SHEAR * HAND.y + LEAN_SHIFT : 0;
  const drop = stance === 'duck' ? DUCK_DROP : 0;
  return [HAND.x + lean - RCX, RCY - HAND.y - drop];
}

/**
 * Four tones of one metal, light to dark.
 * @typedef {{ hi: string, mid: string, lo: string, deep: string }} Metal
 */
/** The metals a knight can be made of, in the order of LOOK.metal. @type {Metal[]} */
export const METALS = [
  { hi: '#c3cad9', mid: '#8d97ae', lo: '#5d6680', deep: '#3d4460' }, // iron
  { hi: '#8a90a6', mid: '#5a607a', lo: '#3d4460', deep: '#2a2f48' }, // blackened
  { hi: '#f2c98a', mid: '#c8935a', lo: '#8f5f3a', deep: '#5f3d28' }, // bronze
];
/** The same metal, polished: every tone one step lighter. @param {Metal} metal @returns {Metal} */
const polished = (metal) => ({ hi: WHITE, mid: tone(metal.hi, 0.35), lo: metal.mid, deep: metal.lo });

const SKIN_TONES = ['#f6c9a0', '#e0a878', '#b9774f', '#8a5a3c'];

/** The helm values of LOOK, by name. */
const HELM = { flatTop: 0, round: 1, pointed: 2, great: 3 };
const VISOR = { slit: 0, bars: 1, open: 2 };
const CREST = { none: 0, ridge: 1, horns: 2, wings: 3 };
const SURCOAT = { plain: 0, stripe: 1, cross: 2, halved: 3 };
const BROAD_BUILD = 1;

/**
 * Everything the paint steps of one knight frame share.
 * @typedef {Object} KnightPaint
 * @property {Layer} g
 * @property {string} color  the player's colour
 * @property {string} accent  the player's second colour
 * @property {Look} look
 * @property {(key: GearKey) => boolean} has  whether the knight owns a piece of gear
 * @property {Metal} helm  the metal of the helm (polished if bought)
 * @property {Metal} body  the metal of breastplate and pauldron (polished if bought)
 * @property {Metal} limbs  the metal of arm and leg
 * @property {string} skin
 * @property {number} broad  1 for the broad build, else 0: how many pixels wider the torso is
 * @property {string} mood  one of RIDER_MOODS
 */

/** @param {KnightPaint} k */
function paintCape({ g, accent }) {
  const fold = tone(accent, -0.3);
  // short: it ends above the mount's rump, clear of tail and booster
  fillPath(g, accent, [12, 13, 5, 24, 10, 25, 13, 20]);
  rect(g, fold, 7, 21, 1, 3);
  rect(g, fold, 9, 18, 1, 4);
}

/** @param {KnightPaint} k */
function paintPlume({ g, accent }) {
  const shadow = tone(accent, -0.3);
  rect(g, accent, 9, 0, 7, 2);
  rect(g, accent, 5, 1, 6, 2);
  rect(g, accent, 3, 3, 4, 3);
  rect(g, accent, 2, 6, 3, 3);
  rect(g, shadow, 6, 3, 4, 1);
  rect(g, shadow, 4, 6, 1, 3);
}

/** The leg: thigh forward along the saddle, knee cop, greave down, sabaton. @param {KnightPaint} k */
function paintLeg({ g, limbs }) {
  rect(g, limbs.mid, 12, 23, 6, 3);
  rect(g, limbs.lo, 12, 25, 6, 1);
  rect(g, limbs.hi, 17, 23, 2, 3);
  rect(g, limbs.mid, 15, 26, 4, 5);
  rect(g, limbs.lo, 15, 26, 1, 5);
  rect(g, limbs.hi, 18, 27, 1, 3);
  rect(g, limbs.deep, 15, 31, 6, 2);
  rect(g, limbs.lo, 15, 31, 5, 1);
}

/**
 * The surcoat in the player's colour over the hips: a darker fold, a hem in the second colour, a belt with a
 * gold buckle, and the chosen pattern.
 * @param {KnightPaint} k
 */
function paintSurcoat({ g, color, accent, look, broad }) {
  rect(g, color, 11 - broad, 18, 8 + broad, 5);
  rect(g, tone(color, -0.3), 11 - broad, 18, 2, 5);
  rect(g, color, 10 - broad, 22, 3, 2);
  if (look.coat === SURCOAT.stripe) {
    rect(g, accent, 15, 18, 2, 5);
  } else if (look.coat === SURCOAT.cross) {
    rect(g, P.cream, 15, 18, 2, 5);
    rect(g, P.cream, 13, 19, 6, 1);
  } else if (look.coat === SURCOAT.halved) {
    rect(g, accent, 15, 18, 4, 5);
  }
  rect(g, accent, 11 - broad, 22, 8 + broad, 1);
  rect(g, P.ink, 11 - broad, 20, 8 + broad, 1);
  rect(g, GOLD, 15, 20, 2, 1);
}

/** Breastplate and gorget. @param {KnightPaint} k */
function paintBreastplate({ g, body, broad, has }) {
  rect(g, body.mid, 11 - broad, 13, 8 + broad, 5);
  rect(g, body.lo, 11 - broad, 13, 2, 5);
  rect(g, body.hi, 16, 14, 2, 3);
  rect(g, body.deep, 12, 12, 6, 1);
  if (has('plate')) {
    rect(g, GOLD, 11 - broad, 17, 8 + broad, 1);
    rect(g, GOLD, 18, 13, 1, 4);
  }
}

/** The helm: four shapes on the same head. @param {KnightPaint} k */
function paintHelm({ g, helm, look }) {
  const great = look.helm === HELM.great;
  if (look.helm === HELM.flatTop) {
    rect(g, helm.mid, 11, 4, 9, 8);
    rect(g, helm.mid, 12, 3, 7, 1);
  } else if (look.helm === HELM.round || look.helm === HELM.pointed) {
    rect(g, helm.mid, 11, 5, 9, 7);
    rect(g, helm.mid, 12, 3, 7, 2);
    rect(g, helm.mid, 13, 2, 5, 1);
    if (look.helm === HELM.pointed) {
      rect(g, helm.mid, 14, 1, 3, 1);
      rect(g, helm.mid, 15, 0, 1, 1);
      rect(g, helm.mid, 20, 8, 2, 2);
    }
  } else {
    rect(g, helm.mid, 10, 3, 11, 10);
    rect(g, helm.deep, 10, 3, 11, 1);
  }
  // shade at the back, a glint on top, and (not on a great helm) a nose guard and a rim
  rect(g, helm.lo, great ? 10 : 11, 5, 2, 7);
  rect(g, helm.hi, 15, 4, 3, 2);
  if (!great) {
    rect(g, helm.mid, 20, 8, 1, 3);
    rect(g, helm.lo, 12, 11, 8, 1);
  }
}

/**
 * The eyes behind a visor: two glints normally, wide in a shock, two dull pixels when out cold.
 * @param {KnightPaint} k
 * @param {string} calm
 * @param {string} wide
 */
function paintEyes({ g, helm, mood }, calm, wide) {
  if (mood === 'normal') {
    rect(g, calm, 16, 7, 1, 2);
    rect(g, calm, 19, 7, 1, 2);
  } else if (mood === 'shock') {
    rect(g, wide, 15, 7, 2, 2);
    rect(g, wide, 18, 7, 2, 2);
  } else {
    rect(g, helm.lo, 15, 8, 1, 1);
    rect(g, helm.lo, 18, 8, 1, 1);
  }
}

/** The visor: a slit, bars, or an open face. @param {KnightPaint} k */
function paintVisor(k) {
  const { g, helm, look, skin, mood } = k;
  if (look.visor === VISOR.slit) {
    rect(g, P.ink, 14, 7, 7, 2);
    paintEyes(k, GOLD, WHITE);
    if (look.helm === HELM.great) {
      rect(g, P.ink, 17, 6, 1, 6);
    } else {
      rect(g, helm.deep, 17, 10, 1, 1);
      rect(g, helm.deep, 19, 10, 1, 1);
    }
  } else if (look.visor === VISOR.bars) {
    rect(g, P.ink, 14, 6, 7, 5);
    paintEyes(k, GOLD, WHITE);
    for (const x of [15, 17, 19]) rect(g, helm.mid, x, 6, 1, 5);
    rect(g, helm.hi, 14, 8, 7, 1);
  } else {
    // an open face: skin, a shadow under the chin, a nose, then an eye and a mouth for the mood
    rect(g, skin, 14, 6, 6, 5);
    rect(g, tone(skin, -0.25), 14, 10, 6, 1);
    rect(g, skin, 20, 8, 1, 2);
    if (mood === 'dead') {
      rect(g, P.ink, 17, 7, 2, 1);
      rect(g, P.ink, 17, 10, 2, 1);
    } else {
      rect(g, P.ink, 17, 7, 1, mood === 'shock' ? 3 : 2);
      rect(g, tone(skin, -0.5), 17, 10, mood === 'shock' ? 2 : 3, 1);
    }
  }
}

/** Where the two horns of the horned crest stand: [x, which way the tip leans]. */
const CREST_HORNS = [
  [10, -1],
  [19, 1],
];

/** The crest on top of the helm: a ridge, horns or wings. @param {KnightPaint} k */
function paintCrest({ g, helm, look }) {
  if (look.crest === CREST.ridge) {
    rect(g, helm.hi, 12, look.helm === HELM.pointed ? 1 : 2, 6, 1);
    rect(g, helm.mid, 10, 3, 2, 2);
    rect(g, helm.lo, 9, 4, 1, 3);
  } else if (look.crest === CREST.horns) {
    for (const [x, lean] of CREST_HORNS) {
      rect(g, P.cream, x, 2, 2, 3);
      rect(g, P.cream, x + lean, 0, 2, 3);
      rect(g, tone(P.cream, -0.3), x, 4, 2, 1);
    }
  } else if (look.crest === CREST.wings) {
    rect(g, P.cream, 8, 3, 4, 2);
    rect(g, P.cream, 6, 1, 4, 2);
    rect(g, P.cream, 5, 0, 2, 1);
    rect(g, tone(P.cream, -0.25), 9, 5, 3, 1);
    rect(g, tone(P.cream, -0.25), 7, 3, 2, 1);
  }
}

/** Gold bands round a helm from the shop. @param {KnightPaint} k */
function paintHelmTrim({ g, look }) {
  const great = look.helm === HELM.great;
  rect(g, GOLD, great ? 10 : 11, 5, great ? 11 : 10, 1);
  rect(g, GOLD, great ? 10 : 11, 12, great ? 11 : 9, 1);
}

/** The pauldron, then the lance arm: upper arm, forearm, gauntlet. @param {KnightPaint} k */
function paintArm({ g, body, limbs, broad, has }) {
  rect(g, body.mid, 10 - broad, 12 - broad, 6 + broad, 4 + broad);
  rect(g, body.hi, 11 - broad, 12 - broad, 4 + broad, 1);
  rect(g, body.lo, 10 - broad, 15, 6 + broad, 1);
  if (has('plate')) rect(g, GOLD, 10 - broad, 14, 6 + broad, 1);
  rect(g, limbs.mid, 13, 16, 3, 3);
  rect(g, limbs.mid, 15, 17, 5, 3);
  rect(g, limbs.hi, 15, 17, 4, 1);
  rect(g, limbs.lo, 13, 19, 7, 1);
  rect(g, limbs.deep, 19, 16, 3, 4);
  rect(g, limbs.lo, 19, 16, 2, 1);
}

/** A heater shield in the second colour with a cream cross: narrow, so the mount's head and neck show past it. @param {KnightPaint} k */
function paintShield({ g, accent, limbs }) {
  fillPath(g, limbs.deep, [17, 12, 25, 12, 25, 21, 21, 26, 17, 21]);
  fillPath(g, accent, [18, 13, 24, 13, 24, 20.5, 21, 24.5, 18, 20.5]);
  rect(g, P.cream, 20, 14, 2, 9);
  rect(g, P.cream, 19, 16, 5, 2);
  rect(g, tone(accent, -0.3), 18, 13, 1, 7);
}

/**
 * One frame of the knight, back to front.
 * @param {KnightPaint} k
 * @param {string} stance  one of RIDER_STANCES
 */
function paintKnight(k, stance) {
  if (stance === 'lean') k.g.transform(1, 0, LEAN_SHEAR, 1, LEAN_SHIFT, 0);
  if (stance === 'duck') k.g.translate(0, DUCK_DROP);
  if (k.has('cape')) paintCape(k);
  if (k.has('plume')) paintPlume(k);
  paintLeg(k);
  paintSurcoat(k);
  paintBreastplate(k);
  paintHelm(k);
  paintVisor(k);
  paintCrest(k);
  if (k.has('helm')) paintHelmTrim(k);
  paintArm(k);
  if (k.has('shield')) paintShield(k);
}

/**
 * The sprite sheet of one knight: nine frames, see riderFrame(). Returns the texture key.
 * @param {TextureHost} scene
 * @param {string} color  the player's colour
 * @param {string} accent  the player's second colour
 * @param {GearKey[]} [gear]  what the knight has bought
 * @param {Partial<Look> | null} [look]
 */
export function riderTexture(scene, color, accent, gear = [], look = null) {
  const clean = cleanLook(look);
  /** @param {GearKey} key */
  const has = (key) => gear.includes(key);
  const metal = METALS[clean.metal];
  const key = `jr6_${color}${accent}${[...gear].sort().join('')}${LOOK_KEYS.map((k) => clean[k]).join('')}`;
  const frames = RIDER_STANCES.length * RIDER_MOODS.length;
  return inkedSheet(scene, key, RW, RH, frames, (g, frame) => {
    const stance = RIDER_STANCES[Math.floor(frame / RIDER_MOODS.length)];
    const mood = RIDER_MOODS[frame % RIDER_MOODS.length];
    paintKnight(
      {
        g,
        color,
        accent,
        look: clean,
        has,
        helm: has('helm') ? polished(metal) : metal,
        body: has('plate') ? polished(metal) : metal,
        limbs: metal,
        skin: SKIN_TONES[hashStr(color) % SKIN_TONES.length],
        broad: clean.build === BROAD_BUILD ? 1 : 0,
        mood,
      },
      stance,
    );
  });
}
