// @ts-check
// The mount, drawn from its genome, so every child of every pairing has a picture. Body, neck and head come
// from geom() in the model; legs, tail, shell, wing, ears and horns scale with their genes; the coat is one of
// PARTS.coat.
import { tone } from '../../lib/creature.js';
import { P } from '../../shared/palette.js';
import { geom, hashStr, isSlug, GENES, PARTS } from '../../shared/joust-model.js';
import { MW, MH, TAU, BONE, BONE_DARK, layer, sheet } from './canvas.js';
import { POSTURE, HOPPER_HOP, posture } from './posture.js';
import { planLegs, paintLegs } from './legs.js';
import { ELEPHANT_TRUNK, planHead, paintFace } from './heads.js';
import { paintSkin } from './coats.js';
import { finish } from './finish.js';
import {
  BAT_WING,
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
/** The far ear and horn stand this far from the near ones (ears forward, horns back). */
const FAR_EAR_OFFSET = 1.8;
const FAR_HORN_OFFSET = -1.6;
const NEAR_HORN_OFFSET = 0.8;

/**
 * How far one run cycle carries a mount, in track units.
 * @param {Genome} genome
 */
export const stride = (genome) => (isSlug(genome) ? SLUG_STRIDE : SHORT_STRIDE + genome.legs * LEG_STRIDE);

/**
 * How much the saddle bobs with the mount in a frame, in art pixels (up is positive). Slugs glide and hoppers
 * get their bounce from the stage.
 * @param {Genome} genome
 * @param {number} frame
 */
export const mountBob = (genome, frame) =>
  frame === 0 || isSlug(genome) || genome.hop > HOPPER_HOP
    ? 0
    : Math.abs(Math.sin(((frame - 1) / RUN_FRAMES) * 2 * Math.PI)) * BOB_HEIGHT;

/** Everything in a genome that shows: the genes, the parts and both colours. Name and generation do not. */
const VISIBLE_KEYS = /** @type {(keyof Genome)[]} */ ([...GENES, ...Object.keys(PARTS), 'c1', 'c2']);

/**
 * The texture key of a genome: two mounts that look the same share one sprite sheet.
 * @param {Genome} genome
 */
export const mountKey = (genome) => {
  const looks = VISIBLE_KEYS.map((key) => genome[key]);
  return 'jm7_' + hashStr(looks.join('|')).toString(36);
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
 * Everything the paint steps need to know about one frame of one mount, worked out once.
 * @param {Layer} g  the frame to paint on
 * @param {Genome} genome
 * @param {number} frame  0 standing, 1..4 the run cycle
 * @returns {MountPaint}
 */
function mountPaint(g, genome, frame) {
  const geo = geom(genome);
  const running = frame > 0;
  const phase = running ? (frame - 1) / RUN_FRAMES : 0;
  const sway = Math.sin(phase * TAU);
  const bob = mountBob(genome, frame);
  const build = POSTURE[genome.build] ? genome.build : 'round';
  const hopper = genome.hop > HOPPER_HOP && !geo.slug;
  const is = {
    hopper,
    bird: !genome.quad && !hopper,
    column: build === 'box',
    deer: build === 'deer',
    cat: build === 'cat',
    low: build === 'low',
    elephant: genome.trunk > ELEPHANT_TRUNK,
    bat: genome.wing > BAT_WING && genome.head !== 'beak',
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
    halfLength: geo.hl + geo.rb * 0.7,
    build,
    is,
    posture: posture(genome),
    tilt: { angle, cos: Math.cos(angle), sin: Math.sin(angle) },
    colours: mountColours(genome),
  };
  return { ...body, g, thin: layer(MW, MH), head: planHead(body), legs: planLegs(body) };
}

/**
 * Paint one frame of a mount, back to front.
 * @param {MountPaint} paint
 */
export function paintMount(paint) {
  const { genome, is, colours } = paint;

  // behind the body: far legs, far wing, tail, far ear and horn
  paintLegs(paint, true);
  paintBatWing(paint, 4, 1, tone(colours.coat, -0.6));
  paintTail(paint);
  paintEar(paint, FAR_EAR_OFFSET, colours.dark);
  paintHorns(paint, FAR_HORN_OFFSET, BONE_DARK);

  // the body itself: neck, torso, coat and head
  paintSkin(paint);

  // on the body
  paintSpikes(paint);
  paintFoldedWing(paint);
  paintBatWing(paint, 0, 0, colours.dark, tone(colours.coat, -0.62));
  paintShell(paint);
  paintEar(paint, 0, is.elephant ? colours.shade : colours.head, genome.c2);
  paintHorns(paint, NEAR_HORN_OFFSET, BONE);
  paintElephantEar(paint);
  paintBeard(paint);
  paintTrunk(paint);
  paintTusk(paint);
  paintNoseHorn(paint);
  paintFace(paint);

  // in front: near legs and the pincer
  paintLegs(paint, false);
  paintClaw(paint);
}

/**
 * The sprite sheet for one genome (made once, then reused by key). Returns the texture key.
 * @param {TextureHost} scene
 * @param {Genome} genome
 */
export function mountTexture(scene, genome) {
  return sheet(scene, mountKey(genome), MW, MH, MOUNT_FRAMES, (g, frame) => {
    const paint = mountPaint(g, genome, frame);
    paintMount(paint);
    return finish(g, paint.thin);
  });
}
