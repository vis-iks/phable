// @ts-check
// Tiny Joust on the phone: the Phaser stage, plus a Canvas 2D fallback that draws the same game plainly.
import {
  ui,
  panel,
  pose,
  sync,
  preview,
  dotPlaces,
  statChanges,
  statTrend,
  carriedChips,
  carryAngle,
  trackLayout,
  lanePlaces,
  meetOf,
  cueOf,
  verdict,
  STRIKE_WORDS,
  pointer as uiPointer,
  hint as uiHint,
} from './joust.ui.js';
import {
  stats,
  starter,
  GEAR,
  LOOK,
  LOOK_KEYS,
  TRACK,
  LANCE,
  SHOULDER,
  COUCH,
} from '../shared/joust-model.js';
import { stains, bloodColour } from './joust.blood.js';
import { MW, MH, MG, mountTexture, handHeight } from './joust.art.js';
import { drawIcon } from './joust-art/icons.js';
import { canvasHost } from './joust-art/sheet.js';

/** @typedef {import('../shared/joust-types.js').Frame} Frame */
/** @typedef {import('../shared/joust-types.js').Rect} Rect */
/** @typedef {import('../shared/joust-types.js').Side} Side */
/** @typedef {import('../shared/joust-types.js').Genome} Genome */

export { stage } from './joust.stage.js';
/** The one-line instruction the client shows for this game. */
export const hint = uiHint;
/** Taps in the fitting room (see joust.ui.js). */
export const pointer = uiPointer;

const INK = '#2e1f3e';
const GRASS = '#b9e769';
/** Half the width of the box that stands for a mount, and the radius of the circle that stands for a knight, mm. */
const MOUNT_HALF_WIDTH = 5;
const KNIGHT_RADIUS = 3.2;
/** The tip of a lance carried upright stays this many track units below the top of its lane. */
const LANE_HEADROOM = 1;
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
  const layout = trackLayout(world, Math.max(1, s.lanes.length), s.need);
  const { laneHeight, unit: mmPerUnit } = layout;
  /** @param {string} id */
  const playerOf = (id) => s.players.find((p) => p.id === id);

  ctx.fillStyle = GRASS;
  ctx.fillRect(0, 0, world.w, world.h);
  // what the duels so far have left on the field: plain blots (a duel's own appear once its knights fly)
  const settled = (s.marks || []).filter((mark) => {
    const duel = mark[0] === s.round ? s.lanes[mark[1]]?.duel : undefined;
    return !duel || now >= duel.t0 + duel.impactT * 1000 + COUCH.stopMs;
  });
  for (const stain of stains(settled, world, s.round)) {
    ctx.fillStyle = bloodColour(stain.tone, stain.age);
    ctx.fillRect(stain.x - stain.size / 2, stain.y - stain.size / 2, stain.size, stain.size);
  }

  s.lanes.forEach((lane, i) => {
    const groundY = layout.groundY(i);
    const places = lanePlaces(layout, lane.duel ? meetOf(lane.duel) : null);
    ctx.fillStyle = INK;
    ctx.fillRect(0, groundY, world.w, 0.8);
    if (lane.duel?.outcome && now >= lane.duel.t0 + lane.duel.impactT * 1000) {
      ctx.font = 'bold 4px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(verdict(lane.duel), world.w / 2, i * laneHeight + 5);
    }
    for (const side of SIDES) {
      const id = lane[side];
      if (!id) continue;
      const player = playerOf(id);
      const ridden = lane.duel?.[side === 'a' ? 'ga' : 'gb'] || s.mounts[id] || starter('goose');
      // the lance is carried as upright as the lane allows
      const carry = carryAngle(handHeight(ridden) + stats(ridden).hop, layout.room - LANE_HEADROOM);
      const own = lane.duel && id === f.me && ui.hold.key === lane.duel.t0 ? ui.hold.events : undefined;
      const p = lane.duel ? pose(lane.duel, side, now, carry, own) : standing(ridden, side, carry);
      /** Track x to table x: on the mount, or true to scale from the meet once thrown. @param {number} u */
      const tableX = (u) =>
        u === p.x ? places.x(side, u) : places.x(side, p.meetX) + (u - p.meetX) * mmPerUnit;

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

      // the lance: a white line from the knight's hand, drawn over him, and the hand on it
      const angle = (p.lance.ang * Math.PI) / 180;
      const handX = tableX(p.lance.x) + p.dir * KNIGHT_RADIUS * 0.6;
      const lanceY = groundY - (p.lance.y + p.hop) * mmPerUnit;
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(handX, lanceY);
      ctx.lineTo(
        handX + Math.cos(angle) * p.lance.len * mmPerUnit * p.dir,
        lanceY - Math.sin(angle) * p.lance.len * mmPerUnit,
      );
      ctx.stroke();
      ctx.lineWidth = 1;
      ctx.fillStyle = INK;
      ctx.fillRect(handX - 0.9, lanceY - 0.9, 1.8, 1.8);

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
 * @param {Genome} g
 * @param {Side} side
 * @param {number} carry  the angle he carries his lance at
 */
function standing(g, side, carry) {
  const saddle = stats(g).h;
  const x = side === 'a' ? 0 : TRACK;
  return {
    x,
    meetX: x,
    g,
    dir: side === 'a' ? 1 : -1,
    hop: 0,
    rider: { x, y: saddle + 2 },
    lance: { x, y: saddle + SHOULDER, ang: carry, len: LANCE },
  };
}

/** The painter's canvases for the fallback, made when first needed. @type {ReturnType<typeof canvasHost> | null} */
let host = null;

/**
 * Draw a mount standing still, its feet on (x, groundY), `zoom` mm per art pixel. Hard pixels.
 * @param {CanvasRenderingContext2D} ctx
 * @param {Genome} genome
 * @param {number} x
 * @param {number} groundY
 * @param {number} zoom
 */
function drawMount(ctx, genome, x, groundY, zoom) {
  host ||= canvasHost();
  const sheet = /** @type {HTMLCanvasElement} */ (host.canvases.get(mountTexture(host, genome)));
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(sheet, 0, 0, MW, MH, x - (MW / 2) * zoom, groundY - MG * zoom, MW * zoom, MH * zoom);
  ctx.imageSmoothingEnabled = true;
}

/**
 * The heading and, while this phone is choosing, a plain version of the fitting room: one big animal between
 * two arrows, its bars and hidden traits as icons, the three tabs and the ride button. Drawn in the phone's
 * own screen mm; joust.ui.js says where everything is and what a touch does.
 * @param {CanvasRenderingContext2D} ctx
 * @param {Frame} f
 * @param {{ w: number, h: number }} device
 */
function drawControls(ctx, f, device) {
  const s = f.state;
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 4px monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(`ROUND ${s.round}/${s.rounds}  ${s.phase.toUpperCase()}`, 3, 3);
  if (s.phase === 'charge' && ui.duel) {
    // the charge: when to hold, as a bar that runs out, with the good stretch marked
    const cue = cueOf(f.now, ui.duel.meet);
    const bar = { x: 6, y: device.h * 0.7, w: device.w - 12, h: 5 };
    ctx.fillStyle = INK;
    ctx.fillRect(bar.x, bar.y, bar.w, bar.h);
    ctx.fillStyle = '#58c98b';
    ctx.fillRect(bar.x + bar.w * cue.good[1], bar.y, bar.w * (cue.good[0] - cue.good[1]), bar.h);
    ctx.fillStyle = '#ffd84d';
    ctx.fillRect(bar.x + bar.w * cue.perfect[1], bar.y, bar.w * (cue.perfect[0] - cue.perfect[1]), bar.h);
    ctx.fillStyle = '#fff';
    ctx.fillRect(bar.x + bar.w * cue.ring - 0.6, bar.y - 2, 1.2, bar.h + 4);
    ctx.textAlign = 'center';
    ctx.font = 'bold 7px monospace';
    const duel = s.lanes.find((lane) => lane.a === f.me || lane.b === f.me)?.duel;
    const mine = duel?.outcome ? duel[ui.duel.side] : undefined;
    const word = mine?.q ? STRIKE_WORDS[mine.q] : cue.left > 0 ? 'HOLD!' : '';
    ctx.fillText(word, device.w / 2, bar.y - 14);
    return;
  }
  if (s.phase === 'howto' || s.phase === 'done') {
    ctx.textAlign = 'center';
    ctx.font = 'bold 5px monospace';
    const text = s.phase === 'howto' ? 'PICK, BREED, HOLD TO COUCH. TAP!' : 'TAP TO PLAY AGAIN';
    ctx.fillText(text, device.w / 2, device.h * 0.7);
    return;
  }
  if (!ui.active) return;

  const controls = panel(device.w, device.h, ui.tab);
  const child = preview(f);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  /** @param {Rect} r @param {string} colour */
  const box = (r, colour) => {
    ctx.fillStyle = colour;
    ctx.fillRect(r.x + 0.4, r.y + 0.4, r.w - 0.8, r.h - 0.8);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.5;
    ctx.strokeRect(r.x + 0.4, r.y + 0.4, r.w - 0.8, r.h - 0.8);
  };
  /** @param {string} text @param {number} x @param {number} y @param {number} size */
  const write = (text, x, y, size) => {
    ctx.fillStyle = INK;
    ctx.font = `bold ${size}px monospace`;
    ctx.fillText(text, x, y);
  };
  /** @param {Rect} r */
  const centre = (r) => /** @type {[number, number]} */ ([r.x + r.w / 2, r.y + r.h / 2]);

  ctx.fillStyle = GRASS;
  ctx.fillRect(0, controls.timer.y, device.w, device.h - controls.timer.y);
  ctx.fillStyle = '#ffd84d';
  ctx.fillRect(controls.timer.x, controls.timer.y, controls.timer.w, controls.timer.h);
  write(`${Math.max(0, Math.ceil((s.endsAt - f.now) / 1000))}s  ${ui.coins} coins`, device.w / 2, 8, 3);

  let title = '';
  let count = 0;
  let current = 0;
  if (ui.tab === 'mount' && child) {
    // one big animal, its bars and what it carries hidden
    drawMount(
      ctx,
      child,
      device.w / 2,
      controls.floor,
      Math.min(1.2, (controls.floor - controls.stage.y) / 62),
    );
    title = child.name;
    count = ui.opts.length;
    current = ui.index;
    const mine = s.round > 1 ? s.mounts[f.me] : null;
    statChanges(child, mine).forEach((stat, i) => {
      const cell = controls.stats[i];
      const [, midY] = centre(cell);
      drawIcon(ctx, stat.key, cell.x + 2.2, midY, 4);
      const width = cell.w - 9;
      ctx.fillStyle = INK;
      ctx.fillRect(cell.x + 5, midY - 1.2, width, 2.4);
      ctx.fillStyle = '#ffd84d';
      ctx.fillRect(cell.x + 5, midY - 1.2, width * stat.value, 2.4);
      const trend = statTrend(stat);
      if (trend) drawIcon(ctx, trend > 0 ? 'up' : 'down', cell.x + cell.w - 2, midY, 3);
    });
    const [, rowY] = centre(controls.carries);
    carriedChips(child, 8).chips.forEach((chip, i) => {
      const x = controls.carries.x + 3 + i * 5;
      if (chip.icon) drawIcon(ctx, chip.icon, x, rowY, 3.6);
      else if (chip.colour) {
        ctx.fillStyle = chip.colour;
        ctx.fillRect(x - 1, rowY - 1, 2, 2);
      }
    });
  } else if (ui.tab === 'knight') {
    const part = LOOK_KEYS[ui.part];
    title = `${part}: ${LOOK[part][ui.look[part]]}`;
    count = LOOK[part].length;
    current = ui.look[part];
    controls.parts.forEach((cell, i) => {
      box(cell, i === ui.part ? '#ffd84d' : '#fff3dc');
      drawIcon(ctx, 'l_' + LOOK_KEYS[i], ...centre(cell), Math.min(cell.w, cell.h) - 3);
    });
  } else {
    title = ui.item ? `${GEAR[ui.item].name}: ${GEAR[ui.item].blurb}` : 'Shop';
    controls.shop.forEach((card) => {
      const owned = ui.gear.includes(card.k);
      box(card, owned ? '#58c98b' : ui.item === card.k ? '#ffd84d' : '#fff3dc');
      const [x, y] = centre(card);
      drawIcon(ctx, 'g_' + card.k, x - card.w / 4, y, card.h - 3);
      if (owned) drawIcon(ctx, 'check', x + card.w / 4, y, 4);
      else write(`${GEAR[card.k].cost}`, x + card.w / 4, y, 3.4);
    });
  }
  write(title, controls.name.x, controls.name.y, 3.6);
  if (ui.tab !== 'shop') {
    box(controls.prev, '#fff3dc');
    box(controls.next, '#fff3dc');
    drawIcon(ctx, 'left', ...centre(controls.prev), controls.prev.w * 0.6);
    drawIcon(ctx, 'right', ...centre(controls.next), controls.next.w * 0.6);
    dotPlaces(device.w, count).forEach((x, i) => {
      ctx.fillStyle = i === current ? '#ffd84d' : INK;
      ctx.fillRect(x - 0.8, controls.dotsY - 0.8, 1.6, 1.6);
    });
  }
  controls.tabs.forEach((tab) => {
    box(tab, ui.tab === tab.k ? '#ffd84d' : '#fff3dc');
    drawIcon(ctx, tab.k === 'mount' ? 'animal' : tab.k, ...centre(tab), tab.h - 3);
  });
  box(controls.lock, '#58c98b');
  write('RIDE!', ...centre(controls.lock), 5);
}
