// @ts-check
/* global Phaser */
// Tiny Joust on Phaser: the table is a stack of grassy lanes; every pair charges at once. Mount, saddle,
// knight and lance are separate sprites from joust.art.js put together by the rig (joust-art/rig.js), and the duel is played
// back from the server clock (joust.ui.js pose()). Over every mount lies its live layer (joust.live.js): trunk,
// tail, ears, horns, wings and the like, moved by this phone alone and told here what the mount is doing.
//
// The fitting room, which only this phone shows, is drawn by joust.room.js, and the other beats of the game
// (the how-to, who rides against whom, the timing cue of the charge, the result, the ceremony) by joust.hud.js.
// What a hit leaves behind (droplets in the air, stains on the field) comes from joust.blood.js.
//
// All lengths here are mm on the table (world) or mm on this phone's screen (the HUD).
import { initKit, tickKit, word, burst, shout, pill, card, hex } from '../lib/kit.js';
import { WORLDS } from '../shared/palette.js';
import * as A from './joust.art.js';
import { makeLive } from './joust.live.js';
import {
  stats,
  geom,
  starter,
  bloodLevel,
  TRACK,
  LANCE,
  SHOULDER,
  COUCH,
  QUINTAIN,
} from '../shared/joust-model.js';
import {
  ui,
  pose,
  sync,
  verdict,
  carryAngle,
  trackLayout,
  lanePlaces,
  meetOf,
  TRACK_MARGIN,
} from './joust.ui.js';
import { makeRoom, drawRoom } from './joust.room.js';
import { drawBeats, playBeats, shownScore } from './joust.hud.js';
import { spatter, stains, markPlaces, dropAt, bloodColour, SETTLE_SECONDS } from './joust.blood.js';
import { toggleMute, silence } from './joust.sound.js';
import { PIXEL_FONT, accentFor, originOf, scaleOf, secondsSince, showLiveMount } from './joust.sprites.js';

/** @typedef {import('../shared/joust-types.js').Frame} Frame */
/** @typedef {import('../shared/joust-types.js').JoustState} JoustState */
/** @typedef {import('../shared/joust-types.js').JoustPlayer} JoustPlayer */
/** @typedef {import('../shared/joust-types.js').Genome} Genome */
/** @typedef {import('../shared/joust-types.js').Pose} Pose */
/** @typedef {import('../shared/joust-types.js').Side} Side */
/** @typedef {import('../shared/joust-types.js').Rect} Rect */
/** @typedef {import('../shared/joust-types.js').Panel} Panel */
/** @typedef {import('../shared/joust-types.js').View} View */
/** @typedef {import('../shared/joust-types.js').Duel} Duel */
/** @typedef {import('../shared/joust-types.js').Lane} Lane */
/** @typedef {import('./joust.blood.js').Drop} Drop */
/** @typedef {import('./joust.live.js').LiveLayer} LiveLayer */
/** @typedef {import('./joust.live.js').LiveStep} LiveStep */
/** @typedef {import('phaser').GameObjects.Image} Image */
/** @typedef {import('phaser').GameObjects.Graphics} Graphics */
/** @typedef {import('phaser').GameObjects.Container} Container */
/** @typedef {import('phaser').GameObjects.GameObject} GameObject */
/** @typedef {import('./joust.sprites.js').Word} Word */
/** @typedef {import('./joust.room.js').Room} Room */
/**
 * The sprites of one knight on the table, and what they showed last.
 * @typedef {Object} Jouster
 * @property {string} id  the player
 * @property {Side} side
 * @property {number} lane
 * @property {Image} mount
 * @property {Image} live  the live parts of the mount, exactly over it
 * @property {LiveLayer} liveLayer
 * @property {Image} saddle
 * @property {Image} rider
 * @property {Image} lance
 * @property {Image} grip  the near end of the lance with the knight's fist round it, over the knight
 * @property {Word} label
 * @property {string} color  the player's colour
 * @property {string} accent  the player's second colour
 * @property {boolean} fired  the clash effects of this duel have been shown
 * @property {boolean} met  the dust of the meet has been shown
 * @property {number} flashUntil  the knight is drawn white until then (he was just hit), ms
 * @property {string} labelText
 * @property {number} punch  how far the knight is knocked back by a blow he survived, fading
 * @property {number} seenAt  when this knight was last drawn, ms
 * @property {number} seenX  where his mount was then, track units
 * @property {string} [mountKey]  texture key of the whole mount on show
 * @property {string} [sheetKey]  texture key of its sheet without the live parts
 * @property {string} [riderLook]  gear and look the rider texture was made for
 * @property {string} [riderKey]  texture key of the rider on show
 * @property {string} [lanceKey]  texture key of the lance on show: with a pennant or without
 * @property {string} [gripKey]  texture key of the grip on show
 */
/**
 * One line of the scoreboard, and where it was last put.
 * @typedef {{ word: Word, x: number, y: number }} ScoreRow
 */
/**
 * Everything this stage keeps between frames.
 * @typedef {Object} JoustStage
 * @property {string} blank  texture key of the mount shown before anything is known
 * @property {Graphics} laneGraphics  grass, track and tufts of every lane
 * @property {Jouster[]} jousters
 * @property {GameObject[]} decor  tilts, pennants and quintains
 * @property {Record<number, Image>} quintains  the quintain of each practice lane, by lane
 * @property {Image | null} stainImage  the stains of the field, baked into one picture under the mounts
 * @property {string} stainKey  what that picture was baked from
 * @property {Map<number, { seed: number, drops: Drop[], sprites: Image[] }>} flying  the droplets in the
 *   air right now, by lane
 * @property {string} worldKey  the size of the table the lanes were drawn for
 * @property {string} laneKey  the pairings the sprites were built for
 * @property {string} cardKey  the title card on show
 * @property {Room} room  the fitting room (joust.room.js)
 * @property {ScoreRow[]} scoreRows  the lines of the scoreboard made so far, top score first
 * @property {{ set(label: string, color: string): void, hide(): void }} pill  my name and score
 */
/**
 * The Phaser scene as lib/stage.js and the kit set it up, plus this game's own state.
 * @typedef {import('phaser').Scene & {
 *   world: Container,
 *   ui: Container,
 *   stuff: Container,
 *   over: Container,
 *   letters: Word[],
 *   kitFont: typeof PIXEL_FONT,
 *   joust: JoustStage,
 * }} JoustScene
 */

const WORLD = WORLDS.joust;
/** The Phaser scene of the game: what the client asks to create and update. */
export const stage = { background: WORLD.a, create, update, destroy: silence };

// ---------------------------------------------------------------- layout and colours
/** The tip of a lance carried upright stays this many track units below the top of its lane. */
const LANE_HEADROOM = 1;
/** The tilt fence leaves this many track units free at each end. */
const TILT_INSET = 18;
/** The scoreboard shows this many players at most, in letters this high (mm), this far apart. */
const SCORE_ROWS = 8;
const SCORE_SIZE = 3.6;
const SCORE_STEP = 5;
/** A mount on the table breathes: this many ms per radian, this many track units up and down. */
const BREATH_MS = 420;
const BREATH_HEIGHT = 0.12;
/** The pennant on a lance flutters faster at a run: ms per shape. */
const PENNANT_MS_RUNNING = 90;
const PENNANT_MS_STANDING = 260;
/** A knight this many track units higher than he sits in the saddle is flying. */
const AIRBORNE_HEIGHT = 3;
/** How much a charging knight leans, radians. */
const CHARGE_LEAN = 0.07;
/** A knight who takes a blow and stays on is knocked back this far (track units), fading by PUNCH_FADE a frame. */
const PUNCH = 2.2;
const PUNCH_FADE = 0.86;
const PUNCH_TILT = 0.12;
/** The clash effects are only shown to phones that see the impact within this many seconds. */
const CLASH_WINDOW = 1.2;
/** In a top lane higher than `lane` mm the names are `y` mm down, under the buttons of the phone. */
const LABEL_CLEAR = { lane: 36, y: 12.5 };
/** While the knights hold still at the meet they tremble by this much, track units. */
const STOP_TREMBLE = 0.18;
/** A knight who has just been hit is drawn white for this long, ms. */
const FLASH_MS = 90;
/** Sparks, splinters and dust at the meet: how many pieces, by how hard the hit was (bloodLevel). */
const SPARKS = [0, 6, 12, 20];
const SPLINTERS = [0, 4, 8, 12];
const DUST = 7;
/** The stains are baked at this many canvas pixels per mm, on a canvas of at most this many pixels a side. */
const STAIN_RES = 3;
const STAIN_CANVAS_MAX = 2048;
const STAIN_TEXTURE = 'j_stains';
/** How a duel ended for each side, as far as the mounts show it: both lose a tie, nobody wins a pass. */
const FORTUNES = /** @type {Record<string, Record<Side, 'win' | 'loss' | null>>} */ ({
  a: { a: 'win', b: 'loss' },
  clashA: { a: 'win', b: 'loss' },
  b: { a: 'loss', b: 'win' },
  clashB: { a: 'loss', b: 'win' },
  tie: { a: 'loss', b: 'loss' },
  pass: { a: null, b: null },
  practice: { a: null, b: null },
});

const SAND = 0xf6e3c0;
const WOOD_SPLINTER = 0xc89a6a;
const GRASS_TUFT = 0x58c98b;
const TEXT_LIGHT = '#ffffff';
const TEXT_YELLOW = '#ffd84d';

// ---------------------------------------------------------------- setting up
/**
 * Called once by lib/stage.js when the scene starts.
 * @param {JoustScene} scene
 * @param {Frame} f
 */
function create(scene, f) {
  // every word of this game is in the pixel font, the title cards and the name pill too
  scene.kitFont = PIXEL_FONT;
  initKit(scene, f, WORLD);
  const blank = A.mountTexture(scene, starter('goose'));
  A.tiltTexture(scene);
  A.quintainTexture(scene);
  ui.onMute = toggleMute;
  const laneGraphics = scene.add.graphics();
  scene.world.addAt(laneGraphics, 1);
  // the fitting room first, so that the name pill and the scoreboard lie over it
  const room = makeRoom(scene);
  scene.joust = {
    blank,
    laneGraphics,
    jousters: [],
    decor: [],
    quintains: {},
    stainImage: null,
    stainKey: '',
    flying: new Map(),
    worldKey: '',
    laneKey: '',
    cardKey: '',
    room,
    scoreRows: [],
    pill: pill(scene),
  };
}

/**
 * Paint the lanes: every other one a shade darker, a sandy track and a few tufts of grass.
 * @param {JoustScene} scene
 * @param {{ w: number, h: number }} world
 * @param {number} laneCount
 * @param {number} need  how high the lanes have to be for this round's mounts, track units
 */
function drawLanes(scene, world, laneCount, need) {
  const g = scene.joust.laneGraphics.clear();
  const layout = trackLayout(world, laneCount, need);
  for (let i = 0; i < laneCount; i++) {
    if (i % 2) g.fillStyle(hex(WORLD.b), 0.55).fillRect(0, i * layout.laneHeight, world.w, layout.laneHeight);
    const groundY = layout.groundY(i);
    const sand = Math.min(4.2, layout.bottomY(i) - groundY + 0.8);
    g.fillStyle(SAND, 0.75).fillRoundedRect(4, groundY - 1.2, world.w - 8, sand, sand / 2.1);
    for (let tuft = 0; tuft < 14; tuft++) {
      // scattered, but the same on every phone
      const x = (((tuft * 37 + i * 13) % 100) / 100) * world.w;
      const y = Math.min(groundY + 4.5 + (tuft % 3) * 2, layout.bottomY(i) - 1.4);
      g.fillStyle(GRASS_TUFT, 0.9).fillRect(x, y, 0.8, 1.3);
    }
  }
}

/** @type {Side[]} */
const SIDES = ['a', 'b'];

/**
 * Make the sprites for this round's pairings: a tilt per lane, and for every knight a pennant at his end of
 * the lane, lance, mount, saddle, rider and name. Whatever was there before goes.
 * @param {JoustScene} scene
 * @param {JoustState} s
 * @param {{ w: number, h: number }} world
 * @param {number} laneCount
 */
function build(scene, s, world, laneCount) {
  const stageState = scene.joust;
  for (const jouster of stageState.jousters) {
    jouster.mount.destroy();
    jouster.live.destroy();
    jouster.saddle.destroy();
    jouster.rider.destroy();
    jouster.lance.destroy();
    jouster.grip.destroy();
    jouster.label.destroy();
  }
  stageState.decor.forEach((d) => d.destroy());
  stageState.decor = [];
  stageState.quintains = {};
  stageState.jousters = [];

  const layout = trackLayout(world, laneCount, s.need);
  const scale = layout.scale;
  /** A sprite on the table. @param {string} key @param {number} frame */
  const sprite = (key, frame) => {
    const image = scene.add.image(0, 0, key, frame);
    scene.stuff.add(image);
    return image;
  };

  s.lanes.forEach((lane, i) => {
    const groundY = layout.groundY(i);
    if (lane.b === null) {
      // a bye: no tilt, but a quintain to ride at
      const quintain = sprite('j_quintain', 0)
        .setOrigin(0.5, 1)
        .setScale(scale)
        .setPosition(TRACK_MARGIN + QUINTAIN.x * layout.full, groundY);
      stageState.decor.push(quintain);
      stageState.quintains[i] = quintain;
    } else {
      // the tilt runs the length of the table, however small the knights are drawn
      const tilt = scene.add
        .tileSprite(
          TRACK_MARGIN + TILT_INSET * layout.full,
          groundY,
          ((TRACK - 2 * TILT_INSET) * layout.full) / scale,
          A.TILT_H,
          'j_tilt',
          0,
        )
        .setOrigin(0, 1)
        .setScale(scale);
      scene.stuff.add(tilt);
      stageState.decor.push(tilt);
    }

    for (const side of SIDES) {
      const id = lane[side];
      if (!id) continue;
      const player = s.players.find((p) => p.id === id);
      if (!player) continue;
      const color = player.color;
      const accent = accentFor(player, s);
      const pennant = sprite(A.pennantTexture(scene, color), 0)
        .setOrigin(0.2, 1)
        .setScale(scale)
        .setFlipX(side === 'b')
        .setPosition(side === 'a' ? 5 : world.w - 5, groundY);
      stageState.decor.push(pennant);
      // the lance is made before the mount, so it passes the far side of the neck and the animal stays in view;
      // saddle, knight and lance are given their size every frame, from the mount they are on
      const lance = sprite(A.lanceTexture(scene, color), 0);
      const mount = sprite(stageState.blank, 0)
        .setOrigin(...originOf('mount'))
        .setScale(scale);
      // the live parts lie exactly over the mount, under saddle and knight
      const liveLayer = makeLive(scene, `jlive_${i}${side}`);
      const live = sprite(liveLayer.key, 0)
        .setOrigin(...originOf('live'))
        .setScale(scale);
      const saddle = sprite(A.saddleTexture(scene, color, accent), 0).setOrigin(...originOf('saddle'));
      const rider = sprite(A.riderTexture(scene, color, accent), 0).setOrigin(...originOf('rider'));
      // over the knight: his fist on the lance
      const grip = sprite(A.gripTexture(scene, color), 0);
      /** @type {Word} */
      const label = word(scene, scene.stuff, 0, 0, player.name, 3, TEXT_LIGHT);
      stageState.jousters.push({
        id,
        side,
        lane: i,
        mount,
        live,
        liveLayer,
        saddle,
        rider,
        lance,
        grip,
        label,
        color,
        accent,
        fired: false,
        met: false,
        flashUntil: 0,
        labelText: '',
        punch: 0,
        seenAt: 0,
        seenX: 0,
      });
    }
  });
}

// ---------------------------------------------------------------- every frame
/**
 * Called every frame by lib/stage.js.
 * @param {JoustScene} scene
 * @param {Frame} f
 */
function update(scene, f) {
  const s = f.state;
  const world = f.world;
  const view = f.surface?.view;
  if (!view) return;
  sync(f);
  const stageState = scene.joust;
  const laneCount = Math.max(1, s.lanes.length);

  // the table changed size, or the pairings or somebody's colour changed: start over
  const worldKey = `${Math.round(world.w)}x${Math.round(world.h)}x${laneCount}x${s.need}`;
  if (worldKey !== stageState.worldKey) {
    stageState.worldKey = worldKey;
    stageState.laneKey = '';
    drawLanes(scene, world, laneCount, s.need);
  }
  const pairs = s.lanes.map((lane) => lane.a + '/' + lane.b).join(',');
  const colours = s.players.map((p) => p.color).join(',');
  const laneKey = `${s.round}|${pairs}|${colours}`;
  if (laneKey !== stageState.laneKey) {
    stageState.laneKey = laneKey;
    build(scene, s, world, laneCount);
  }

  tickKit(scene, f);
  updateStains(scene, f);
  for (const jouster of stageState.jousters) updateJouster(scene, f, jouster, laneCount);
  const layout = trackLayout(world, laneCount, s.need);
  for (const [lane, quintain] of Object.entries(stageState.quintains)) {
    // the quintain stands where the lance will reach it; once hit, it is knocked round
    const duel = s.lanes[+lane]?.duel;
    if (duel) quintain.setX(lanePlaces(layout, meetOf(duel)).x('b', QUINTAIN.x));
    quintain.setFrame(duel?.a?.hit && f.now >= hitTime(duel) ? 1 : 0);
  }
  updateHud(scene, f, view);
}

/**
 * When the hit stop of a duel ends and everything flies: ms on the server clock.
 * @param {Duel | undefined} duel
 */
const hitTime = (duel) => (duel ? duel.t0 + duel.impactT * 1000 + COUCH.stopMs : Infinity);

// ---------------------------------------------------------------- blood: droplets in the air, stains on the field
/**
 * The duel of the round being played that a mark belongs to, if its droplets may still be in the air.
 * @param {JoustState} s
 * @param {number[]} mark
 */
function duelOfMark(s, mark) {
  if (mark[0] !== s.round) return undefined;
  const duel = s.lanes[mark[1]]?.duel;
  return duel && duel.seed === mark[4] ? duel : undefined;
}

/**
 * Keep the field as the marks of the duels say: the droplets of a duel just decided fly as sprites, and
 * once they have come to rest they are stains, baked with all the older ones into one picture that lies on
 * the ground under the mounts. The picture is only painted again when the stains change (a new duel has
 * settled, a new round has dried the old ones, the table changed), so five rounds of stains cost nothing
 * per frame. Everything follows from the marks in the state and the server clock: every phone shows the
 * same field, also one that has only just joined.
 * @param {JoustScene} scene
 * @param {Frame} f
 */
function updateStains(scene, f) {
  const s = f.state;
  const stageState = scene.joust;
  const world = f.world;
  const marks = s.marks || [];
  /** The marks whose droplets have come to rest. @type {number[][]} */
  const settled = [];
  const inAir = new Set();
  for (const mark of marks) {
    const seconds = (f.now - hitTime(duelOfMark(s, mark))) / 1000;
    if (seconds >= SETTLE_SECONDS || !duelOfMark(s, mark)) {
      settled.push(mark);
      continue;
    }
    inAir.add(mark[1]);
    if (seconds < 0) continue;
    let flight = stageState.flying.get(mark[1]);
    if (!flight || flight.seed !== mark[4]) {
      flight?.sprites.forEach((sprite) => sprite.destroy());
      const drops = spatter(mark);
      const sprites = drops.map((drop) => {
        const sprite = scene.add.image(0, 0, 'px').setTint(hex(bloodColour(drop.tone, 0)));
        scene.stuff.add(sprite);
        return sprite;
      });
      flight = { seed: mark[4], drops, sprites };
      stageState.flying.set(mark[1], flight);
    }
    const places = markPlaces(mark, world);
    flight.drops.forEach((drop, i) => {
      const at = dropAt(drop, places, seconds);
      const size = Math.max(0.5, drop.size * places.unit);
      flight.sprites[i].setVisible(!!at).setDisplaySize(size, size);
      if (at) flight.sprites[i].setPosition(at.x, at.y);
    });
  }
  for (const [lane, flight] of stageState.flying) {
    if (inAir.has(lane)) continue;
    flight.sprites.forEach((sprite) => sprite.destroy());
    stageState.flying.delete(lane);
  }

  const key = `${Math.round(world.w)}x${Math.round(world.h)}|${s.round}|${settled.map((mark) => mark[4]).join()}`;
  if (key === stageState.stainKey) return;
  stageState.stainKey = key;
  const res = Math.min(STAIN_RES, STAIN_CANVAS_MAX / Math.max(world.w, world.h));
  const width = Math.max(1, Math.ceil(world.w * res));
  const height = Math.max(1, Math.ceil(world.h * res));
  if (scene.textures.exists(STAIN_TEXTURE)) scene.textures.remove(STAIN_TEXTURE);
  const texture = scene.textures.createCanvas(STAIN_TEXTURE, width, height);
  stageState.stainImage?.destroy();
  stageState.stainImage = null;
  if (!texture) return;
  const g = texture.context;
  for (const stain of stains(settled, world, s.round)) {
    // hard pixels: every blot is a whole number of canvas pixels
    const size = Math.max(1, Math.round(stain.size * res));
    g.fillStyle = bloodColour(stain.tone, stain.age);
    g.fillRect(Math.round(stain.x * res - size / 2), Math.round(stain.y * res - size / 2), size, size);
  }
  texture.refresh();
  // over the lanes, under everything that stands on them
  stageState.stainImage = scene.add
    .image(0, 0, STAIN_TEXTURE)
    .setOrigin(0)
    .setScale(1 / res);
  scene.world.addAt(stageState.stainImage, 2);
}

/**
 * A knight waiting at his end of the lane, before the charge.
 * @param {Genome} g
 * @param {Side} side
 * @param {number} carry  the angle he carries his lance at
 * @returns {Pose}
 */
function standing(g, side, carry) {
  const saddle = stats(g).h;
  const x = side === 'a' ? 0 : TRACK;
  return {
    x,
    meetX: x,
    g,
    dir: side === 'a' ? 1 : -1,
    impact: false,
    stopped: false,
    t: -1,
    hit: false,
    hop: 0,
    running: false,
    couch: 0,
    rider: { x, y: saddle + A.SEAT_HEIGHT, rot: 0, down: false },
    lance: { x, y: saddle + SHOULDER, ang: carry, len: LANCE, broken: false },
  };
}

/**
 * Put the sprites of one knight where the duel has them right now.
 * @param {JoustScene} scene
 * @param {Frame} f
 * @param {Jouster} jouster
 * @param {number} laneCount
 */
function updateJouster(scene, f, jouster, laneCount) {
  const s = f.state;
  const lane = s.lanes[jouster.lane];
  if (!lane) return;
  const layout = trackLayout(f.world, laneCount, s.need);
  const { unit: mmPerUnit, scale } = layout;
  const groundY = layout.groundY(jouster.lane);
  const duel = lane.duel;
  const side = jouster.side;
  const player = s.players.find((p) => p.id === jouster.id);
  const startX = side === 'a' ? 0 : TRACK;
  const ridden = (duel && duel[side === 'a' ? 'ga' : 'gb']) || s.mounts[jouster.id] || starter('goose');
  // the lance is carried as upright as the lane allows: its tip stays out of the lane above
  const carry = carryAngle(A.handHeight(ridden) + stats(ridden).hop, layout.room - LANE_HEADROOM);
  // my own lance answers my finger at once: it follows the touches this phone has, not the server's echo
  const own = duel && jouster.id === f.me && ui.hold.key === duel.t0 ? ui.hold.events : undefined;
  const p = duel ? pose(duel, side, f.now, carry, own) : standing(ridden, side, carry);
  // where the lane has its knights: the run is stretched to the table, the meet is drawn true to scale
  const places = lanePlaces(layout, duel ? meetOf(duel) : null);
  /** Table x of this knight's mount when it is at track x `u`. @param {number} u */
  const tableX = (u) => places.x(side, u);
  /** Table x of something that has left the mount, at track x `u`: true to scale from where they met. @param {number} u */
  const looseX = (u) => tableX(p.meetX) + (u - p.meetX) * mmPerUnit;
  // holding still at the meet, trembling
  const tremble = p.stopped ? Math.sin(f.now / 11) * STOP_TREMBLE * mmPerUnit : 0;
  const genome = p.g;
  const saddleHeight = geom(genome).seatY / A.PX;
  const stance = p.rider.down || !p.running ? 'up' : 'lean';
  // where the pieces are on the mount, in art pixels (the same rig the contact sheet draws)
  const rig = A.rigOf(genome, p.rider.y, stance);
  const flip = p.dir < 0;
  const hop = p.hop;

  // the mount: its run cycle follows the ground it has covered
  let frame = 0;
  if (p.running) {
    const travelled = Math.abs(p.x - startX);
    frame = 1 + Math.floor(((travelled / A.stride(genome)) % 1) * (A.MOUNT_FRAMES - 1));
  }
  const bob = A.mountBob(genome, frame) / A.PX;
  const breath = p.running ? 0 : Math.sin(f.now / BREATH_MS + jouster.lane) * BREATH_HEIGHT;
  const result = (duel && duel.outcome && (side === 'a' ? duel.a : duel.b)) || null;
  // the moment the duel is decided, once, and only for phones that see it happen
  const clash = !!duel && !!result && !jouster.fired && p.impact && p.t - duel.impactT < CLASH_WINDOW;

  // the live parts feel how fast the mount is going, its hop, the hit, and how the duel ended
  const dt = secondsSince(f.now, jouster.seenAt);
  showLiveMount(scene, jouster, jouster.liveLayer, genome, {
    now: f.now,
    dt,
    frame,
    speed: dt ? ((p.x - jouster.seenX) * p.dir * A.PX) / dt : 0,
    running: p.running,
    lift: hop * A.PX,
    shock: clash,
    outcome: duel && duel.outcome && p.impact && !p.stopped ? FORTUNES[duel.outcome][side] : null,
  });
  jouster.seenAt = f.now;
  jouster.seenX = p.x;
  for (const image of [jouster.mount, jouster.live]) {
    image.setFlipX(flip).setPosition(tableX(p.x) + tremble, groundY - hop * mmPerUnit);
  }

  /** Table x of a place in the rig, for a piece that is at track x `u`. @param {number} u @param {number[]} at */
  const rigX = (u, at) => tableX(u) + tremble + p.dir * at[0] * scale;
  /** Table y of a place in the rig, riding the mount's hop and bob. @param {number[]} at @param {number} [lift] */
  const riding = (at, lift = 0) => groundY - at[1] * scale - (hop + bob + lift) * mmPerUnit;
  /** Table y of a height above the ground for a knight who has left the saddle. @param {number} y  track units */
  const flying = (y) => groundY - (y + hop) * mmPerUnit;
  // the saddle sits behind the middle of a shelled mount; the rider and the lance go with it
  jouster.saddle
    .setFlipX(flip)
    .setScale(...scaleOf(genome, 'saddle', scale))
    .setPosition(rigX(p.x, rig.saddle), riding(rig.saddle));

  // the knight
  const thrown = !!(result && p.impact && result.falls);
  let mood = 'normal';
  if (p.rider.down) mood = 'dead';
  else if (thrown || p.rider.y > saddleHeight + AIRBORNE_HEIGHT) mood = 'shock';
  jouster.punch *= PUNCH_FADE;
  const gear = s.gear?.[jouster.id] || [];
  const look = s.looks?.[jouster.id];
  const riderLook = gear.join() + JSON.stringify(look || 0);
  if (riderLook !== jouster.riderLook) {
    jouster.riderLook = riderLook;
    jouster.riderKey = A.riderTexture(scene, jouster.color, jouster.accent, gear, look);
  }
  jouster.rider
    .setTexture(/** @type {string} */ (jouster.riderKey), A.riderFrame(stance, mood))
    .setFlipX(flip)
    .setScale(...scaleOf(genome, 'rider', scale))
    .setPosition(
      (thrown ? looseX(p.rider.x) : rigX(p.rider.x, rig.rider)) - p.dir * jouster.punch * mmPerUnit,
      thrown ? flying(p.rider.y) : riding(rig.rider, breath),
    )
    .setRotation(
      -p.rider.rot * p.dir + (p.running ? CHARGE_LEAN * p.dir : 0) - jouster.punch * PUNCH_TILT * p.dir,
    );

  // a knight who has just been hit is white for a few frames
  if (f.now < jouster.flashUntil) jouster.rider.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
  else jouster.rider.clearTint();

  // the lance: gone once the knight is down, unless what is left of it is lying there. A knight who bought
  // the pennant flies it behind the tip
  const lanceKey = A.lanceTexture(scene, jouster.color, gear.includes('banner') ? jouster.accent : null);
  if (lanceKey !== jouster.lanceKey) {
    jouster.lanceKey = lanceKey;
    jouster.lance.setTexture(lanceKey, 0);
  }
  const metal = look?.metal || 0;
  const gripKey = A.gripTexture(scene, jouster.color, metal);
  if (gripKey !== jouster.gripKey) {
    jouster.gripKey = gripKey;
    jouster.grip.setTexture(gripKey, 0);
  }
  const lanceAngle = (p.lance.ang * Math.PI) / 180;
  const flutter = Math.floor(f.now / (p.running ? PENNANT_MS_RUNNING : PENNANT_MS_STANDING)) % 2 === 1;
  // the lance is in the knight's hand and goes where he goes, knocked back with him
  const handX = rigX(p.lance.x, rig.lance) - p.dir * jouster.punch * mmPerUnit;
  jouster.lance.setVisible(!p.rider.down || p.lance.broken).setFrame(A.lanceFrame(p.lance.broken, flutter));
  // a thrown knight has let go: no fist on what is left of the lance
  jouster.grip.setVisible(!thrown);
  for (const piece of /** @type {const} */ (['lance', 'grip'])) {
    jouster[piece]
      .setFlipX(flip)
      .setScale(...scaleOf(genome, piece, scale))
      .setOrigin(...originOf(piece, flip))
      .setPosition(thrown ? looseX(p.lance.x) : handX, thrown ? flying(p.lance.y) : riding(rig.lance, breath))
      .setRotation(-lanceAngle * p.dir);
  }

  // the meet, once: dust from under the hooves, whatever comes of it
  if (duel && p.impact && !jouster.met) {
    jouster.met = true;
    if (p.t - duel.impactT < CLASH_WINDOW) burst(scene, tableX(p.x), groundY, SAND, DUST, 14 * scale * 2, 3);
  }
  // the outcome, once: sparks and splinters by how hard the hit was, a white flash and a knock for whoever
  // took a blow, and one word for the lane. A miss has none of it.
  if (duel && result && !jouster.fired && p.impact) {
    jouster.fired = true;
    const other = side === 'a' ? duel.b : duel.a;
    if (clash && other) {
      const taken = bloodLevel(other, result);
      const chestY = groundY - (saddleHeight + 3) * mmPerUnit;
      if (taken) {
        burst(scene, tableX(p.x), chestY, 0xffffff, SPARKS[taken], 9 * mmPerUnit, 2.5 * mmPerUnit);
        jouster.flashUntil = f.now + FLASH_MS * (taken > 1 ? 1.5 : 1);
      }
      // my lance broke on him: splinters fly on from its tip, the way it was going
      if (result.hit) {
        const given = bloodLevel(result, other);
        const tipX = tableX(p.x) + p.dir * (LANCE + 1) * mmPerUnit;
        burst(scene, tipX, chestY, WOOD_SPLINTER, SPLINTERS[given], 7 * mmPerUnit, 3 * mmPerUnit);
      }
      if ((other.hit || other.gored) && !result.falls) jouster.punch = PUNCH;
      if (side === 'a') {
        const color =
          duel.outcome === 'pass' || (duel.outcome === 'practice' && !result.hit) ? TEXT_LIGHT : TEXT_YELLOW;
        const middle = duel.gb ? (places.x('a', p.meetX) + places.x('b', meetOf(duel).b)) / 2 : tableX(p.x);
        const size = Math.max(3.2, Math.min(5.5, layout.laneHeight / 6));
        shout(
          scene,
          middle,
          Math.max(groundY - 14 * mmPerUnit, jouster.lane * layout.laneHeight + size),
          verdict(duel),
          color,
          size,
        );
      }
    }
  }

  // the name in the corner of the lane, with what was just scored or whether the player has locked in
  let text;
  if (s.phase === 'result' && player) {
    text = `${player.name} +${player.gain}`;
  } else {
    const locked = s.phase === 'setup' && (side === 'a' ? lane.la : lane.lb);
    text = `${player?.name || ''}${locked ? ' READY' : ''}`;
  }
  if (text !== jouster.labelText) {
    jouster.labelText = text;
    jouster.label.setText(text);
  }
  const halfWidth = jouster.label.textWidth / 2;
  jouster.label.setPosition(
    side === 'a' ? 3 + halfWidth : f.world.w - 3 - halfWidth,
    // the top lane keeps its names clear of the buttons every phone has along its top edge
    jouster.lane * layout.laneHeight +
      (jouster.lane === 0 && layout.laneHeight > LABEL_CLEAR.lane
        ? LABEL_CLEAR.y
        : Math.min(4, layout.laneHeight * 0.12 + 1)),
  );
}

// ---------------------------------------------------------------- the HUD (this phone only)
/**
 * My name and score, the fitting room while I am choosing or waiting, the scoreboard, and the title cards.
 * @param {JoustScene} scene
 * @param {Frame} f
 * @param {View} view
 */
function updateHud(scene, f, view) {
  const s = f.state;
  const stageState = scene.joust;
  const me = s.players.find((p) => p.id === f.me);
  const room = stageState.room;
  const round = Math.max(1, s.round);
  if (me) stageState.pill.set(`${me.name} ${shownScore(room, f, me)}p  R${round}/${s.rounds}`, me.color);
  else stageState.pill.hide();
  const covered = drawRoom(scene, room, f, view, me, drawBeats);
  playBeats(room, f);
  // the scoreboard, when nothing else needs the corner
  updateScoreboard(scene, f, view, !covered && (s.phase === 'intro' || s.phase === 'result'));
  updateTitleCard(scene, s, view);
}

/**
 * The scoreboard in the corner of this phone: the leaders, best first. Its lines are made once and kept; a
 * line only lays out its letters again when its text changes, and only moves when its place does.
 * @param {JoustScene} scene
 * @param {Frame} f
 * @param {View} view
 * @param {boolean} show
 */
function updateScoreboard(scene, f, view, show) {
  const rows = scene.joust.scoreRows;
  const leaders = show ? [...f.state.players].sort((a, b) => b.score - a.score).slice(0, SCORE_ROWS) : [];
  leaders.forEach((player, i) => {
    if (!rows[i]) {
      /** @type {Word} */
      const made = word(scene, scene.ui, 0, 0, ' ', SCORE_SIZE, player.color);
      rows[i] = { word: made.setOrigin(1), x: NaN, y: NaN };
    }
    const row = rows[i];
    // setText and setColor do nothing when the text and the colour are what they were
    row.word.setText(`${player.name} ${player.score}`).setColor(player.color).setVisible(true);
    const x = view.dw - 4;
    const y = view.dh - 6 - i * SCORE_STEP;
    if (x !== row.x || y !== row.y) {
      row.word.setPosition(x, y);
      row.x = x;
      row.y = y;
    }
  });
  for (let i = leaders.length; i < rows.length; i++) rows[i].word.setVisible(false);
}

/**
 * The title card for the start of every round. (The champion gets a whole ceremony: joust.hud.js.)
 * @param {JoustScene} scene
 * @param {JoustState} s
 * @param {View} view
 */
function updateTitleCard(scene, s, view) {
  const cardKey = s.phase === 'intro' ? `R${s.round}` : '';
  if (cardKey === scene.joust.cardKey) return;
  scene.joust.cardKey = cardKey;
  scene.over.removeAll(true);
  scene.letters = [];
  if (cardKey) {
    card(scene, view, {
      title: `ROUND ${s.round}`,
      top: 'TINY JOUST',
      sub: s.round <= 1 ? 'pick your animal' : 'time to breed',
      color: '#f25c6e',
      hold: 1500,
    });
  }
}
