// @ts-check
// Tiny Joust on Phaser: the table is a stack of grassy lanes; every pair charges at once. Mount, saddle,
// knight and lance are separate sprites from joust.art.js put together by the rig (joust-art/rig.js), and the duel is played
// back from the server clock (joust.ui.js pose()). Over every mount lies its live layer (joust.live.js): trunk,
// tail, ears, horns, wings and the like, moved by this phone alone and told here what the mount is doing.
//
// All lengths here are mm on the table (world) or mm on this phone's screen (the fitting room and the HUD).
import { initKit, tickKit, word, burst, shout, pill, card, hex } from '../lib/kit.js';
import { WORLDS, ACCENTS } from '../shared/palette.js';
import { INK } from '../lib/pixel.js';
import * as A from './joust.art.js';
import { makeLive, setParts, stepLive, drawLive } from './joust.live.js';
import {
  stats,
  bars,
  geom,
  starter,
  canBuy,
  GEAR,
  LOOK,
  LOOK_KEYS,
  TRACK,
  LANCE,
  SHOULDER,
} from '../shared/joust-model.js';
import {
  ui,
  panel,
  pose,
  sync,
  preview,
  verdict,
  cellCount,
  carriedShort,
  carriedLine,
  LANCE_CARRY,
} from './joust.ui.js';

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
/** @typedef {import('./joust.live.js').LiveLayer} LiveLayer */
/** @typedef {import('./joust.live.js').LiveStep} LiveStep */
/** @typedef {import('phaser').GameObjects.Image} Image */
/** @typedef {import('phaser').GameObjects.Graphics} Graphics */
/** @typedef {import('phaser').GameObjects.Container} Container */
/** @typedef {import('phaser').GameObjects.GameObject} GameObject */
/**
 * A word from the stage kit (lib/kit.js word()): a container of letter sprites.
 * @typedef {Container & {
 *   textWidth: number,
 *   ox: number,
 *   setText(text: string): Word,
 *   setColor(color: string): Word,
 *   setOrigin(x: number): Word,
 * }} Word
 */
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
 * @property {Word} label
 * @property {string} color  the player's colour
 * @property {string} accent  the player's second colour
 * @property {boolean} fired  the clash effects of this duel have been shown
 * @property {string} labelText
 * @property {number} punch  how far the knight is knocked back by a blow he survived, fading
 * @property {number} seenAt  when this knight was last drawn, ms
 * @property {number} seenX  where his mount was then, track units
 * @property {string} [mountKey]  texture key of the whole mount on show
 * @property {string} [sheetKey]  texture key of its sheet without the live parts
 * @property {string} [riderLook]  gear and look the rider texture was made for
 * @property {string} [riderKey]  texture key of the rider on show
 * @property {string} [lanceKey]  texture key of the lance on show: with a pennant or without
 */
/**
 * The sprites of the fitting room: the mount I am about to ride, large, and on the other tab my knight.
 * @typedef {{ mount: Image, live: Image, rider: Image }} Fitting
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
 * @property {GameObject[]} decor  tilts and pennants
 * @property {string} worldKey  the size of the table the lanes were drawn for
 * @property {string} laneKey  the pairings the sprites were built for
 * @property {string} cardKey  the title card on show
 * @property {Graphics} panelGraphics  boxes and bars of the fitting room
 * @property {Record<string, Word>} labels  the words of the fitting room, by name
 * @property {ScoreRow[]} scoreRows  the lines of the scoreboard made so far, top score first
 * @property {Image[]} icons  the small mounts in the grid of partners
 * @property {{ set(label: string, color: string): void, hide(): void }} pill  my name and score
 * @property {Fitting | null} fitting
 * @property {LiveLayer} fittingLive  the live parts of the mount in the fitting room
 * @property {number} fittingSeenAt  when the fitting room was last drawn, ms
 * @property {string} fittingAccent  my second colour, as the fitting room shows it
 */
/**
 * The Phaser scene as lib/stage.js and the kit set it up, plus this game's own state.
 * @typedef {import('phaser').Scene & {
 *   world: Container,
 *   ui: Container,
 *   stuff: Container,
 *   over: Container,
 *   letters: Word[],
 *   joust: JoustStage,
 * }} JoustScene
 */

const WORLD = WORLDS.joust;
/** The Phaser scene of the game: what the client asks to create and update. */
export const stage = { background: WORLD.a, create, update };

// ---------------------------------------------------------------- layout and colours
/** The track starts this many mm in from each edge of the table. */
const TRACK_MARGIN = 12;
/** Where the ground line of a lane is, as a share of the lane's height. */
const GROUND_LINE = 0.66;
/** The tilt fence leaves this many track units free at each end. */
const TILT_INSET = 18;
/** The most partners the grid can show. */
const MAX_ICONS = 9;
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
/** The run cycle of the mount in the fitting room takes this long, ms. */
const FITTING_CYCLE_MS = 620;
/** The mount in the fitting room is drawn no larger than this, mm per art pixel. */
const FITTING_MAX_ZOOM = 1.1;
/**
 * What the fitting room allows for around the shape of a mount, in art pixels: a tail behind the rump, a
 * trunk or a horn in front of the head, and wings, a shell or a booster above the back.
 */
const FITTING_ROOM_FOR = { tail: 11, face: 10, back: 12 };
/** The fitting room starts this far down this phone's screen, below the name pill. */
const FITTING_TOP = 17;
/** Texture key of the live layer of the mount in the fitting room. */
const FITTING_LIVE_KEY = 'jlive_fit';
/** How a duel ended for each side, as far as the mounts show it: both lose a tie, nobody wins a pass. */
const FORTUNES = /** @type {Record<string, Record<Side, 'win' | 'loss' | null>>} */ ({
  a: { a: 'win', b: 'loss' },
  clashA: { a: 'win', b: 'loss' },
  b: { a: 'loss', b: 'win' },
  clashB: { a: 'loss', b: 'win' },
  tie: { a: 'loss', b: 'loss' },
  pass: { a: null, b: null },
});

const SAND = 0xf6e3c0;
const GRASS_TUFT = 0x58c98b;
const DARK = 0x2e1f3e;
const YELLOW = 0xffd84d;
const GREEN = 0x58c98b;
const CORAL = 0xff8a5c;
const TEXT_DARK = '#2e1f3e';
const TEXT_LIGHT = '#ffffff';
const TEXT_CREAM = '#fff3dc';
const TEXT_YELLOW = '#ffd84d';
const TEXT_ON_GREEN = '#0b4d36';
const TEXT_FADED = '#9a8fa8';
/**
 * What a mount carries hidden is written small and greyed: letters this high (mm) in the grid of partners, one
 * word per line this far apart, and at most this many lines; hidden colours are dots of this radius.
 */
const CARRIED = { size: 1.6, step: 1.9, lines: 3, dot: 0.75, colour: '#c9c2d3' };
/** The line under the name of the mount on show: its letters are this high, and about this wide for their height. */
const CARRIED_LINE = { size: 1.9, letterWidth: 0.6, colour: '#ddd6e6' };

/**
 * Where things are on the table for this many lanes.
 * @param {{ w: number, h: number }} world
 * @param {number} laneCount
 */
function tableLayout(world, laneCount) {
  const laneHeight = world.h / laneCount;
  const mmPerUnit = (world.w - 2 * TRACK_MARGIN) / TRACK;
  return {
    laneHeight,
    /** mm per track unit */
    mmPerUnit,
    /** mm per art pixel: the scale of every sprite */
    scale: mmPerUnit / A.PX,
    /** Track x to table x. @param {number} u */
    x: (u) => TRACK_MARGIN + u * mmPerUnit,
    /** The ground line of a lane. @param {number} lane */
    groundY: (lane) => lane * laneHeight + laneHeight * GROUND_LINE,
  };
}

/**
 * A player's second colour: the accent that goes with their place at the table, or cream if that happens to
 * be their own colour.
 * @param {JoustPlayer} player
 * @param {JoustState} s
 */
function accentFor(player, s) {
  const place = Math.max(
    0,
    s.players.findIndex((p) => p.id === player.id),
  );
  const accent = ACCENTS[place % ACCENTS.length];
  return accent === player.color ? TEXT_CREAM : accent;
}

// ---------------------------------------------------------------- setting up
/**
 * Called once by lib/stage.js when the scene starts.
 * @param {JoustScene} scene
 * @param {Frame} f
 */
function create(scene, f) {
  initKit(scene, f, WORLD);
  const blank = A.mountTexture(scene, starter('goose'));
  A.tiltTexture(scene);
  const laneGraphics = scene.add.graphics();
  const panelGraphics = scene.add.graphics();
  scene.world.addAt(laneGraphics, 1);
  scene.ui.add(panelGraphics);
  /** @type {Image[]} */
  const icons = [];
  for (let i = 0; i < MAX_ICONS; i++) {
    icons[i] = scene.add
      .image(0, 0, blank, 0)
      .setOrigin(...originOf('mount'))
      .setVisible(false);
    scene.ui.add(icons[i]);
  }
  scene.joust = {
    blank,
    laneGraphics,
    jousters: [],
    decor: [],
    worldKey: '',
    laneKey: '',
    cardKey: '',
    panelGraphics,
    labels: {},
    scoreRows: [],
    icons,
    pill: pill(scene),
    fitting: null,
    fittingLive: makeLive(scene, FITTING_LIVE_KEY),
    fittingSeenAt: 0,
    fittingAccent: '',
  };
}

/**
 * Paint the lanes: every other one a shade darker, a sandy track and a few tufts of grass.
 * @param {JoustScene} scene
 * @param {{ w: number, h: number }} world
 * @param {number} laneCount
 */
function drawLanes(scene, world, laneCount) {
  const g = scene.joust.laneGraphics.clear();
  const layout = tableLayout(world, laneCount);
  for (let i = 0; i < laneCount; i++) {
    if (i % 2) g.fillStyle(hex(WORLD.b), 0.55).fillRect(0, i * layout.laneHeight, world.w, layout.laneHeight);
    const groundY = layout.groundY(i);
    g.fillStyle(SAND, 0.75).fillRoundedRect(4, groundY - 1.2, world.w - 8, 4.2, 2);
    for (let tuft = 0; tuft < 14; tuft++) {
      // scattered, but the same on every phone
      const x = (((tuft * 37 + i * 13) % 100) / 100) * world.w;
      g.fillStyle(GRASS_TUFT, 0.9).fillRect(x, groundY + 4.5 + (tuft % 3) * 2, 0.8, 1.3);
    }
  }
}

/** @type {Side[]} */
const SIDES = ['a', 'b'];

/**
 * The scale of the sprite of a piece of the rig on this mount, when an art pixel of the mount is `scale` wide.
 * @param {Genome} genome
 * @param {import('./joust-art/rig.js').RigPiece} piece
 * @param {number} scale
 * @returns {[number, number]}
 */
function scaleOf(genome, piece, scale) {
  const [along, up] = A.rigScale(genome)[piece];
  return [scale * along, scale * up];
}

/**
 * The origin of the sprite of a piece of the rig (see joust-art/rig.js), as Phaser wants it: shares of its
 * width and height. A piece that is flipped has its origin mirrored.
 * @param {import('./joust-art/rig.js').RigPiece} piece
 * @param {boolean} [flip]
 * @returns {[number, number]}
 */
function originOf(piece, flip = false) {
  const { width, height, anchorX, anchorY } = A.RIG_CANVAS[piece];
  const x = anchorX / width;
  return [flip ? 1 - x : x, anchorY / height];
}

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
    jouster.label.destroy();
  }
  stageState.decor.forEach((d) => d.destroy());
  stageState.decor = [];
  stageState.jousters = [];

  const layout = tableLayout(world, laneCount);
  const scale = layout.scale;
  /** A sprite on the table. @param {string} key @param {number} frame */
  const sprite = (key, frame) => {
    const image = scene.add.image(0, 0, key, frame);
    scene.stuff.add(image);
    return image;
  };

  s.lanes.forEach((lane, i) => {
    const groundY = layout.groundY(i);
    const tilt = scene.add
      .tileSprite(
        TRACK_MARGIN + TILT_INSET * layout.mmPerUnit,
        groundY,
        (TRACK - 2 * TILT_INSET) * A.PX,
        A.TILT_H,
        'j_tilt',
        0,
      )
      .setOrigin(0, 1)
      .setScale(scale);
    scene.stuff.add(tilt);
    stageState.decor.push(tilt);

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
        label,
        color,
        accent,
        fired: false,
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
  const worldKey = `${Math.round(world.w)}x${Math.round(world.h)}x${laneCount}`;
  if (worldKey !== stageState.worldKey) {
    stageState.worldKey = worldKey;
    stageState.laneKey = '';
    drawLanes(scene, world, laneCount);
  }
  const pairs = s.lanes.map((lane) => lane.a + '/' + lane.b).join(',');
  const colours = s.players.map((p) => p.color).join(',');
  const laneKey = `${s.round}|${pairs}|${colours}`;
  if (laneKey !== stageState.laneKey) {
    stageState.laneKey = laneKey;
    build(scene, s, world, laneCount);
  }

  tickKit(scene, f);
  for (const jouster of stageState.jousters) updateJouster(scene, f, jouster, laneCount);
  updateHud(scene, f, view);
}

/**
 * A knight waiting at his end of the lane, before the charge.
 * @param {Genome} g
 * @param {Side} side
 * @returns {Pose}
 */
function standing(g, side) {
  const saddle = stats(g).h;
  const x = side === 'a' ? 0 : TRACK;
  return {
    x,
    g,
    dir: side === 'a' ? 1 : -1,
    impact: false,
    t: -1,
    hit: false,
    hop: 0,
    running: false,
    rider: { x, y: saddle + A.SEAT_HEIGHT, rot: 0, down: false },
    lance: { x, y: saddle + SHOULDER, ang: LANCE_CARRY, len: LANCE, broken: false },
  };
}

/**
 * How long ago something was last drawn, in seconds; 0 the first time and whenever the clock jumped.
 * @param {number} now  ms
 * @param {number} seenAt  ms
 */
function secondsSince(now, seenAt) {
  const seconds = (now - seenAt) / 1000;
  return seenAt && seconds > 0 && seconds < 0.25 ? seconds : 0;
}

/**
 * Show a mount with its live parts: the sheet without them on `mount`, and over it, on `live`, the parts as
 * they are after one more step. Where and how big the mount is drawn is up to the caller.
 * @param {JoustScene} scene
 * @param {{ mount: Image, live: Image }} sprites
 * @param {LiveLayer} layer
 * @param {Genome} genome
 * @param {LiveStep} step  what the mount is doing
 */
function showLiveMount(scene, sprites, layer, genome, step) {
  const sheet = A.liveMount(scene, genome);
  setParts(layer, sheet);
  stepLive(layer, step);
  drawLive(layer);
  sprites.mount.setTexture(sheet.key, step.frame);
  sprites.live.setVisible(layer.parts.length > 0);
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
  const layout = tableLayout(f.world, laneCount);
  const { mmPerUnit, scale } = layout;
  const groundY = layout.groundY(jouster.lane);
  const duel = lane.duel;
  const side = jouster.side;
  const player = s.players.find((p) => p.id === jouster.id);
  const startX = side === 'a' ? 0 : TRACK;
  const p = duel ? pose(duel, side, f.now) : standing(s.mounts[jouster.id] || starter('goose'), side);
  const genome = p.g;
  const saddleHeight = geom(genome).seatY / A.PX;
  // where the pieces are on the mount, in art pixels (the same rig the contact sheet draws)
  const rig = A.rigOf(genome, p.rider.y, p.lance.y);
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
  const result = duel ? (side === 'a' ? duel.a : duel.b) : null;
  // the moment the lances meet, once, and only for phones that see it happen
  const clash = !!duel && !jouster.fired && p.impact && p.t - duel.impactT < CLASH_WINDOW;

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
    outcome: duel && p.impact ? FORTUNES[duel.outcome][side] : null,
  });
  jouster.seenAt = f.now;
  jouster.seenX = p.x;
  for (const image of [jouster.mount, jouster.live]) {
    image.setFlipX(flip).setPosition(layout.x(p.x), groundY - hop * mmPerUnit);
  }

  /** Table x of a place in the rig, for a piece that is at track x `u`. @param {number} u @param {number[]} at */
  const rigX = (u, at) => layout.x(u) + p.dir * at[0] * scale;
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
    .setTexture(
      /** @type {string} */ (jouster.riderKey),
      A.riderFrame(p.rider.down || !p.running ? 'up' : 'lean', mood),
    )
    .setFlipX(flip)
    .setScale(...scaleOf(genome, 'rider', scale))
    .setPosition(
      (thrown ? layout.x(p.rider.x) : rigX(p.rider.x, rig.rider)) - p.dir * jouster.punch * mmPerUnit,
      thrown ? flying(p.rider.y) : riding(rig.rider, breath),
    )
    .setRotation(
      -p.rider.rot * p.dir + (p.running ? CHARGE_LEAN * p.dir : 0) - jouster.punch * PUNCH_TILT * p.dir,
    );

  // the lance: gone once the knight is down, unless what is left of it is lying there. A knight who bought
  // the pennant flies it behind the tip
  const lanceKey = A.lanceTexture(scene, jouster.color, gear.includes('banner') ? jouster.accent : null);
  if (lanceKey !== jouster.lanceKey) {
    jouster.lanceKey = lanceKey;
    jouster.lance.setTexture(lanceKey, 0);
  }
  const lanceAngle = (p.lance.ang * Math.PI) / 180;
  const flutter = Math.floor(f.now / (p.running ? PENNANT_MS_RUNNING : PENNANT_MS_STANDING)) % 2 === 1;
  jouster.lance
    .setVisible(!p.rider.down || p.lance.broken)
    .setFrame(A.lanceFrame(p.lance.broken, flutter))
    .setFlipX(flip)
    .setScale(...scaleOf(genome, 'lance', scale))
    .setOrigin(...originOf('lance', flip))
    .setPosition(
      thrown ? layout.x(p.lance.x) : rigX(p.lance.x, rig.lance),
      thrown ? flying(p.lance.y) : riding(rig.lance, breath),
    )
    .setRotation(-lanceAngle * p.dir);

  // the clash, once: sparks, a knock for whoever took a blow and stayed on, and one word for the lane
  if (duel && result && !jouster.fired && p.impact) {
    jouster.fired = true;
    if (clash) {
      const other = side === 'a' ? duel.b : duel.a;
      if (result.hit || other.hit) {
        burst(scene, layout.x(p.rider.x), groundY - (saddleHeight + 3) * mmPerUnit, 0xffffff, 12, 22, 6);
      }
      if (other.hit && !result.falls) jouster.punch = PUNCH;
      if (side === 'a') {
        const color = duel.outcome === 'pass' ? TEXT_LIGHT : TEXT_YELLOW;
        shout(scene, layout.x(p.x), groundY - 14 * mmPerUnit, verdict(duel), color, 5.5);
      }
    }
  }

  // the name in the corner of the lane, with what was just scored or whether the player has locked in
  let text;
  if (s.phase === 'result' && player) {
    text = `${player.name} +${player.gain}`;
  } else {
    const locked = s.phase === 'setup' && (side === 'a' ? lane.la : lane.lb);
    text = `${player?.name || ''}${locked ? ' LOCKED' : ''}`;
  }
  if (text !== jouster.labelText) {
    jouster.labelText = text;
    jouster.label.setText(text);
  }
  const halfWidth = jouster.label.textWidth / 2;
  jouster.label.setPosition(
    side === 'a' ? 3 + halfWidth : f.world.w - 3 - halfWidth,
    jouster.lane * layout.laneHeight + 4,
  );
}

// ---------------------------------------------------------------- the HUD and the fitting room (this phone only)
/**
 * What the pieces of the HUD share while one frame is drawn.
 * @typedef {Object} Hud
 * @property {JoustScene} scene
 * @property {Frame} f
 * @property {View} view
 * @property {Graphics} g  the panel graphics, cleared for this frame
 * @property {(name: string, x: number, y: number, text: string, size: number, color?: string) => Word} label
 *   show a word (made on first use, then kept by name) at a place
 * @property {(r: Rect, on: boolean, color?: number) => void} box  a button: filled when `on`, dark when not
 */

/**
 * My name and score, the fitting room while I am choosing, the scoreboard, and the title cards.
 * @param {JoustScene} scene
 * @param {Frame} f
 * @param {View} view
 */
function updateHud(scene, f, view) {
  const s = f.state;
  const stageState = scene.joust;
  const me = s.players.find((p) => p.id === f.me);
  if (me) stageState.pill.set(`${me.name} ${me.score}p  R${s.round}/${s.rounds}`, me.color);
  else stageState.pill.hide();

  const controls = ui.active ? panel(view.dw, view.dh, cellCount()) : null;
  const knightTab = ui.tab === 'knight';
  const g = stageState.panelGraphics.clear();
  /** The labels shown this frame; the others are hidden at the end. @type {Set<string>} */
  const shown = new Set();
  /** @type {Hud} */
  const hud = {
    scene,
    f,
    view,
    g,
    label(name, x, y, text, size, color = TEXT_LIGHT) {
      const labels = stageState.labels;
      /** @type {Word} */
      const w = labels[name] || (labels[name] = word(scene, scene.ui, 0, 0, ' ', size, color));
      shown.add(name);
      w.setText(text).setVisible(true).setPosition(x, y);
      w.setColor(color);
      return w;
    },
    box(r, on, color = CORAL) {
      g.fillStyle(on ? color : DARK, on ? 1 : 0.8)
        .fillRoundedRect(r.x + 0.4, r.y, r.w - 0.8, r.h, 1.4)
        .lineStyle(0.6, hex(INK), 1)
        .strokeRoundedRect(r.x + 0.4, r.y, r.w - 0.8, r.h, 1.4);
    },
  };

  if (stageState.fitting) {
    for (const image of Object.values(stageState.fitting)) image.setVisible(!!controls);
  }
  stageState.icons.forEach((icon, i) => icon.setVisible(!!controls && !knightTab && i < ui.opts.length));

  if (controls) {
    drawFittingRoom(hud, controls, me);
  } else if (s.phase === 'setup') {
    const waiting = s.mounts[f.me] ? 'Waiting for the others...' : 'Spectating';
    hud.label('wait', view.dw / 2, view.dh - 20, waiting, 3.6, TEXT_CREAM);
  }
  for (const [name, w] of Object.entries(stageState.labels)) {
    if (!shown.has(name)) w.setVisible(false);
  }

  // the scoreboard, when the fitting room is not in the way
  updateScoreboard(scene, f, view, !controls && s.phase !== 'setup');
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
 * The title card: one for the start of every round, one for the champion.
 * @param {JoustScene} scene
 * @param {JoustState} s
 * @param {View} view
 */
function updateTitleCard(scene, s, view) {
  let cardKey = '';
  if (s.phase === 'intro') cardKey = `R${s.round}`;
  else if (s.phase === 'done') cardKey = 'done';
  if (cardKey === scene.joust.cardKey) return;
  scene.joust.cardKey = cardKey;
  scene.over.removeAll(true);
  scene.letters = [];
  if (cardKey === 'done') {
    const winners = s.players
      .filter((p) => s.winners?.includes(p.id))
      .map((p) => p.name)
      .join(' & ');
    card(scene, view, { title: `${winners} WINS`, top: 'TINY JOUST', color: '#9b7bf0', hold: 0 });
  } else if (cardKey) {
    card(scene, view, {
      title: `ROUND ${s.round}`,
      top: 'TINY JOUST',
      sub: s.round <= 1 ? 'pick your animal' : 'time to breed',
      color: '#f25c6e',
      hold: 1500,
    });
  }
}

/**
 * The fitting room: the mount you are about to ride, large, with what it is good at; below it the grid of
 * partners (or knight parts), the shop and the RIDE button. Only this phone shows it.
 * @param {Hud} hud
 * @param {Panel} controls
 * @param {JoustPlayer | undefined} me
 */
function drawFittingRoom(hud, controls, me) {
  const { scene, f, view, g } = hud;
  const s = f.state;
  const stageState = scene.joust;
  const child = preview(f);
  const floor = controls.top - 2; // the bottom of the preview
  // a backdrop over the table, and a strip of sand for the mount to stand on
  g.fillStyle(hex(WORLD.a), 1).fillRect(0, FITTING_TOP, view.dw, view.dh - FITTING_TOP);
  g.fillStyle(SAND, 0.8).fillRoundedRect(3, floor - 4.5, view.dw * 0.62 - 3, 5, 2.5);

  const fitting = me ? dressFitting(scene, me, accentFor(me, s)) : stageState.fitting;
  if (fitting && me && ui.tab === 'knight') showKnight(hud, fitting, me, floor);
  else if (fitting && child) showMount(hud, fitting, child, floor);

  g.fillStyle(DARK, 0.35).fillRoundedRect(1, controls.top - 3, view.dw - 2, view.dh - controls.top + 2, 2);
  for (const tab of controls.tabs) {
    const on = ui.tab === tab.k;
    let title = 'KNIGHT';
    if (tab.k !== 'knight') title = s.round <= 1 ? 'ANIMAL' : 'BREED WITH';
    hud.box(tab, on, YELLOW);
    hud.label(
      't' + tab.k,
      tab.x + tab.w / 2,
      tab.y + tab.h / 2 - 1.2,
      title,
      2.4,
      on ? TEXT_DARK : TEXT_LIGHT,
    );
  }
  if (ui.tab === 'knight') drawKnightParts(hud, controls);
  else drawPartners(hud, controls);
  drawShop(hud, controls);

  const lock = controls.lock;
  hud.box(lock, true, GREEN);
  hud.label('lock', lock.x + lock.w / 2, lock.y + lock.h / 2 - 1.8, 'RIDE!', 3.8, TEXT_ON_GREEN);
  const secondsLeft = Math.max(0, Math.ceil((s.endsAt - f.now) / 1000));
  hud.label('time', view.dw - 8, 12, `${secondsLeft || ''}`, 4, TEXT_YELLOW);
}

/**
 * The sprites of the fitting room, made the first time it opens: the mount with its live layer, and my knight
 * for the other tab.
 * @param {JoustScene} scene
 * @param {JoustPlayer} me
 * @param {string} accent  my second colour
 * @returns {Fitting}
 */
function dressFitting(scene, me, accent) {
  const stageState = scene.joust;
  if (!stageState.fitting) {
    /** A sprite on this phone's screen. @param {string} key */
    const sprite = (key) => {
      const image = scene.add.image(0, 0, key, 0);
      scene.ui.add(image);
      return image;
    };
    stageState.fitting = {
      mount: sprite(stageState.blank).setOrigin(...originOf('mount')),
      live: sprite(FITTING_LIVE_KEY).setOrigin(...originOf('live')),
      rider: sprite(A.riderTexture(scene, me.color, accent)).setOrigin(...originOf('rider')),
    };
  }
  // the rider is given its texture every frame, from this accent (see showKnight)
  stageState.fittingAccent = accent;
  return stageState.fitting;
}

/**
 * The knight editor: the rider alone, large.
 * @param {Hud} hud
 * @param {Fitting} fitting
 * @param {JoustPlayer} me
 * @param {number} floor
 */
function showKnight(hud, fitting, me, floor) {
  const { scene, view } = hud;
  const zoom = Math.min(1.5, (floor - 28) / 34);
  const centreX = view.dw / 2;
  fitting.mount.setVisible(false);
  fitting.live.setVisible(false);
  fitting.rider
    .setTexture(
      A.riderTexture(scene, me.color, scene.joust.fittingAccent, ui.gear, ui.look),
      A.riderFrame('up', 'normal'),
    )
    .setScale(zoom)
    .setPosition(centreX, floor - 4.5 - 11 * zoom);
  hud.label('kid', centreX, 20, 'YOUR KNIGHT', 3.2, TEXT_CREAM);
}

/**
 * The mount I am about to ride, alone, trotting on the spot: no knight, no saddle, no gear, so that all of
 * what I bred shows. Beside it its six bars.
 * @param {Hud} hud
 * @param {Fitting} fitting
 * @param {Genome} child
 * @param {number} floor
 */
function showMount(hud, fitting, child, floor) {
  const { scene, f, view, g } = hud;
  const s = f.state;
  const mine = s.mounts[f.me];
  const shape = geom(child);
  // as large as fits under the heading and left of the bars, with room for what stands out from the shape
  const room = FITTING_ROOM_FOR;
  const behind = shape.hl + shape.rb + room.tail;
  const ahead = shape.hx + shape.hr + room.face;
  const height = Math.max(shape.top, shape.seatY + room.back) + 2;
  const left = 2;
  const right = view.dw * 0.63;
  const zoom = Math.min(FITTING_MAX_ZOOM, (floor - 28) / height, (right - left) / (behind + ahead));
  // in the middle of that space
  const centreX = (left + right) / 2 + ((behind - ahead) / 2) * zoom;
  const groundY = floor - 3;
  const frame = 1 + Math.floor(((f.now / FITTING_CYCLE_MS) % 1) * (A.MOUNT_FRAMES - 1));
  // trotting on the spot: the live parts hang, sway with the trot and have their moods
  const stageState = scene.joust;
  const dt = secondsSince(f.now, stageState.fittingSeenAt);
  stageState.fittingSeenAt = f.now;
  showLiveMount(scene, fitting, stageState.fittingLive, child, { now: f.now, dt, frame, speed: 0 });
  for (const image of [fitting.mount, fitting.live]) image.setScale(zoom).setPosition(centreX, groundY);
  fitting.rider.setVisible(false);

  hud.label('kid', 3 + view.dw * 0.3, 20, child.name.toUpperCase(), 3.6, TEXT_CREAM);
  if (s.round <= 1) hud.label('gen', 3 + view.dw * 0.3, 24.2, 'pick your animal', 2.2, TEXT_DARK);
  else drawCarriedLine(hud, child, 3 + view.dw * 0.3, 23.5, right - left);

  const barX = view.dw * 0.66;
  const barWidth = view.dw - barX - 3;
  const barHeight = Math.min(4.4, (floor - 21) / 6 - 0.9);
  const current = mine && s.round > 1 ? bars(mine) : null;
  bars(child).forEach(([name, value], i) => {
    const y = 19 + i * (barHeight + 0.9);
    g.fillStyle(DARK, 0.8).fillRoundedRect(barX, y, barWidth, barHeight, 1.2);
    g.fillStyle(YELLOW, 1).fillRoundedRect(barX, y, Math.max(1.6, barWidth * value), barHeight, 1.2);
    // a white tick where the mount I have now stands
    if (current) {
      g.fillStyle(0xffffff, 1).fillRect(barX + barWidth * current[i][1] - 0.3, y - 0.3, 0.6, barHeight + 0.6);
    }
    hud.label('bar' + i, barX + barWidth / 2, y + barHeight / 2 - 0.4, name, Math.min(2.1, barHeight * 0.55));
  });
}

/**
 * Under the name of the mount on show: what it carries hidden, in words, and its hidden colours as dots.
 * @param {Hud} hud
 * @param {Genome} genome
 * @param {number} centreX
 * @param {number} y
 * @param {number} width  the room there is
 */
function drawCarriedLine(hud, genome, centreX, y, width) {
  const { size, letterWidth, colour } = CARRIED_LINE;
  const swatches = carriedShort(genome, 0).swatches;
  const dotsWidth = swatches.length * CARRIED.dot * 3;
  const line = carriedLine(genome, Math.floor((width - dotsWidth) / (size * letterWidth)));
  if (!line && !swatches.length) return;
  const text = hud.label('carried', centreX - dotsWidth / 2, y, line || 'carries', size, colour);
  swatches.forEach((swatch, i) => {
    const x = centreX - dotsWidth / 2 + text.textWidth / 2 + CARRIED.dot * (2 + 3 * i);
    drawSwatch(hud, x, y + 0.2, swatch);
  });
}

/**
 * A hidden colour: a small dot with a dark rim.
 * @param {Hud} hud
 * @param {number} x
 * @param {number} y
 * @param {string} colour
 */
function drawSwatch(hud, x, y, colour) {
  hud.g
    .fillStyle(hex(colour), 1)
    .fillCircle(x, y, CARRIED.dot)
    .lineStyle(0.3, hex(INK), 1)
    .strokeCircle(x, y, CARRIED.dot);
}

/**
 * The grid on the knight tab: one cell per part of the look, showing the shape it has now.
 * @param {Hud} hud
 * @param {Panel} controls
 */
function drawKnightParts(hud, controls) {
  LOOK_KEYS.forEach((part, i) => {
    const cell = controls.cells[i];
    const centreX = cell.x + cell.w / 2;
    hud.box(cell, false);
    hud.label('lk' + i, centreX, cell.y + cell.h * 0.3 - 1, part.toUpperCase(), 2, TEXT_YELLOW);
    hud.label('lv' + i, centreX, cell.y + cell.h * 0.68 - 1, LOOK[part][ui.look[part]], 2.3);
  });
}

/**
 * The grid on the mount tab: one cell per animal to start on or partner to breed with. What an animal carries
 * without showing it stands beside it, small and greyed: a word per hidden feature or coat (wings, stripes),
 * a dot per hidden colour. That is what it can still give a child.
 * @param {Hud} hud
 * @param {Panel} controls
 */
function drawPartners(hud, controls) {
  const { scene, f } = hud;
  const mine = f.state.mounts[f.me];
  const first = controls.cells[0];
  const iconZoom = Math.min((first.w - 2) / 50, (first.h - 4) / 48);
  const carriedLines = Math.max(1, Math.min(CARRIED.lines, Math.floor((first.h - 4.6) / CARRIED.step)));
  ui.opts.forEach((option, i) => {
    const cell = controls.cells[i];
    // the partner; for "keep", the mount I have
    const shown = option.g || mine || option.child;
    const zoom = Math.min(iconZoom, (cell.h - 4.5) / (geom(shown).top + 1));
    const centreX = cell.x + cell.w / 2;
    const hidden = carriedShort(shown, carriedLines);
    hud.box(cell, ui.sel === option.key);
    // the words stand on the right, so the animal moves over to the left
    scene.joust.icons[i]
      .setTexture(A.mountTexture(scene, shown), 0)
      .setScale(zoom)
      .setPosition(hidden.words.length ? cell.x + cell.w * 0.36 : centreX - 3 * zoom, cell.y + cell.h - 3.6);
    hud.label(
      'o' + i,
      centreX,
      cell.y + cell.h - 2.4,
      option.label.slice(0, 11),
      2.1,
      option.color || TEXT_LIGHT,
    );
    hidden.words.forEach((text, line) => {
      const y = cell.y + 1.5 + line * CARRIED.step;
      const label = hud.label(`c${i}_${line}`, cell.x + cell.w - 1.5, y, text, CARRIED.size, CARRIED.colour);
      if (label.ox !== 1) label.setOrigin(1);
    });
    hidden.swatches.forEach((swatch, j) => {
      drawSwatch(hud, cell.x + 2 + j * CARRIED.dot * 3, cell.y + 1.8, swatch);
    });
  });
}

/**
 * The shop: what I own in green, what I can afford in white, the rest faded.
 * @param {Hud} hud
 * @param {Panel} controls
 */
function drawShop(hud, controls) {
  const heading = `SHOP  ${ui.coins} COIN${ui.coins === 1 ? '' : 'S'}`;
  hud.label('shop', hud.view.dw / 2, controls.shopY - 1.6, heading, 2.2, TEXT_YELLOW);
  controls.shop.forEach((cell) => {
    const item = GEAR[cell.k];
    const owned = ui.gear.includes(cell.k);
    const affordable = canBuy(ui.coins, ui.gear, cell.k);
    let color = TEXT_FADED;
    if (owned) color = TEXT_ON_GREEN;
    else if (affordable) color = TEXT_LIGHT;
    hud.box(cell, owned, GREEN);
    hud.label(
      'g' + cell.k,
      cell.x + cell.w / 2,
      cell.y + cell.h / 2 - 1.3,
      owned ? item.name : `${item.name} ${item.cost}`,
      2.4,
      color,
    );
  });
}
