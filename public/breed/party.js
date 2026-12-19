// @ts-check
// It's a match: the short celebration between a swipe to the right and the child. The two animals run at each
// other, hearts go up, they vanish in a cloud of dust, an egg drops out of it, wobbles, cracks and bursts.
// About three and a half seconds, and a tap skips it. Looks only: the child was bred before this starts.
import { el } from './dom.js';
import { Pet, icon } from './pets.js';
import { play } from './sound.js';

/** @typedef {import('../shared/joust-types.js').Genome} Genome */

/** When each beat starts, ms after the swipe. */
const BEATS = { meet: 1000, dust: 1700, hide: 1850, egg: 2250, cracks: [2700, 3050, 3350], end: 3500 };
/** A tap skips the celebration, but not before this: the swipe itself must not count. */
const SKIP_AFTER_MS = 350;
/** While the two are together a heart goes up this often, ms. */
const HEART_EVERY_MS = 110;
/** How far from the middle each of the two stops, as a share of the width of an animal. */
const MEETING_GAP = 0.27;
/** How many puffs the cloud of dust has. */
const PUFFS = 12;

/** The egg in art pixels, and what it is painted with. */
const EGG = { width: 15, height: 18, shell: '#fff3dc', shade: '#f6e3c0', ink: '#2e1f3e' };
/** Where the speckles of the egg are (in the child's coat colour). */
const SPECKLES = [
  [5, 4],
  [9, 6],
  [4, 9],
  [10, 11],
  [6, 13],
  [8, 9],
];
/** The cracks of the egg, one more with every stage: zigzag lines of pixels. */
const CRACKS = [
  [
    [2, 8],
    [3, 9],
    [4, 8],
    [5, 7],
    [6, 8],
  ],
  [
    [7, 9],
    [8, 8],
    [9, 9],
    [10, 8],
    [5, 6],
    [5, 5],
  ],
  [
    [11, 9],
    [12, 8],
    [8, 7],
    [9, 5],
    [8, 6],
    [6, 10],
    [6, 11],
    [7, 12],
  ],
];

/**
 * Whether a pixel is inside the egg: an ellipse that is longer above its middle than below.
 * @param {number} x
 * @param {number} y
 */
function inEgg(x, y) {
  const middleX = (EGG.width - 1) / 2;
  const middleY = 10.5;
  const reach = y < middleY ? middleY + 0.4 : EGG.height - 1 - middleY + 0.4;
  return ((x - middleX) / (middleX + 0.4)) ** 2 + ((y - middleY) / reach) ** 2 <= 1;
}

/**
 * Paint the egg with so many of its cracks.
 * @param {HTMLCanvasElement} canvas
 * @param {string} speckle  "#rrggbb"
 * @param {number} cracks
 */
function paintEgg(canvas, speckle, cracks) {
  const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  g.clearRect(0, 0, EGG.width, EGG.height);
  for (let y = 0; y < EGG.height; y++) {
    for (let x = 0; x < EGG.width; x++) {
      if (!inEgg(x, y)) continue;
      const rim = !inEgg(x - 1, y) || !inEgg(x + 1, y) || !inEgg(x, y - 1) || !inEgg(x, y + 1);
      const shaded = !inEgg(x + 2, y) || !inEgg(x, y + 2);
      g.fillStyle = rim ? EGG.ink : shaded ? EGG.shade : EGG.shell;
      g.fillRect(x, y, 1, 1);
    }
  }
  g.fillStyle = speckle;
  for (const [x, y] of SPECKLES) g.fillRect(x, y, 1, 1);
  g.fillStyle = EGG.ink;
  for (const crack of CRACKS.slice(0, cracks)) for (const [x, y] of crack) g.fillRect(x, y, 1, 1);
}

/**
 * Play the celebration on `stage` (which it fills and leaves filled) and call `done` when it is over or was
 * tapped away.
 * @param {HTMLElement} stage
 * @param {{ mine: Genome, partner: Genome, child: Genome }} family
 * @param {() => void} done
 */
export function celebrate(stage, { mine, partner, child }, done) {
  const left = new Pet(mine);
  const right = new Pet(partner, { flip: true });
  const banner = el('div', 'banner', "IT'S A MATCH!");
  const egg = /** @type {HTMLCanvasElement} */ (el('canvas', 'egg'));
  egg.width = EGG.width;
  egg.height = EGG.height;
  egg.hidden = true;
  const ground = el('div', 'ground', left.canvas, right.canvas, egg);
  stage.replaceChildren(banner, ground, el('div', 'hint', 'tap to skip'));
  left.running = true;
  right.running = true;

  const started = performance.now();
  /** The beats that have happened. @type {Set<string>} */
  const played = new Set();
  let lastHeart = 0;
  let over = false;
  let frame = 0;

  /** Do something once, when its time has come. @param {string} beat @param {number} at @param {number} t @param {() => void} act */
  const once = (beat, at, t, act) => {
    if (t < at || played.has(beat)) return;
    played.add(beat);
    act();
  };

  /** A heart that floats up from between the two and goes. */
  const heart = () => {
    const node = icon('heart');
    node.classList.add('heart');
    node.style.setProperty('--x', `${Math.round((Math.random() - 0.5) * 150)}px`);
    node.style.setProperty('--y', `${Math.round(Math.random() * 40)}px`);
    node.addEventListener('animationend', () => node.remove());
    ground.append(node);
  };

  /** The cloud of dust the two vanish in. */
  const dust = () => {
    for (let i = 0; i < PUFFS; i++) {
      const puff = el('span', 'puff');
      const turn = (i / PUFFS) * 2 * Math.PI;
      const reach = 30 + Math.random() * 60;
      puff.style.setProperty('--x', `${Math.round(Math.cos(turn) * reach)}px`);
      puff.style.setProperty('--y', `${Math.round(Math.sin(turn) * reach * 0.5)}px`);
      puff.style.setProperty('--size', `${24 + Math.round(Math.random() * 3) * 12}px`);
      puff.style.animationDelay = `${Math.round(Math.random() * 120)}ms`;
      puff.addEventListener('animationend', () => puff.remove());
      ground.append(puff);
    }
  };

  const end = () => {
    if (over) return;
    over = true;
    cancelAnimationFrame(frame);
    stage.removeEventListener('pointerdown', skip);
    left.remove();
    right.remove();
    done();
  };
  const skip = () => {
    if (performance.now() - started > SKIP_AFTER_MS) end();
  };
  stage.addEventListener('pointerdown', skip);

  /** @param {number} now */
  const step = (now) => {
    const t = now - started;
    // the run in: from outside the stage to nose to nose, slowing down
    const along = Math.min(1, t / BEATS.meet);
    const eased = 1 - (1 - along) ** 2;
    const width = left.canvas.offsetWidth;
    const from = ground.offsetWidth / 2 + width;
    const offset = from + (width * MEETING_GAP - from) * eased;
    left.canvas.style.transform = `translateX(${Math.round(-offset - width / 2)}px)`;
    right.canvas.style.transform = `translateX(${Math.round(offset - width / 2)}px) scaleX(-1)`;

    once('meet', BEATS.meet, t, () => {
      for (const pet of [left, right]) {
        pet.running = false;
        pet.mood = 'win';
        pet.startle();
      }
      banner.classList.add('on');
      play('match');
    });
    if (t >= BEATS.meet && t < BEATS.hide && now - lastHeart > HEART_EVERY_MS) {
      lastHeart = now;
      heart();
    }
    once('dust', BEATS.dust, t, () => {
      dust();
      play('poof');
    });
    once('hide', BEATS.hide, t, () => {
      left.canvas.hidden = true;
      right.canvas.hidden = true;
    });
    once('egg', BEATS.egg, t, () => {
      paintEgg(egg, child.c1, 0);
      egg.hidden = false;
      play('egg');
    });
    BEATS.cracks.forEach((at, i) =>
      once(`crack${i}`, at, t, () => {
        paintEgg(egg, child.c1, i + 1);
        egg.dataset.cracks = String(i + 1);
        play('crack');
      }),
    );
    if (t >= BEATS.end) end();
    else frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);
}
