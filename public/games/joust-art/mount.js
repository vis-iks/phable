// @ts-check
// The mount, drawn from its genome, so every child of every pairing has a picture. Body, neck and head come
// from geom() in the model; legs, tail, shell, wing, ears and horns scale with their genes; the coat is one of
// PARTS.coat.
import { tone } from '../../lib/creature.js';
import { P } from '../../shared/palette.js';
import { geom, hashStr, isSlug, isWheeled, GENES, PARTS } from '../../shared/joust-model.js';
import { riderSpace, shownFeatures } from './places.js';
import { MW, MH, TAU, BONE, BONE_DARK, canvasX, canvasY, layer, sheet } from './canvas.js';
import {
  paintAntenna,
  paintArm,
  paintJet,
  paintJetFlame,
  paintLampEye,
  paintPogoLegs,
  paintWheels,
} from './bionic.js';
import { liveParts } from './parts.js';
import { POSTURE, HOPPER_HOP, posture } from './posture.js';
import { planLegs, paintLegs } from './legs.js';
import { eyePoint, planHead, paintFace } from './heads.js';
import { paintSkin } from './coats.js';
import { finish } from './finish.js';
import {
  BAT_WING,
  FAR_BAT_WING,
  FAR_EAR_OFFSET,
  FAR_HORN_OFFSET,
  NEAR_HORN_OFFSET,
  paintBatWing,
  paintBeard,
  paintClaw,
  paintEar,
  paintElephantEar,
  paintFoldedWing,
  paintHorns,
  paintNoseHorn,
  paintShell,
  paintSpikes,
  paintTail,
  paintTrunk,
  paintTusk,
} from './extras.js';

/** @typedef {import('../../shared/joust-types.js').Genome} Genome */
/** @typedef {import('../../shared/joust-types.js').Layer} Layer */
/** @typedef {import('../../shared/joust-types.js').TextureHost} TextureHost */
/** @typedef {import('../../shared/joust-types.js').MountBody} MountBody */
/** @typedef {import('../../shared/joust-types.js').MountPaint} MountPaint */
/** @typedef {import('../../shared/joust-types.js').MountPlan} MountPlan */
/** @typedef {import('../../shared/joust-types.js').LiveMount} LiveMount */
/** @typedef {import('../../shared/joust-types.js').MountColours} MountColours */

/** Frames in a mount's sprite sheet: frame 0 standing, then one run cycle. */
export const MOUNT_FRAMES = 5;
const RUN_FRAMES = MOUNT_FRAMES - 1;

/** A slug's stride, and the shortest and the extra stride of an animal with legs (the longest legs get both). */
const SLUG_STRIDE = 2.5;
const SHORT_STRIDE = 4;
const LEG_STRIDE = 8;
/** How far a walker's saddle rises between footfalls, in art pixels. */
const BOB_HEIGHT = 1.1;
/** How far a hopper sits up, in radians per unit of geom().sit: on two legs, on four, and everything else. */
const SIT_TILT = { hopperOnTwo: 0.25, hopperOnFour: 0.22, walker: 0.13 };
/** A bat is mostly wing: the straight part of its body is drawn this much shorter. */
const BAT_BODY = 0.45;
/** A pixel of a finished frame is part of the animal when its alpha is above this (of 255). */
const SOLID_ALPHA = 128;
/** The live mounts made so far are remembered by key, up to this many. */
const MAX_LIVE_MOUNTS = 64;

/**
 * How far one run cycle carries a mount, in track units.
 * @param {Genome} genome
 */
export const stride = (genome) => (isSlug(genome) ? SLUG_STRIDE : SHORT_STRIDE + genome.legs * LEG_STRIDE);

/**
 * How much the saddle bobs with the mount in a frame, in art pixels (up is positive). Slugs glide, wheels roll
 * and hoppers get their bounce from the stage.
 * @param {Genome} genome
 * @param {number} frame
 */
export const mountBob = (genome, frame) =>
  frame === 0 || isSlug(genome) || isWheeled(genome) || genome.hop > HOPPER_HOP
    ? 0
    : Math.abs(Math.sin(((frame - 1) / RUN_FRAMES) * 2 * Math.PI)) * BOB_HEIGHT;

/** Everything in a genome that can show: the genes, the parts and both colours. Name and generation do not. */
const VISIBLE_KEYS = /** @type {(keyof Genome)[]} */ ([...GENES, ...Object.keys(PARTS), 'c1', 'c2']);

/**
 * The texture key of a genome: two mounts that look the same share one sprite sheet.
 * @param {Genome} genome
 */
export const mountKey = (genome) => {
  const looks = VISIBLE_KEYS.map((key) => genome[key]);
  return 'jm9_' + hashStr(looks.join('|')).toString(36);
};

/**
 * The colours of this animal. A web-footed animal has orange legs; a bare one shows its second colour on legs,
 * neck and head.
 * @param {Genome} genome
 * @returns {MountColours}
 */
function mountColours(genome) {
  const coat = genome.c1;
  const bare = genome.coat === 'bare';
  let limb = coat;
  if (genome.feet === 'web') limb = P.orange;
  else if (bare) limb = genome.c2;
  return {
    coat,
    shade: tone(coat, -0.2),
    dark: tone(coat, -0.42),
    head: bare ? genome.c2 : coat,
    limb,
    limbFar: tone(limb, -0.42),
  };
}

/**
 * One frame of one mount, planned: everything the paint steps and the live parts need to know, worked out
 * once.
 * @param {Genome} genome
 * @param {number} frame  0 standing, 1..4 the run cycle
 * @returns {MountPlan}
 */
function mountPlan(genome, frame) {
  const geo = geom(genome);
  const running = frame > 0;
  const phase = running ? (frame - 1) / RUN_FRAMES : 0;
  const sway = Math.sin(phase * TAU);
  const bob = mountBob(genome, frame);
  const build = POSTURE[genome.build] ? genome.build : 'round';
  const hopper = genome.hop > HOPPER_HOP && !geo.slug;
  const shown = shownFeatures(genome);
  const is = {
    hopper,
    slug: geo.slug,
    bird: !genome.quad && !hopper && !geo.slug,
    column: build === 'box',
    deer: build === 'deer',
    cat: build === 'cat',
    low: build === 'low',
    elephant: shown.elephant,
    bat: shown.wing > BAT_WING && genome.head !== 'beak',
  };
  let tiltPerSit = SIT_TILT.walker;
  if (hopper) tiltPerSit = genome.quad ? SIT_TILT.hopperOnFour : SIT_TILT.hopperOnTwo;
  const angle = geo.sit * tiltPerSit;
  /** @type {MountBody} */
  const body = {
    genome,
    geo,
    running,
    phase,
    sway,
    kick: running ? (sway + 1) / 2 : 0,
    bob,
    cy: geo.cy + bob,
    halfLength: (is.bat ? geo.hl * BAT_BODY : geo.hl) + geo.rb * 0.7,
    build,
    is,
    posture: posture(genome),
    tilt: { angle, cos: Math.cos(angle), sin: Math.sin(angle) },
    colours: mountColours(genome),
    shown,
    space: riderSpace(genome),
  };
  return { ...body, head: planHead(body), legs: planLegs(body) };
}

/**
 * Where the eye of a standing mount is on its canvas, for whoever wants to close it for a blink (the breeding
 * page does): the corner and the size of the eye in canvas pixels, and the colour of the skin round it. Null
 * for eyes on stalks.
 * @param {Genome} genome
 * @returns {{ x: number, y: number, width: number, height: number, skin: string } | null}
 */
export function mountEye(genome) {
  const plan = mountPlan(genome, 0);
  const at = eyePoint(plan);
  if (!at) return null;
  const x = Math.round(canvasX(at[0]));
  const y = Math.round(canvasY(at[1]));
  const skin = plan.colours.head;
  // a frog's eye is a white ball with a pupil (see eye() in canvas.js)
  if (genome.head === 'wide') return { x: x - 1, y: y - 1, width: 3, height: 3, skin };
  return { x, y, width: plan.head.big ? 2 : 1, height: 2, skin };
}

/**
 * The legs of one side, or what the workshop fitted in their place: wheels, or pogo springs.
 * @param {MountPaint} paint
 * @param {boolean} far
 */
function paintLimbs(paint, far) {
  const { under } = paint.shown;
  if (under === 'wheels') paintWheels(paint, far);
  else if (under === 'springs') paintPogoLegs(paint, far);
  else paintLegs(paint, far);
}

/**
 * Paint one frame of a mount, back to front.
 * @param {MountPaint} paint
 */
export function paintMount(paint) {
  const { genome, is, colours } = paint;

  // behind the body: far legs, far pincer, far wing, tail, far ear and horn
  paintLimbs(paint, true);
  paintClaw(paint, true);
  paintBatWing(paint, true, tone(colours.coat, FAR_BAT_WING.darker));
  paintTail(paint);
  paintJetFlame(paint);
  paintEar(paint, FAR_EAR_OFFSET, colours.dark);
  paintHorns(paint, FAR_HORN_OFFSET, BONE_DARK);

  // the body itself: neck, torso, coat and head
  paintSkin(paint);

  // on the body
  paintSpikes(paint);
  paintFoldedWing(paint);
  paintBatWing(paint, false, colours.dark, tone(colours.coat, -0.62));
  paintShell(paint);
  paintJet(paint);
  paintEar(paint, 0, is.elephant ? colours.shade : colours.head, genome.c2);
  paintHorns(paint, NEAR_HORN_OFFSET, BONE);
  paintElephantEar(paint);
  paintBeard(paint);
  paintTrunk(paint);
  paintTusk(paint);
  paintNoseHorn(paint);
  paintFace(paint);
  paintLampEye(paint);
  paintAntenna(paint);

  // in front: near legs, the pincer and the claw arm
  paintLimbs(paint, false);
  paintClaw(paint);
  paintArm(paint);
}

/**
 * Paint one finished frame of a mount on a fresh layer and return its canvas.
 * @param {Genome} genome
 * @param {number} frame
 * @param {boolean} live  leave out the parts that the live layer draws
 */
function paintFrame(genome, frame, live) {
  const g = layer(MW, MH);
  const thin = layer(MW, MH);
  paintMount({ ...mountPlan(genome, frame), g, thin, live });
  return finish(g, thin);
}

/**
 * The sprite sheet for one genome, the whole animal with every part painted at rest (made once, then reused by
 * key). This is the picture for icons and the contact sheet. Returns the texture key.
 * @param {TextureHost} scene
 * @param {Genome} genome
 */
export function mountTexture(scene, genome) {
  return sheet(scene, mountKey(genome), MW, MH, MOUNT_FRAMES, (_, frame) => paintFrame(genome, frame, false));
}

/**
 * Which pixels of a finished frame are part of the animal: 1 for solid, 0 for empty.
 * @param {HTMLCanvasElement} canvas
 */
function solidPixels(canvas) {
  const context = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  const data = context.getImageData(0, 0, MW, MH).data;
  const mask = new Uint8Array(MW * MH);
  for (let i = 0; i < mask.length; i++) mask[i] = data[i * 4 + 3] > SOLID_ALPHA ? 1 : 0;
  return mask;
}

/** @type {Map<string, LiveMount>} */
const liveMounts = new Map();

/**
 * A mount for the track: a sprite sheet without the parts that are alive (trunk, tail, long ears, horns,
 * antlers, wings, claw arm, antenna, flame), those parts as specs for the live layer (joust.live.js), and
 * where the body is in each frame. Made once per genome, then reused by key.
 * @param {TextureHost} scene
 * @param {Genome} genome
 * @returns {LiveMount}
 */
export function liveMount(scene, genome) {
  const key = mountKey(genome) + '_live';
  const known = liveMounts.get(key);
  // the sheet lives in the scene: after a new game has started it has to be painted again
  if (known && scene.textures.exists(key)) return known;
  const frames = Array.from({ length: MOUNT_FRAMES }, (_, frame) => paintFrame(genome, frame, true));
  sheet(scene, key, MW, MH, MOUNT_FRAMES, (_, frame) => frames[frame]);
  const plans = frames.map((_, frame) => mountPlan(genome, frame));
  const mount = { key, parts: liveParts(plans), masks: frames.map(solidPixels) };
  if (liveMounts.size >= MAX_LIVE_MOUNTS) liveMounts.clear();
  liveMounts.set(key, mount);
  return mount;
}
