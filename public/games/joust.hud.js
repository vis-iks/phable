// @ts-check
// Tiny Joust on Phaser: what this phone shows over the table when the fitting room is closed. The beats of
// the game, in order: the how-to before a room's first game, who rides against whom, the charge with its
// timing cue, the result, and the ceremony at the end. And what each beat sounds like.
//
// Like the fitting room (joust.room.js), whose pieces it draws with, everything here is in mm of this
// phone's own screen and painted anew every frame from the state and the server clock.
import { hex } from '../lib/kit.js';
import { P } from '../shared/palette.js';
import * as A from './joust.art.js';
import { COUCH } from '../shared/joust-model.js';
import { ui, cueOf, expectedStrike, STRIKE_WORDS } from './joust.ui.js';
import { label, icon, button, middle, showRig, fitRig, backOut } from './joust.room.js';
import { accentFor, secondsSince } from './joust.sprites.js';
import { cue, gallop, gaitOf, music, bandPhone, tableVolume } from './joust.sound.js';

/** @typedef {import('./joust.room.js').Hud} Hud */
/** @typedef {import('./joust.room.js').Room} Room */
/** @typedef {import('./joust.room.js').Knight} Knight */
/** @typedef {import('../shared/joust-types.js').Frame} Frame */
/** @typedef {import('../shared/joust-types.js').JoustState} JoustState */
/** @typedef {import('../shared/joust-types.js').JoustPlayer} JoustPlayer */
/** @typedef {import('../shared/joust-types.js').Lane} Lane */
/** @typedef {import('../shared/joust-types.js').Side} Side */
/** @typedef {import('../shared/joust-types.js').Duel} Duel */
/** @typedef {import('../shared/joust-types.js').StrikeQuality} StrikeQuality */
/** @typedef {import('../shared/joust-types.js').Rect} Rect */

const INK = hex(P.ink);
const PLUM = hex(P.plum);
const CREAM = hex(P.cream);
const YELLOW = hex(P.yellow);
const GREEN = hex(P.green);
const ROSE = hex(P.rose);
const CORAL = hex(P.coral);
const WHITE = 0xffffff;

/** The colour of each strike quality, for words and for the cue. @type {Record<StrikeQuality, string>} */
const STRIKE_COLOURS = {
  perfect: P.green,
  good: P.yellow,
  early: P.coral,
  late: P.rose,
  auto: P.rose,
  plain: P.cream,
};

/**
 * My lane and my side of it, if I ride this round.
 * @param {JoustState} s
 * @param {string} me
 * @returns {{ lane: Lane, side: Side, other: Side } | null}
 */
function seatOf(s, me) {
  for (const lane of s.lanes) {
    if (lane.a === me) return { lane, side: 'a', other: 'b' };
    if (lane.b === me) return { lane, side: 'b', other: 'a' };
  }
  return null;
}

/**
 * How long a beat has been on, ms on the server clock: counted from the frame it was first drawn.
 * @param {Room} room
 * @param {string} key
 * @param {number} now
 */
function since(room, key, now) {
  room.beats[key] ??= now;
  return now - room.beats[key];
}

/**
 * Who a player's knight is, for showRig.
 * @param {JoustState} s
 * @param {JoustPlayer} player
 * @returns {Knight}
 */
const knightOf = (s, player) => ({
  color: player.color,
  accent: accentFor(player, s),
  gear: s.gear[player.id] || [],
  look: s.looks[player.id],
});

/**
 * A panel: a rounded box with a dark outline and a hard shadow, like a button but any size and colour.
 * @param {Hud} hud @param {Rect} r @param {number} colour @param {number} [alpha]
 */
function plate(hud, r, colour, alpha = 1) {
  const { g } = hud;
  g.fillStyle(INK, 0.6 * alpha).fillRoundedRect(r.x + 0.8, r.y + 0.9, r.w, r.h, 2);
  g.fillStyle(colour, alpha).fillRoundedRect(r.x, r.y, r.w, r.h, 2);
  g.lineStyle(0.5, INK, alpha).strokeRoundedRect(r.x, r.y, r.w, r.h, 2);
}

/**
 * Draw the beat the game is in. Called by the fitting room when it is not open itself.
 * @param {Hud} hud
 */
export function drawBeats(hud) {
  const phase = hud.f.state.phase;
  if (phase === 'howto') drawHowto(hud);
  else if (phase === 'vs') drawVs(hud);
  else if (phase === 'charge') drawCharge(hud);
  else if (phase === 'result') drawResult(hud);
  else if (phase === 'done') drawCeremony(hud);
}

// ---------------------------------------------------------------- the how-to
/** The three pictures of the how-to: an icon and two short lines each. */
const HOWTO = [
  { icon: 'animal', lines: ['PICK AN', 'ANIMAL'] },
  { icon: 'heart', lines: ['BREED IT', 'EVERY ROUND'] },
  { icon: 'hold', lines: ['HOLD TO LOWER', 'YOUR LANCE'] },
];

/**
 * How to play, in three pictures. A tap puts it away; it goes when everybody has tapped, or by itself.
 * @param {Hud} hud
 */
function drawHowto(hud) {
  const { g, view, f, room } = hud;
  const s = f.state;
  const age = since(room, 'howto', f.now);
  g.fillStyle(PLUM, 1).fillRect(0, 0, view.dw, view.dh);
  label(hud, 'howTitle', view.dw / 2, 16, 'HOW TO PLAY', 5.6, P.yellow);
  const top = 23;
  const bottom = view.dh - 22;
  const step = (bottom - top) / HOWTO.length;
  HOWTO.forEach((panel, i) => {
    // the panels drop in one after the other
    const shown = Math.max(0, Math.min(1, (age - i * 260) / 320));
    if (shown <= 0) return;
    const r = { x: 5, y: top + i * step + (1 - backOut(shown)) * -8, w: view.dw - 10, h: step - 2.5 };
    plate(hud, r, CREAM, shown);
    const midY = r.y + r.h / 2;
    const size = Math.min(13, r.h - 5);
    label(hud, 'howN' + i, r.x + 4.5, r.y + 4.2, `${i + 1}`, 3.6, P.rose);
    icon(hud, 'howI' + i, panel.icon, r.x + 6 + size / 2, midY + 1, size, shown);
    const textX = r.x + 9 + size + (r.w - 12 - size) / 2;
    label(hud, 'howA' + i, textX, midY - 2.4, panel.lines[0], 3.5, P.ink);
    label(hud, 'howB' + i, textX, midY + 2.6, panel.lines[1], 3.5, P.ink);
    if (panel.icon === 'hold') drawMiniCue(hud, r.x + r.w - 5.5, r.y + r.h - 5.2, 3, (age % 1600) / 1600);
  });
  // the time left, and what a tap does
  const left = Math.max(0, s.endsAt - f.now);
  g.fillStyle(INK, 1).fillRoundedRect(5, view.dh - 19.6, view.dw - 10, 1.8, 0.9);
  g.fillStyle(YELLOW, 1).fillRoundedRect(
    5,
    view.dh - 19.6,
    ((view.dw - 10) * Math.min(12000, left)) / 12000,
    1.8,
    0.9,
  );
  if (ui.skipped || s.skipped.includes(f.me)) {
    label(hud, 'howTap', view.dw / 2, view.dh - 10, 'WAITING FOR THE OTHERS', 2.6, P.cream);
  } else {
    const pulse = 1 + Math.sin(hud.clock / 180) * 0.06;
    label(hud, 'howTap', view.dw / 2, view.dh - 10, 'TAP TO START', 4.4 * pulse, P.white);
  }
}

/**
 * A small picture of the timing cue: a ring closing on its bands.
 * @param {Hud} hud @param {number} x @param {number} y @param {number} radius @param {number} turn  0..1
 */
function drawMiniCue(hud, x, y, radius, turn) {
  const { g } = hud;
  g.lineStyle(radius * 0.3, YELLOW, 1).strokeCircle(x, y, radius * 0.6);
  g.lineStyle(radius * 0.16, GREEN, 1).strokeCircle(x, y, radius * 0.38);
  g.lineStyle(0.5, INK, 1).strokeCircle(x, y, radius * (1 - turn * 0.75));
}

// ---------------------------------------------------------------- who rides against whom
/**
 * My knight and the one I ride against, with their names, and VS between them. On a bye: the quintain.
 * @param {Hud} hud
 */
function drawVs(hud) {
  const { g, view, f, room } = hud;
  const s = f.state;
  const seat = seatOf(s, f.me);
  if (!seat) return;
  const age = since(room, `vs${s.round}`, f.now);
  const slide = 1 - backOut(Math.max(0, Math.min(1, age / 380)));
  g.fillStyle(INK, 0.82).fillRect(0, 0, view.dw, view.dh);
  const boxHeight = (view.dh - 46) / 2;
  const rows = [
    { id: seat.lane[seat.side], y: 12, flip: false, from: -1 },
    { id: seat.lane[seat.other], y: 12 + boxHeight + 22, flip: true, from: 1 },
  ];
  rows.forEach((row, i) => {
    const r = { x: 4 + row.from * slide * view.dw, y: row.y, w: view.dw - 8, h: boxHeight };
    const player = s.players.find((p) => p.id === row.id);
    plate(hud, r, player ? hex(player.color) : CREAM);
    const floor = r.y + r.h - 7.5;
    g.fillStyle(hex(P.paper), 1).fillRoundedRect(r.x + 3, floor - 1, r.w - 6, 2.6, 1.3);
    const genome = row.id ? s.mounts[row.id] : null;
    if (player && genome) {
      const fit = fitRig(genome, r.w - 8, floor - r.y - 2, 1.5);
      showRig(hud, i, genome, knightOf(s, player), {
        x: r.x + r.w / 2 + (row.flip ? -1 : 1) * fit.offset,
        floor,
        zoom: fit.zoom,
        flip: row.flip,
      });
      const name = player.name;
      label(hud, 'vsName' + i, r.x + r.w / 2, r.y + r.h - 3.4, name.toUpperCase(), 3.8, P.white);
    } else {
      // nobody to ride against: a practice run at the quintain
      icon(hud, 'vsLance', 'lance', r.x + r.w / 2, r.y + r.h / 2 - 5, Math.min(18, r.h - 16));
      label(hud, 'vsName' + i, r.x + r.w / 2, r.y + r.h - 3.4, 'PRACTICE RUN', 3.8, P.ink);
    }
  });
  const pop = backOut(Math.max(0, Math.min(1, (age - 250) / 300)));
  if (pop > 0) label(hud, 'vs', view.dw / 2, 12 + boxHeight + 11, 'VS', 13 * pop, P.yellow);
}

// ---------------------------------------------------------------- the charge
/**
 * The cue is `rise` mm above the bottom of the phone; its radius is at most `radius` mm, `share` of the
 * width of the phone and `lane` of the height of a lane, but at least `least` mm. Its word is `word` of the
 * way down the phone.
 */
const CUE = { rise: 19, radius: 15, least: 9, lane: 0.42, share: 0.3, word: 0.3 };
/** The word for my strike stays this long after the knights have met, ms. */
const WORD_MS = 1700;

/**
 * The charge on my phone: the countdown, then the timing cue with its prompt, then, when the knights have
 * met, how good my strike was.
 * @param {Hud} hud
 */
function drawCharge(hud) {
  const { view, f } = hud;
  const s = f.state;
  const seat = seatOf(s, f.me);
  const duel = seat?.lane.duel;
  if (!seat || !duel) return;
  const untilStart = duel.t0 - f.now;
  if (untilStart > 0) {
    // 3, 2, 1: each number pops in and shrinks
    const second = untilStart / 1000;
    const n = Math.ceil(second);
    const pop = 1 + (second - Math.floor(second)) * 0.35;
    if (n <= 3) label(hud, 'count', view.dw / 2, view.dh * 0.3, `${n}`, 20 * pop, P.yellow);
  } else if (untilStart > -700) {
    label(hud, 'count', view.dw / 2, view.dh * 0.3, 'GO!', 15, P.green);
  }
  const meet = duel.t0 + duel.impactT * 1000;
  if (f.now < meet) drawCue(hud, meet, untilStart > -700);
  else drawStrikeWord(hud, duel, seat.side, f.now - meet);
}

/**
 * The timing cue: a white ring closes on the middle as the knights close in. Press while it is in the
 * yellow band for a good strike, in the green one for a perfect one. Over it, the prompt.
 * @param {Hud} hud
 * @param {number} meet  when the knights meet, ms
 * @param {boolean} quiet  the countdown is showing: only say what matters
 */
function drawCue(hud, meet, quiet) {
  const { g, view, f } = hud;
  const state = cueOf(f.now, meet);
  // smaller where the lanes are low, so that it hides less of them; it is see-through anyway
  const lanes = Math.max(1, f.state.lanes.length);
  const radius = Math.min(
    CUE.radius,
    view.dw * CUE.share,
    Math.max(CUE.least, (f.world.h / lanes) * CUE.lane),
  );
  const x = view.dw / 2;
  const y = view.dh - CUE.rise;
  /** A band of the cue. @param {number[]} band @param {number} colour @param {number} alpha */
  const band = (band, colour, alpha) => {
    const outer = band[0] * radius;
    const inner = band[1] * radius;
    g.lineStyle(outer - inner, colour, alpha).strokeCircle(x, y, (outer + inner) / 2);
  };
  g.fillStyle(INK, 0.22).fillCircle(x, y, radius + 1.5);
  band(state.good, YELLOW, state.zone === 'good' ? 0.9 : 0.45);
  band(state.perfect, GREEN, state.zone === 'perfect' ? 0.95 : 0.55);
  // inside the green band it is too late
  g.fillStyle(ROSE, state.zone === 'late' ? 0.8 : 0.3).fillCircle(x, y, state.perfect[1] * radius);
  g.lineStyle(0.5, INK, 1).strokeCircle(x, y, radius + 1.5);

  // what my touches so far will give, and so what to do
  const held = ui.hold.events.length > 0 && ui.hold.events[ui.hold.events.length - 1][1] === 1;
  const expected = expectedStrike() || 'auto';
  let word = 'GET READY';
  let colour = P.cream;
  let size = 4;
  if (held) {
    word = expected === 'early' ? 'TOO EARLY' : 'HOLD ON!';
    colour = STRIKE_COLOURS[expected];
    size = 5.5;
  } else if (state.zone === 'good' || state.zone === 'perfect') {
    word = 'HOLD!';
    colour = state.zone === 'perfect' ? P.green : P.yellow;
    size = 8.5 * (1 + Math.sin(hud.clock / 70) * 0.07);
  } else if (state.zone === 'late') {
    word = 'TOO LATE';
    colour = P.rose;
    size = 5;
  }
  // the countdown has that place while it runs, unless there is something to say
  if (!quiet || word !== 'GET READY')
    label(hud, 'cueWord', x, view.dh * CUE.word + (quiet ? 16 : 0), word, size, colour);
  icon(hud, 'cueHand', 'hold', x, y, Math.min(7, radius * 0.4), held ? 1 : 0.6);
  // the closing ring, on top; it waits at the rim until the cue starts
  const pulse = state.ring >= 1 ? 0.6 + Math.sin(hud.clock / 160) * 0.3 : 1;
  g.lineStyle(1.9, INK, pulse).strokeCircle(x, y, Math.max(0.6, state.ring * radius));
  g.lineStyle(1.1, WHITE, pulse).strokeCircle(x, y, Math.max(0.6, state.ring * radius));
  if (held) g.lineStyle(1, hex(colour), 1).strokeCircle(x, y, radius + 3);
}

/**
 * How good my strike was, in one big word, once the server has decided the duel.
 * @param {Hud} hud
 * @param {Duel} duel
 * @param {Side} side
 * @param {number} after  ms since the knights met
 */
function drawStrikeWord(hud, duel, side, after) {
  const { view } = hud;
  const mine = duel.outcome ? duel[side] : undefined;
  const q = mine?.q;
  if (!q || after > WORD_MS) return;
  const pop = backOut(Math.max(0, Math.min(1, (after - COUCH.settleMs) / 220)));
  if (pop <= 0) return;
  const big = q === 'perfect' ? 11 : 9;
  const y = view.dh - CUE.rise;
  label(hud, 'strike', view.dw / 2, y, STRIKE_WORDS[q], big * pop, STRIKE_COLOURS[q]);
  if (duel.outcome === 'practice' && duel.coins) {
    label(hud, 'strikeCoins', view.dw / 2 + 3, y + 10, `+${duel.coins}`, 5, P.yellow);
    icon(hud, 'strikeCoin', 'coin', view.dw / 2 - 5, y + 10, 5);
  }
}

// ---------------------------------------------------------------- the result
/** How a duel ended for each side: the word, and its colour. */
const FORTUNE = {
  win: { word: 'YOU WIN!', colour: P.green },
  loss: { word: 'YOU LOSE', colour: P.rose },
  draw: { word: 'A DRAW', colour: P.yellow },
  practice: { word: 'PRACTICE', colour: P.yellow },
};
/** What I won flies to my score from this long into the result, for this long, ms. */
export const FLY = { from: 1500, ms: 650 };

/**
 * How the duel ended for one side.
 * @param {Duel} duel
 * @param {Side} side
 * @returns {keyof typeof FORTUNE}
 */
export function fortuneOf(duel, side) {
  const o = duel.outcome;
  if (o === 'practice') return 'practice';
  if (o === 'tie' || o === 'pass' || !o) return 'draw';
  return (o === 'a' || o === 'clashA') === (side === 'a') ? 'win' : 'loss';
}

/** A knight's row on the result card is this high, mm. The card stays in the sky, clear of the field. */
const RESULT_ROW = 14.5;

/**
 * The result of my duel: who won, and for both knights how the strike was timed, whether the lance hit,
 * whether he stayed on, and the points and coins it brought. Then my points and coins fly to my score.
 * @param {Hud} hud
 */
function drawResult(hud) {
  const { g, view, f, room } = hud;
  const s = f.state;
  const seat = seatOf(s, f.me);
  const duel = seat?.lane.duel;
  if (!seat || !duel || !duel.outcome) return;
  const age = since(room, `result${s.round}`, f.now);
  const drop = (1 - backOut(Math.max(0, Math.min(1, age / 320)))) * -30;
  const sides = duel.gb ? [seat.side, seat.other] : [seat.side];
  const card = { x: 4, y: 13 + drop, w: view.dw - 8, h: 13.5 + sides.length * RESULT_ROW };
  plate(hud, card, CREAM);
  const fortune = FORTUNE[fortuneOf(duel, seat.side)];
  label(hud, 'resTitle', view.dw / 2, card.y + 6.4, fortune.word, 6, fortune.colour);
  sides.forEach((side, i) => {
    const id = seat.lane[side];
    const player = s.players.find((p) => p.id === id);
    const blow = duel[side];
    if (!player || !blow) return;
    const y = card.y + 12.5 + i * RESULT_ROW;
    const row = { x: card.x + 2, y, w: card.w - 4, h: RESULT_ROW - 1.5 };
    g.fillStyle(hex(player.color), 1).fillRoundedRect(row.x, row.y, row.w, row.h, 1.6);
    g.lineStyle(0.4, INK, 1).strokeRoundedRect(row.x, row.y, row.w, row.h, 1.6);
    label(hud, 'resName' + i, row.x + 2.5, y + 4.4, player.name.toUpperCase(), 3.6, P.white, 0);
    // what he earned, on the right
    const right = row.x + row.w - 2.5;
    const width = label(hud, 'resPts' + i, right, y + 4.4, `+${player.gain || 0}`, 4.6, P.white, 1);
    const coins = label(
      hud,
      'resCoins' + i,
      right - width - 7,
      y + 4.4,
      `+${player.coin || 0}`,
      3.6,
      P.yellow,
      1,
    );
    icon(hud, 'resCoin' + i, 'coin', right - width - 7 - coins - 2.6, y + 4.4, 4);
    // why: the timing of the strike, the lance, the saddle
    const q = blow.q || 'plain';
    label(hud, 'resQ' + i, row.x + 2.5, y + 10, STRIKE_WORDS[q].replace('!', ''), 3, STRIKE_COLOURS[q], 0);
    // in symbols, right to left: did he keep his seat, did his mount's weapons land, did his lance
    const signY = y + 10;
    let x = right - 1.5;
    if (duel.gb) {
      icon(hud, 'resFell' + i, blow.falls ? 'down' : 'check', x, signY, 4.2);
      icon(hud, 'resSeat' + i, 'grip', x - 5, signY, 4.6);
      x -= 12.5;
    }
    if (blow.gored) {
      icon(hud, 'resGore' + i, 'check', x, signY, 4.2);
      icon(hud, 'resHorn' + i, 'weapons', x - 5, signY, 4.6);
      x -= 12.5;
    }
    icon(hud, 'resHit' + i, blow.hit ? 'check' : 'cross', x, signY, 4.2);
    icon(hud, 'resLance' + i, 'lance', x - 5, signY, 4.6);
  });

  // my points and coins fly to my score in the corner
  const me = s.players.find((p) => p.id === f.me);
  const fly = (age - FLY.from) / FLY.ms;
  if (me && fly > 0 && fly < 1 && (me.gain || me.coin)) {
    const eased = fly * fly * (3 - 2 * fly);
    const from = { x: card.x + card.w - 10, y: card.y + 16.5 };
    const x = from.x + (16 - from.x) * eased;
    const y = from.y + (5 - from.y) * eased - Math.sin(fly * Math.PI) * 8;
    label(hud, 'flyPts', x, y, `+${me.gain || 0}`, 5.5, P.white);
    icon(hud, 'flyCoin', 'coin', x - 8, y + 2 + Math.sin(fly * 9) * 1.5, 4.6);
  }
}

/**
 * The score my corner shows: what I had before this round until my points have flown in.
 * @param {Room} room
 * @param {Frame} f
 * @param {JoustPlayer} me
 */
export function shownScore(room, f, me) {
  const key = `result${f.state.round}`;
  const flying = f.state.phase === 'result' && f.now - (room.beats[key] ?? f.now) < FLY.from + FLY.ms;
  return flying ? me.score - (me.gain || 0) : me.score;
}

// ---------------------------------------------------------------- the ceremony
/** The podium: how high each place stands (mm), and where it is, left to right. */
const PODIUM = { heights: [17, 11, 7], order: [1, 0, 2], place: ['1', '2', '3'] };
/** Confetti: this many pieces, in these colours. */
const CONFETTI = { pieces: 46, colours: [P.pink, P.yellow, P.sky, P.green, P.coral, P.violet, P.cream] };
/** The winner's mount hops this high (mm), this many ms per hop. */
const WIN_HOP = { height: 2.6, ms: 420 };

/** A number 0..1 that is always the same for the same `n`. @param {number} n */
const scatter = (n) => {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};

/**
 * The ceremony: the top three on their mounts on a podium that stands on the field, the winner's mount
 * celebrating, confetti, and a button for another game.
 * @param {Hud} hud
 */
function drawCeremony(hud) {
  const { g, view, f, room } = hud;
  const s = f.state;
  const age = since(room, 'done', f.now);
  const podium = (s.podium || []).map((id) => s.players.find((p) => p.id === id)).filter((p) => !!p);
  const winners = s.players.filter((p) => s.winners?.includes(p.id)).map((p) => p.name.toUpperCase());

  // the heading
  const band = { x: -2, y: 11, w: view.dw + 4, h: 17 };
  g.fillStyle(hex(P.violet), 0.92).fillRect(band.x, band.y, band.w, band.h);
  g.lineStyle(0.6, INK, 1).strokeRect(band.x, band.y, band.w, band.h);
  label(hud, 'doneTop', view.dw / 2, band.y + 4, 'TINY JOUST', 3, P.yellow);
  const title = `${winners.join(' & ')} ${winners.length > 1 ? 'WIN' : 'WINS'}!`;
  label(
    hud,
    'doneTitle',
    view.dw / 2,
    band.y + 11,
    title,
    Math.min(7.5, (view.dw * 1.5) / title.length),
    P.white,
  );

  // the podium, rising
  const again = { x: 6, y: view.dh - 15, w: view.dw - 12, h: 11.5 };
  const base = again.y - 4;
  const blockWidth = (view.dw - 8) / 3;
  const rise = backOut(Math.max(0, Math.min(1, age / 500)));
  const room4 = base - PODIUM.heights[0] - band.y - band.h - 3;
  podium.forEach((player, place) => {
    const column = PODIUM.order.indexOf(place);
    const height = PODIUM.heights[place] * rise;
    const block = { x: 4 + column * blockWidth, y: base - height, w: blockWidth, h: height };
    g.fillStyle(INK, 0.6).fillRect(block.x + 0.8, block.y + 0.8, block.w, block.h);
    g.fillStyle(hex(player.color), 1).fillRect(block.x, block.y, block.w, block.h);
    g.lineStyle(0.5, INK, 1).strokeRect(block.x, block.y, block.w, block.h);
    if (height > 5)
      label(hud, 'podN' + place, block.x + block.w / 2, block.y + 3.4, PODIUM.place[place], 4.4, P.white);
    const genome = s.mounts[player.id];
    if (!genome) return;
    const fit = fitRig(genome, blockWidth - 1, Math.min(34, room4), 1);
    const first = place === 0;
    const hop = first ? Math.abs(Math.sin(f.now / WIN_HOP.ms)) * WIN_HOP.height : 0;
    const frame = first ? 1 + Math.floor(((f.now / 380) % 1) * (A.MOUNT_FRAMES - 1)) : 0;
    const dt = secondsSince(f.now, room.seenAt);
    if (first) room.seenAt = f.now;
    showRig(hud, place, genome, knightOf(s, /** @type {JoustPlayer} */ (player)), {
      x: block.x + block.w / 2 + fit.offset,
      floor: block.y - hop,
      zoom: fit.zoom,
      frame,
      // the winner's mount does what it does when it wins: ears up, tail wagging, wings out
      live: first ? { now: f.now, dt, frame, speed: 0, lift: hop / fit.zoom, outcome: 'win' } : undefined,
    });
    const name = `${player.name.toUpperCase()} ${player.score}`;
    label(
      hud,
      'podName' + place,
      block.x + block.w / 2,
      base + 1.9,
      name,
      Math.min(3, (blockWidth * 1.55) / name.length),
      P.white,
    );
  });

  // confetti, falling for as long as the ceremony lasts
  for (let i = 0; i < CONFETTI.pieces; i++) {
    const speed = 22 + scatter(i) * 30;
    const y = ((age / 1000) * speed + scatter(i + 50) * view.dh) % (view.dh + 6);
    const x = scatter(i + 100) * view.dw + Math.sin(age / 400 + i) * 3;
    const wide = Math.abs(Math.sin(age / 160 + i * 1.7));
    g.fillStyle(hex(CONFETTI.colours[i % CONFETTI.colours.length]), 1).fillRect(
      x,
      y - 3,
      0.5 + 1.3 * wide,
      1.8,
    );
  }

  // another game: a tap asks for it; it starts when everybody has, or when the time is up
  const asked = ui.again || s.again.includes(f.me);
  button(hud, again, asked ? CORAL : GREEN);
  const at = middle(again);
  label(hud, 'again', at.x, at.y - 0.6, asked ? 'WAITING...' : 'AGAIN!', asked ? 4 : 5.6, P.white);
  const left = Math.max(0, Math.min(1, (s.endsAt - f.now) / 20000));
  g.fillStyle(INK, 1).fillRect(again.x + 1, again.y + again.h - 2.6, again.w - 3, 1.2);
  g.fillStyle(YELLOW, 1).fillRect(again.x + 1, again.y + again.h - 2.6, (again.w - 3) * left, 1.2);
}

// ---------------------------------------------------------------- what the beats sound like
/**
 * Play a sound the first time its key comes up.
 * @param {Room} room @param {string} key @param {() => void} play
 */
function once(room, key, play) {
  if (room.heard.has(key)) return;
  room.heard.add(key);
  play();
}

/**
 * The sounds of the beat the game is in, on this phone. Called every frame, also while the fitting room is
 * open. Who hears what: a sound for the whole table plays on every phone at a share of the volume, the
 * sounds of a duel only on the phones of its two knights, and the music on one phone only (see
 * joust.sound.js).
 * @param {Room} room
 * @param {Frame} f
 */
export function playBeats(room, f) {
  const s = f.state;
  const phones = s.players.filter((p) => !p.bot).length;
  const table = { volume: tableVolume(phones) };
  const round = `${s.round}:`;
  const seat = seatOf(s, f.me);

  // the music: one phone is the band
  const tune =
    s.phase === 'done'
      ? null
      : s.phase === 'vs' || s.phase === 'charge' || s.phase === 'result'
        ? 'track'
        : 'room';
  music(bandPhone(s.players, f.me) ? tune : null);

  if (s.phase === 'vs') once(room, round + 'vs', () => cue('vs', table));
  if (s.phase === 'done') once(room, round + 'fanfare', () => cue('fanfare', table));
  if (s.phase !== 'charge' && s.phase !== 'result') return gallop(null);

  // every duel of the table: the countdown and the crowd
  const lanes = s.lanes.filter((lane) => lane.duel);
  const crowd = { volume: table.volume / Math.sqrt(Math.max(1, lanes.length)) };
  lanes.forEach((lane, i) => {
    const duel = /** @type {Duel} */ (lane.duel);
    if (i === 0) {
      for (const n of [3, 2, 1]) {
        if (f.now >= duel.t0 - n * 1000 && f.now < duel.t0)
          once(room, round + 'tick' + n, () => cue('tick', table));
      }
      if (f.now >= duel.t0) once(room, round + 'go', () => cue('go', table));
    }
    if (duel.outcome && duel.a && duel.b) {
      const fell = duel.a.falls || duel.b.falls;
      once(room, `${round}crowd${i}`, () =>
        cue(fell ? 'crowd_cheer' : 'crowd_gasp', { ...crowd, delay: 0.35 }),
      );
    }
  });

  // my own duel
  const duel = seat?.lane.duel;
  if (!seat || !duel) return gallop(null);
  const mine = /** @type {import('../shared/joust-types.js').Genome} */ (
    seat.side === 'a' ? duel.ga : duel.gb
  );
  const t = (f.now - duel.t0) / 1000;
  const running = t > 0 && t < duel.impactT && s.phase === 'charge';
  gallop(running ? gaitOf(mine) : null, Math.min(1, t / 0.7));
  if (t > 0 && s.phase === 'charge') {
    once(room, round + 'off', () => {
      if (mine.trunk > 0.3) cue('trumpet');
      if (mine.jet > 0.3) cue('jet');
    });
  }
  const held = ui.hold.events.filter((e) => e[1] === 1).length;
  if (held) once(room, `${round}down${held}`, () => cue('lance_down'));
  if (t >= duel.impactT) once(room, round + 'thud', () => cue('thud'));
  if (duel.outcome && duel.a && duel.b) {
    const my = duel[seat.side];
    const their = duel[seat.other];
    once(room, round + 'hit', () => {
      if (!my?.hit && !their?.hit) cue('miss');
      else if (my?.hit)
        cue(
          my.q === 'perfect'
            ? 'hit_perfect'
            : my.q === 'late' || my.q === 'auto'
              ? 'hit_glance'
              : 'hit_clean',
        );
      else cue('hit_clean', { volume: 0.7 });
      if (my?.hit || their?.hit) cue('lance_break', { delay: 0.04 });
      if (my?.hit || their?.hit || my?.gored || their?.gored) cue('splat', { delay: COUCH.stopMs / 1000 });
      if (duel.a?.falls || duel.b?.falls) cue('fall', { delay: COUCH.stopMs / 1000 });
    });
  }
  if (s.phase === 'result' && duel.outcome) {
    const fortune = fortuneOf(duel, seat.side);
    once(room, round + 'sting', () => cue(fortune === 'loss' ? 'lose' : 'win', { delay: 0.2 }));
    const age = f.now - (room.beats[`result${s.round}`] ?? f.now);
    if (age > FLY.from + FLY.ms) once(room, round + 'coins', () => cue('coins'));
  }
}
