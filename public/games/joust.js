// @ts-check
// Tiny Joust on the phone: the Phaser stage, plus a Canvas 2D fallback that draws the same game plainly.
import {
  ui,
  panel,
  pose,
  sync,
  preview,
  cellCount,
  carriedLine,
  pointer as uiPointer,
  hint as uiHint,
  LANCE_CARRY,
} from './joust.ui.js';
import { stats, starter, GEAR, LOOK, LOOK_KEYS, TRACK, LANCE, SHOULDER } from '../shared/joust-model.js';

/** @typedef {import('../shared/joust-types.js').Frame} Frame */
/** @typedef {import('../shared/joust-types.js').Rect} Rect */
/** @typedef {import('../shared/joust-types.js').Side} Side */

export { stage } from './joust.stage.js';
/** The one-line instruction the client shows for this game. */
export const hint = uiHint;
/** Taps in the fitting room (see joust.ui.js). */
export const pointer = uiPointer;

const INK = '#2e1f3e';
const GRASS = '#b9e769';
/** The track starts this many mm in from each edge of the table. */
const TRACK_MARGIN = 12;
/** Where the ground line of a lane is, as a share of the lane's height. */
const GROUND_LINE = 0.66;
/** Half the width of the box that stands for a mount, and the radius of the circle that stands for a knight, mm. */
const MOUNT_HALF_WIDTH = 5;
const KNIGHT_RADIUS = 3.2;
/** End angle for a whole circle (anything past 2 pi will do). */
const FULL_CIRCLE = 7;
/** @type {Side[]} */
const SIDES = ['a', 'b'];

/**
 * Canvas 2D fallback: plain lanes, boxes for mounts and circles for knights; the same choices and the same
 * playback as the Phaser stage.
 * @param {CanvasRenderingContext2D} ctx  scaled so that one unit is one mm of the table
 * @param {Frame} f
 */
export function draw(ctx, f) {
  sync(f);
  const { state: s, world, now, surface } = f;
  const laneCount = Math.max(1, s.lanes.length);
  const laneHeight = world.h / laneCount;
  const mmPerUnit = (world.w - 2 * TRACK_MARGIN) / TRACK;
  /** Track x to table x. @param {number} u */
  const tableX = (u) => TRACK_MARGIN + u * mmPerUnit;
  /** @param {string} id */
  const playerOf = (id) => s.players.find((p) => p.id === id);

  ctx.fillStyle = GRASS;
  ctx.fillRect(0, 0, world.w, world.h);

  s.lanes.forEach((lane, i) => {
    const groundY = i * laneHeight + laneHeight * GROUND_LINE;
    ctx.fillStyle = INK;
    ctx.fillRect(0, groundY, world.w, 0.8);
    for (const side of SIDES) {
      const id = lane[side];
      if (!id) continue;
      const player = playerOf(id);
      const p = lane.duel ? pose(lane.duel, side, now) : standing(s.mounts[id] || starter('goose'), side);

      // the mount: a box as tall as its saddle
      const mountHeight = stats(p.g).h * mmPerUnit;
      const mountTop = groundY - mountHeight - p.hop * mmPerUnit;
      ctx.fillStyle = p.g.c1;
      ctx.fillRect(tableX(p.x) - MOUNT_HALF_WIDTH, mountTop, 2 * MOUNT_HALF_WIDTH, mountHeight);
      ctx.strokeStyle = INK;
      ctx.strokeRect(tableX(p.x) - MOUNT_HALF_WIDTH, mountTop, 2 * MOUNT_HALF_WIDTH, mountHeight);

      // the knight: a circle in the player's colour
      ctx.fillStyle = player?.color || '#999';
      ctx.beginPath();
      ctx.arc(tableX(p.rider.x), groundY - (p.rider.y + p.hop) * mmPerUnit, KNIGHT_RADIUS, 0, FULL_CIRCLE);
      ctx.fill();
      ctx.stroke();

      // the lance: a white line
      const angle = (p.lance.ang * Math.PI) / 180;
      const lanceY = groundY - (p.lance.y + p.hop) * mmPerUnit;
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(tableX(p.lance.x), lanceY);
      ctx.lineTo(
        tableX(p.lance.x) + Math.cos(angle) * p.lance.len * mmPerUnit * p.dir,
        lanceY - Math.sin(angle) * p.lance.len * mmPerUnit,
      );
      ctx.stroke();
      ctx.lineWidth = 1;

      // who rides what, in the corner of the lane
      ctx.fillStyle = INK;
      ctx.font = '3px system-ui';
      ctx.textAlign = side === 'a' ? 'left' : 'right';
      ctx.fillText(`${player?.name || ''} (${p.g.name})`, side === 'a' ? 3 : world.w - 3, i * laneHeight + 5);
    }
  });

  surface?.screen(ctx, (device) => drawControls(ctx, f, device));
}

/**
 * A knight waiting at his end of the lane, before the charge. Only what draw() reads.
 * @param {import('../shared/joust-types.js').Genome} g
 * @param {Side} side
 */
function standing(g, side) {
  const saddle = stats(g).h;
  const x = side === 'a' ? 0 : TRACK;
  return {
    x,
    g,
    dir: side === 'a' ? 1 : -1,
    hop: 0,
    rider: { x, y: saddle + 2 },
    lance: { x, y: saddle + SHOULDER, ang: LANCE_CARRY, len: LANCE },
  };
}

/**
 * The heading and, while this phone is choosing, the fitting room as plain buttons. Drawn in the phone's own
 * screen mm.
 * @param {CanvasRenderingContext2D} ctx
 * @param {Frame} f
 * @param {{ w: number, h: number }} device
 */
function drawControls(ctx, f, device) {
  const s = f.state;
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 4px system-ui';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(`ROUND ${s.round}/${s.rounds}  ${s.phase.toUpperCase()}`, 3, 3);
  if (!ui.active) return;

  /** @param {Rect} r @param {string} label @param {boolean} on */
  const button = (r, label, on) => {
    ctx.fillStyle = on ? '#ffd84d' : '#000a';
    ctx.fillRect(r.x + 0.5, r.y, r.w - 1, r.h);
    ctx.fillStyle = on ? INK : '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '3px system-ui';
    ctx.fillText(label, r.x + r.w / 2, r.y + r.h / 2);
  };
  const controls = panel(device.w, device.h, cellCount());
  const child = preview(f);
  controls.tabs.forEach((tab) => button(tab, tab.k === 'knight' ? 'Knight' : 'Mount', ui.tab === tab.k));
  if (ui.tab === 'knight') {
    LOOK_KEYS.forEach((part, i) => button(controls.cells[i], `${part}: ${LOOK[part][ui.look[part]]}`, false));
  } else {
    ui.opts.forEach((option, i) => button(controls.cells[i], option.label, ui.sel === option.key));
  }
  controls.shop.forEach((item) => {
    const owned = ui.gear.includes(item.k);
    button(item, owned ? GEAR[item.k].name : `${GEAR[item.k].name} ${GEAR[item.k].cost}`, owned);
  });
  ctx.fillStyle = INK;
  ctx.fillText(`Shop: ${ui.coins} coins`, device.w / 2, controls.shopY - 2);
  button(controls.lock, 'RIDE!', true);
  if (child) {
    ctx.fillStyle = INK;
    ctx.textAlign = 'center';
    ctx.fillText(
      `${s.round <= 1 ? 'Start on' : 'You will ride'}: ${child.name}`,
      device.w / 2,
      controls.top - 5,
    );
    // what the child would carry hidden: the traits that can come back in its own children
    if (s.round > 1) ctx.fillText(carriedLine(child, 40), device.w / 2, controls.top - 1.5);
  }
}
