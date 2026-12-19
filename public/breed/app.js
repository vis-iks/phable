// @ts-check
// Pick and breed: the page (breed.html). The animals and the breeding of Tiny Joust as a toy of their own.
// You pick a starting animal, swipe through a deck of partners like on a dating app (right: breed, left:
// pass), watch the match and get the child, which is yours from then on. Forever.
//
// The rules are in logic.js, the animals on canvases in pets.js, the celebration in party.js, the sounds in
// sound.js. This file is the screens and the fingers. Nothing leaves the browser: the run is kept in
// localStorage, and a share link carries an animal in its hash.
import { carriedChips } from '../games/joust.ui.js';
import { button, byId, chip, chips, el } from './dom.js';
import {
  DRY_LINES,
  beginRun,
  breedStep,
  decodeShare,
  deckOf,
  encodeShare,
  inheritance,
  loadRun,
  redeal,
  saveRun,
  startHand,
  traitsOf,
} from './logic.js';
import { celebrate } from './party.js';
import { Pet, icon, portrait, sizeOf } from './pets.js';
import { muted, play, toggleMute, wake } from './sound.js';

/** @typedef {import('../shared/joust-types.js').Genome} Genome */
/** @typedef {import('./logic.js').Partner} Partner */
/** @typedef {import('./logic.js').Run} Run */
/** @typedef {import('./logic.js').Step} Step */
/** @typedef {import('./logic.js').Source} Source */
/** @typedef {import('./pets.js').Mood} Mood */
/** A card of the stack: its element, the animal on it and who that is. @typedef {{ root: HTMLElement, pet: Pet, partner: Partner }} Card */
/** @typedef {'pick' | 'match' | 'party' | 'reveal' | 'shared'} Screen */

/** Where the run is kept in localStorage. */
const STORE_KEY = 'breed.run.v1';
/** A card dragged further than this, px, is thrown; so is one flicked faster than FLICK px per ms. */
const THROW = 90;
const FLICK = 0.55;
const FLICK_LEAST = 24;
/** A card dragged this share of the way to a throw gets a reaction out of the animals. */
const REACT = 0.3;
/** A thrown card takes this long to leave, ms, and flies this far, px. */
const FLY_MS = 240;
const FLY = 520;
/** What a partner of each kind has on its badge (an ordinary one has none). */
const BADGES = { plain: '', wild: 'WILD', bred: 'RARE', lab: 'LAB' };
/** A second tap on NEW within this time, ms, starts over. */
const SURE_MS = 3000;
/** A toast stays this long, ms. */
const TOAST_MS = 2200;
/** The reveal of a child lists this many of the traits it carries hidden. */
const HIDDEN_SHOWN = 6;
/** The family tree is painted this many generations at a time, so that a long one does not stall the page. */
const TREE_CHUNK = 5;

const screens = /** @type {Screen[]} */ (['pick', 'match', 'party', 'reveal', 'shared']);

/** What is going on. */
const state = {
  /** @type {Run | null} */
  run: null,
  /** @type {Partner[]} */
  deck: [],
  /** How many cards of the deck are gone. */
  at: 0,
  /** @type {Card | null} */
  top: null,
  /** @type {Card | null} */
  under: null,
  /** Your animal, at the top of the match screen. @type {Pet | null} */
  mine: null,
  /** Every other animal alive on a screen, to be removed when the screen is built again. @type {Pet[]} */
  extras: [],
  /** A card is flying or a match is on: fingers and keys wait. */
  busy: false,
  /** @type {Screen} */
  screen: 'pick',
  /** The starting animals on offer. @type {Genome[]} */
  hand: [],
  /** How many decks have run dry since the page was opened. */
  dry: 0,
};

// ------------------------------------------------------------------ storage

/** Keep the run (or forget it) in localStorage. A page without storage works all the same. */
function store() {
  try {
    if (state.run) localStorage.setItem(STORE_KEY, JSON.stringify(saveRun(state.run)));
    else localStorage.removeItem(STORE_KEY);
  } catch {
    // private mode, or storage is full
  }
}

/** The run kept in localStorage, if there is a good one. @returns {Run | null} */
function stored() {
  try {
    return loadRun(JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null'));
  } catch {
    return null;
  }
}

/** A seed for a new run. */
const newSeed = () => Math.floor(Math.random() * 2 ** 31);

// ------------------------------------------------------------------ the frame around the screens

/**
 * Show one screen and hide the others.
 * @param {Screen} screen
 */
function show(screen) {
  state.screen = screen;
  for (const name of screens) byId(name).hidden = name !== screen;
  document.body.dataset.screen = screen;
  const running = !!state.run && screen !== 'shared';
  byId('gen').textContent = state.run ? `GEN ${state.run.generation}` : 'GEN 0';
  byId('gen').hidden = !running;
  /** @type {HTMLButtonElement} */ (byId('share-button')).disabled = !running;
  /** @type {HTMLButtonElement} */ (byId('reset-button')).disabled = !running;
}

/** The animals alive on the screens that are being built again are gone. */
function clearExtras() {
  for (const pet of state.extras) pet.remove();
  state.extras = [];
}

/**
 * A pet that lives until its screen is built again.
 * @param {Genome} genome
 * @param {boolean} [flip]
 */
function extra(genome, flip = false) {
  const pet = new Pet(genome, { flip });
  state.extras.push(pet);
  return pet;
}

let toastTimer = 0;
/** A short message at the bottom of the page. @param {string} text */
function toast(text) {
  const node = byId('toast');
  node.textContent = text;
  node.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (node.hidden = true), TOAST_MS);
}

/**
 * The part of an animal's canvas that has to be seen, in art pixels: no animal reaches outside it (the canvas
 * is 88 by 74, with room for the knight nobody rides here). A plot shows this window and cuts off the rest.
 */
const WINDOW = { width: 68, height: 66 };
/** The heights of what stands around the animals, px: the bar, the buttons under the stack, a card's text. */
const CHROME = { bar: 56, actions: 72, info: 122, gaps: 36, reveal: 400 };

/**
 * A whole number of screen pixels per art pixel, so that the pixels stay square.
 * @param {number} scale
 * @param {number} least
 * @param {number} most
 */
const whole = (scale, least, most) => Math.max(least, Math.min(most, Math.floor(scale)));

/** Size the animals to the page. */
function fit() {
  const column = byId('column');
  const width = column.clientWidth - 32;
  const height = column.clientHeight;
  const mine = height >= 700 ? 2 : 1;
  const stack = height - CHROME.bar - (WINDOW.height * mine + 8) - CHROME.actions - CHROME.info - CHROME.gaps;
  const across = width / WINDOW.width;
  const root = document.documentElement.style;
  root.setProperty('--mine', String(mine));
  root.setProperty('--big', String(whole(Math.min(across, stack / WINDOW.height), 2, 6)));
  root.setProperty('--child', String(whole(Math.min(across, (height - CHROME.reveal) / WINDOW.height), 2, 6)));
  root.setProperty('--party', String(whole(column.clientWidth / 130, 2, 4)));
}

/**
 * How large a starting animal is shown in its cell of the hand: as large as it fits, each by its own size
 * (a tortoise fills its cell like a giraffe does).
 * @param {Genome} animal
 * @param {HTMLElement} cell
 */
function fitStarter(animal, cell) {
  const { width, height, shift } = sizeOf(animal);
  cell.style.setProperty('--shift', String(shift));
  const across = (cell.clientWidth - 12) / (width + 4);
  const up = (cell.clientHeight - 34) / (height + 8);
  cell.style.setProperty('--scale', String(whole(Math.min(across, up), 1, 5)));
}

// ------------------------------------------------------------------ the first animal

/** A fresh start: a hand of starting animals to choose from. */
function startPick() {
  state.run = null;
  store();
  clearExtras();
  state.mine?.remove();
  state.mine = null;
  renderTree();
  // the hand is sized to its cells, so they have to be on the page first
  show('pick');
  dealHand();
}

/** Lay out a hand of starting animals. */
function dealHand() {
  clearExtras();
  state.hand = startHand(newSeed());
  const cells = state.hand.map((animal) => {
    const pet = extra(animal);
    const cell = button('starter', [pet.canvas, el('span', 'name', animal.name)], () => {
      play('pick');
      begin(animal);
    });
    cell.dataset.animal = animal.name;
    cell.addEventListener('pointerenter', () => pet.hop());
    return cell;
  });
  byId('hand').replaceChildren(...cells);
  cells.forEach((cell, i) => fitStarter(state.hand[i], cell));
}

/**
 * Start a run with this animal.
 * @param {Genome} animal
 * @param {number} [generation]
 */
function begin(animal, generation = 1) {
  state.run = beginRun(newSeed(), animal, generation);
  state.dry = 0;
  store();
  renderTree();
  deal();
}

// ------------------------------------------------------------------ the deck

/** Put the deck of the run on the table. */
function deal() {
  if (!state.run) return;
  state.deck = deckOf(state.run);
  state.at = 0;
  state.busy = false;
  clearExtras();
  renderMine();
  renderStack();
  show('match');
  play('deal');
}

/** Your animal at the top of the match screen, with what it has and what it carries hidden. */
function renderMine() {
  const run = /** @type {Run} */ (state.run);
  state.mine?.remove();
  state.mine = new Pet(run.mine);
  // its colours are plain to see: the room goes to what it has and what it hides
  const visible = traitsOf(run.mine).filter((trait) => trait.kind !== 'colour');
  const has = el('div', 'chips', ...chips(visible), ...chips(carriedChips(run.mine).chips, true));
  const info = el('div', 'info', el('div', 'yours', 'YOURS'), el('div', 'name', run.mine.name), has);
  byId('mine').replaceChildren(el('div', 'plot', state.mine.canvas), info);
}

/**
 * A card for a partner.
 * @param {Partner} partner
 * @returns {Card}
 */
function makeCard(partner) {
  const pet = new Pet(partner.genome, { flip: true });
  const badge = BADGES[partner.kind];
  const name = el('div', 'name', partner.genome.name);
  if (badge) name.append(el('span', `badge ${partner.kind}`, badge));
  const root = el(
    'div',
    `card ${partner.kind}`,
    el('div', 'plot', pet.canvas),
    el(
      'div',
      'info',
      name,
      el('div', 'line', partner.line),
      el(
        'div',
        'chips',
        ...chips(traitsOf(partner.genome)),
        ...chips(carriedChips(partner.genome).chips, true),
      ),
    ),
    el('div', 'stamp yes', icon('heart'), 'YES'),
    el('div', 'stamp no', icon('cross'), 'NOPE'),
  );
  root.dataset.animal = partner.genome.name;
  return { root, pet, partner };
}

/** Build the stack again: the top card, the one under it, or the end of the deck. */
function renderStack() {
  for (const card of [state.top, state.under]) card?.pet.remove();
  state.top = null;
  state.under = null;
  const stack = byId('stack');
  const left = state.deck.length - state.at;
  byId('pips').replaceChildren(
    ...state.deck.map((_, i) => el('span', i < state.at ? 'pip gone' : 'pip')),
  );
  document.body.dataset.left = String(left);
  if (left <= 0) {
    state.dry++;
    const line = DRY_LINES[(state.dry - 1) % DRY_LINES.length];
    const fresh = button('key wide', ['FRESH FACES'], dealAgain);
    stack.replaceChildren(el('div', 'card dry', icon('wait'), el('div', 'name', line), fresh));
    play('dry');
    return;
  }
  state.top = makeCard(state.deck[state.at]);
  if (left > 1) {
    state.under = makeCard(state.deck[state.at + 1]);
    state.under.root.classList.add('under');
    stack.replaceChildren(state.under.root, state.top.root);
  } else stack.replaceChildren(state.top.root);
  grab(state.top);
}

/** The deck ran dry: deal a fresh one for the same animal. */
function dealAgain() {
  if (!state.run) return;
  play('tap');
  state.run = redeal(state.run);
  store();
  deal();
}

/**
 * How the animals feel about where the top card is being dragged.
 * @param {number} pull  -1 (thrown left) to 1 (thrown right)
 */
function react(pull) {
  /** @type {Mood} */
  let mood = null;
  if (pull > REACT) mood = 'win';
  else if (pull < -REACT) mood = 'loss';
  if (state.top) state.top.pet.mood = mood;
  if (state.mine) state.mine.mood = mood;
}

/**
 * Put a card where the finger has it: it follows, tilts and shows its stamp.
 * @param {Card} card
 * @param {number} dx
 * @param {number} dy
 */
function place(card, dx, dy) {
  const pull = Math.max(-1, Math.min(1, dx / THROW));
  card.root.style.transform = `translate(${dx}px, ${dy * 0.35}px) rotate(${dx / 16}deg)`;
  card.root.style.setProperty('--yes', String(Math.max(0, pull)));
  card.root.style.setProperty('--no', String(Math.max(0, -pull)));
  react(pull);
}

/**
 * Let a finger drag the top card and throw it.
 * @param {Card} card
 */
function grab(card) {
  const drag = { id: -1, x: 0, y: 0, dx: 0, dy: 0, speed: 0, lastX: 0, lastT: 0 };
  const { root } = card;
  root.addEventListener('pointerdown', (event) => {
    if (state.busy || drag.id !== -1) return;
    Object.assign(drag, { id: event.pointerId, x: event.clientX, y: event.clientY, dx: 0, dy: 0, speed: 0 });
    drag.lastX = event.clientX;
    drag.lastT = event.timeStamp;
    root.setPointerCapture(event.pointerId);
    root.classList.add('held');
  });
  root.addEventListener('pointermove', (event) => {
    if (event.pointerId !== drag.id) return;
    drag.dx = event.clientX - drag.x;
    drag.dy = event.clientY - drag.y;
    const dt = event.timeStamp - drag.lastT;
    if (dt > 0) drag.speed = (event.clientX - drag.lastX) / dt;
    drag.lastX = event.clientX;
    drag.lastT = event.timeStamp;
    place(card, drag.dx, drag.dy);
  });
  /** @param {PointerEvent} event */
  const release = (event) => {
    if (event.pointerId !== drag.id) return;
    drag.id = -1;
    root.classList.remove('held');
    const flicked = Math.abs(drag.speed) > FLICK && Math.abs(drag.dx) > FLICK_LEAST;
    const thrown = event.type === 'pointerup' && (Math.abs(drag.dx) > THROW || flicked);
    if (thrown) decide(Math.sign(drag.dx));
    else place(card, 0, 0);
  };
  root.addEventListener('pointerup', release);
  root.addEventListener('pointercancel', release);
}

/**
 * Throw the top card: to the right to breed with it, to the left to pass.
 * @param {number} way  1 or -1
 */
function decide(way) {
  const card = state.top;
  if (state.screen !== 'match' || state.busy) return;
  if (!card) {
    dealAgain();
    return;
  }
  state.busy = true;
  card.root.classList.add('thrown');
  card.root.style.setProperty(way > 0 ? '--yes' : '--no', '1');
  card.root.style.transform = `translate(${way * FLY}px, 40px) rotate(${way * 28}deg)`;
  react(way);
  play(way > 0 ? 'like' : 'pass');
  window.setTimeout(() => {
    react(0);
    if (way > 0) match(card.partner.genome);
    else {
      state.at++;
      state.busy = false;
      renderStack();
    }
  }, FLY_MS);
}

// ------------------------------------------------------------------ the match and the child

/**
 * It's a match: breed, celebrate, show the child.
 * @param {Genome} partner
 */
function match(partner) {
  const before = /** @type {Run} */ (state.run);
  const parent = before.mine;
  state.run = breedStep(before, partner);
  const child = state.run.mine;
  store();
  for (const card of [state.top, state.under]) card?.pet.remove();
  state.top = null;
  state.under = null;
  show('party');
  celebrate(byId('party'), { mine: parent, partner, child }, () => reveal(parent, partner, child));
}

/**
 * One row of what the child inherited: who it is from, and the chips.
 * @param {string} className
 * @param {(Node | string)[]} who
 * @param {HTMLElement[]} what
 */
const fromRow = (className, who, what) =>
  el(
    'div',
    `from ${className}`,
    el('div', 'who', ...who),
    el('div', 'chips', ...(what.length ? what : [el('span', 'none', 'nothing you can see')])),
  );

/**
 * Show the child, big, with what it got from whom.
 * @param {Genome} parent  your animal until now
 * @param {Genome} partner
 * @param {Genome} child
 */
function reveal(parent, partner, child) {
  clearExtras();
  const { traits, mutation } = inheritance(parent, partner, child);
  /** @param {Source} source */
  const got = (source) => chips(traits.filter((trait) => trait.from === source));
  const rows = [
    fromRow('a', [portrait(parent), el('span', 'label', parent.name)], got('a')),
    fromRow('b', [portrait(partner), el('span', 'label', partner.name)], got('b')),
  ];
  if (got('both').length) rows.push(fromRow('both', [el('span', 'label', 'BOTH')], got('both')));
  if (mutation) {
    const what = [...got('new')];
    // a mutation that does not show: the copy rides along hidden
    if (!what.length) what.push(chip({ label: mutation.label, icon: 'wild' }, !mutation.shows));
    rows.push(fromRow('new', [icon('wild'), el('span', 'label', 'MUTATION!')], what));
  }
  const hidden = carriedChips(child, HIDDEN_SHOWN);
  if (hidden.chips.length) {
    const what = chips(hidden.chips, true);
    if (hidden.more) what.push(el('span', 'none', `+${hidden.more} more`));
    rows.push(fromRow('hidden', [el('span', 'label', 'HIDDEN')], what));
  }
  const pet = extra(child);
  pet.mood = 'win';
  window.setTimeout(() => (pet.mood = null), 1600);
  byId('reveal').replaceChildren(
    el('div', 'hello', el('span', 'tag', "IT'S A"), el('span', 'name', child.name)),
    el('div', 'plot', pet.canvas, ...Array.from({ length: 8 }, shard)),
    el('div', 'rows', ...rows),
    button('key wide go', [icon('heart'), 'BREED AGAIN'], () => {
      play('tap');
      deal();
    }),
  );
  renderTree();
  show('reveal');
  play('reveal');
}

/** A bit of eggshell that flies off when the child appears. @param {unknown} _ @param {number} i */
function shard(_, i) {
  const node = el('span', 'shard');
  const turn = (i / 8) * 2 * Math.PI + 0.3;
  node.style.setProperty('--x', `${Math.round(Math.cos(turn) * 150)}px`);
  node.style.setProperty('--y', `${Math.round(Math.sin(turn) * 110 - 30)}px`);
  return node;
}

// ------------------------------------------------------------------ the family tree

let treeJob = 0;
/** Paint the family tree: every generation with who it was bred with, the newest first. */
function renderTree() {
  const list = byId('lineage');
  const steps = state.run ? [...state.run.lineage].reverse() : [];
  const job = ++treeJob;
  list.replaceChildren();
  byId('tree-empty').hidden = steps.length > 0;
  /** @param {number} from */
  const paint = (from) => {
    if (job !== treeJob) return;
    for (const step of steps.slice(from, from + TREE_CHUNK)) list.append(treeRow(step));
    if (from + TREE_CHUNK < steps.length) requestAnimationFrame(() => paint(from + TREE_CHUNK));
  };
  paint(0);
}

/**
 * An animal of the family tree, to tap on.
 * @param {Genome} animal
 * @param {string} note  what the detail says about it
 */
function treeAnimal(animal, note) {
  const node = button('kin', [el('span', 'frame', portrait(animal)), el('span', 'name', animal.name)], () => {
    play('tap');
    detail(animal, note);
  });
  node.dataset.animal = animal.name;
  return node;
}

/**
 * One generation of the family tree.
 * @param {Step} step
 */
function treeRow({ animal, partner }) {
  const row = el('li', 'step', el('span', 'tag', `GEN ${animal.gen}`));
  row.append(treeAnimal(animal, `Generation ${animal.gen} of your line.`));
  if (partner) row.append(icon('heart'), treeAnimal(partner, `Bred into your line for ${animal.name}.`));
  else row.append(el('span', 'first', 'the first'));
  return row;
}

/** Open or close the family tree (on a phone it lies over the page; on a desktop it is always there). */
function toggleTree() {
  play('tap');
  document.body.classList.toggle('tree-open');
}

// ------------------------------------------------------------------ one animal, big

/** The animal in the detail window. @type {Pet | null} */
let shown = null;

/**
 * Show an animal big, with what it has and what it carries hidden.
 * @param {Genome} animal
 * @param {string} note
 */
function detail(animal, note) {
  shown?.remove();
  shown = new Pet(animal);
  const link = button('key', ['COPY LINK'], () => share(animal, animal.gen));
  const close = button('key', ['CLOSE'], closeDetail);
  byId('detail').replaceChildren(
    el(
      'div',
      'sheet',
      el('div', 'hello', el('span', 'tag', `GEN ${animal.gen}`), el('span', 'name', animal.name)),
      el('div', 'plot', shown.canvas),
      el('div', 'line', note),
      el('div', 'chips', ...chips(traitsOf(animal)), ...chips(carriedChips(animal).chips, true)),
      el('div', 'buttons', link, close),
    ),
  );
  byId('detail').hidden = false;
}

/** Close the detail window. */
function closeDetail() {
  shown?.remove();
  shown = null;
  byId('detail').hidden = true;
}

// ------------------------------------------------------------------ share links

/**
 * Copy a link to an animal (or hand it to the phone's share sheet).
 * @param {Genome} animal
 * @param {number} generation
 */
async function share(animal, generation) {
  play('tap');
  const url = `${location.origin}${location.pathname}#${encodeShare(animal, generation)}`;
  try {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      await navigator.share({ title: `${animal.name}, generation ${generation}`, url });
      return;
    }
    await navigator.clipboard.writeText(url);
    toast('LINK COPIED');
  } catch (error) {
    // the share sheet was closed: fine. No clipboard: show the link to copy by hand
    if (error instanceof DOMException && error.name === 'AbortError') return;
    showLink(url);
  }
}

/** Show a link to copy by hand. @param {string} url */
function showLink(url) {
  const field = /** @type {HTMLInputElement} */ (el('input', 'link'));
  field.readOnly = true;
  field.value = url;
  byId('detail').replaceChildren(
    el('div', 'sheet', el('div', 'line', 'Copy this link:'), field, button('key', ['CLOSE'], closeDetail)),
  );
  byId('detail').hidden = false;
  field.select();
}

/**
 * Somebody opened a link with an animal in it: show it and ask.
 * @param {Genome} animal
 * @param {number} generation
 */
function showShared(animal, generation) {
  clearExtras();
  const saved = stored();
  const pet = extra(animal);
  /** Leave the link behind: from here on the page is its own. */
  const settle = () => {
    history.replaceState(null, '', location.pathname + location.search);
    play('pick');
  };
  const buttons = [
    button('key wide go', [icon('heart'), `BREED ${animal.name.toUpperCase()}`], () => {
      settle();
      begin(animal, generation);
    }),
  ];
  if (saved) {
    buttons.push(
      button('key wide', [`BACK TO MY ${saved.mine.name.toUpperCase()}`], () => {
        settle();
        resume(saved);
      }),
    );
  } else {
    buttons.push(
      button('key wide', ['PICK MY OWN'], () => {
        settle();
        startPick();
      }),
    );
  }
  byId('shared').replaceChildren(
    el('div', 'title', 'SOMEBODY SENT YOU'),
    el('div', 'hello', el('span', 'tag', `GEN ${generation}`), el('span', 'name', animal.name)),
    el('div', 'plot', pet.canvas),
    el('div', 'chips', ...chips(traitsOf(animal)), ...chips(carriedChips(animal).chips, true)),
    ...buttons,
  );
  show('shared');
}

/** Go on with a run. @param {Run} run */
function resume(run) {
  state.run = run;
  renderTree();
  deal();
}

// ------------------------------------------------------------------ buttons and keys

/** The picture on the sound button. */
function paintSound() {
  byId('sound-button').replaceChildren(icon(muted() ? 'mute' : 'sound'));
}

let sureUntil = 0;
/** NEW: the first tap asks, the second starts over. */
function reset() {
  const node = byId('reset-button');
  play('tap');
  if (performance.now() < sureUntil) {
    sureUntil = 0;
    node.textContent = 'NEW';
    document.body.classList.remove('tree-open');
    closeDetail();
    startPick();
    return;
  }
  sureUntil = performance.now() + SURE_MS;
  node.textContent = 'SURE?';
  window.setTimeout(() => {
    if (performance.now() >= sureUntil) node.textContent = 'NEW';
  }, SURE_MS + 50);
}

/** @param {KeyboardEvent} event */
function onKey(event) {
  if (event.key === 'Escape') {
    closeDetail();
    document.body.classList.remove('tree-open');
    return;
  }
  if (!byId('detail').hidden) return;
  const go = event.key === 'Enter' || event.key === ' ';
  if (state.screen === 'match' && event.key === 'ArrowRight') decide(1);
  else if (state.screen === 'match' && event.key === 'ArrowLeft') decide(-1);
  else if (state.screen === 'match' && go && !state.top) dealAgain();
  else if (state.screen === 'reveal' && (go || event.key === 'ArrowRight')) deal();
  else return;
  event.preventDefault();
}

/** Wire the page up and open the first screen. */
function start() {
  fit();
  window.addEventListener('resize', () => {
    fit();
    [...byId('hand').children].forEach((cell, i) => fitStarter(state.hand[i], /** @type {HTMLElement} */ (cell)));
  });
  // sound only after the first touch
  window.addEventListener('pointerdown', wake, { once: true });
  window.addEventListener('keydown', wake, { once: true });
  window.addEventListener('keydown', onKey);
  byId('yes').append(icon('heart'));
  byId('nope').append(icon('cross'));
  byId('yes').addEventListener('click', () => decide(1));
  byId('nope').addEventListener('click', () => decide(-1));
  byId('again').addEventListener('click', () => {
    play('tap');
    dealHand();
  });
  byId('tree-button').addEventListener('click', toggleTree);
  byId('tree-close').addEventListener('click', toggleTree);
  byId('share-button').addEventListener('click', () => {
    if (state.run) share(state.run.mine, state.run.generation);
  });
  byId('reset-button').addEventListener('click', reset);
  byId('sound-button').addEventListener('click', () => {
    toggleMute();
    paintSound();
    play('tap');
  });
  byId('detail').addEventListener('click', (event) => {
    if (event.target === byId('detail')) closeDetail();
  });
  paintSound();

  // a link with an animal in it comes first; then the run that was kept; then a fresh start
  const sent = location.hash.length > 1 ? decodeShare(location.hash) : null;
  if (location.hash.length > 1 && !sent) history.replaceState(null, '', location.pathname + location.search);
  const saved = stored();
  if (sent) {
    renderTree();
    showShared(sent.animal, sent.generation);
  } else if (saved) resume(saved);
  else startPick();
  document.body.dataset.ready = '1';
}

start();
