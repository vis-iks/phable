// @ts-check
// The sounds of the breeding page, on the synth of the lobby (lib/sfx.js): a couple of oscillators each, no
// files. Nothing sounds before the first touch, and the mute switch is remembered (sfx.js keeps it in
// localStorage).
import { isMuted, noise, setMuted, tone, unlock } from '../lib/sfx.js';

/** Never the exact same sound twice. @param {number} f */
const vary = (f) => f * (0.94 + Math.random() * 0.12);

/**
 * A row of notes, one after the other.
 * @param {number[]} notes  Hz
 * @param {number} gap  seconds between them
 * @param {OscillatorType} type
 * @param {number} vol
 */
function tune(notes, gap, type, vol) {
  notes.forEach((f, i) => tone({ f, dur: gap * 1.6, type, vol, delay: i * gap }));
}

/** Every sound of the page, by name. @type {Record<string, () => void>} */
const SOUNDS = {
  // a tap on a button, a starter picked
  tap: () => tone({ f: vary(620), f2: 760, dur: 0.06, type: 'square', vol: 0.14 }),
  pick: () => tone({ f: 520, f2: 780, dur: 0.09, type: 'triangle', vol: 0.3 }),
  // a card flies off to the left: a sad slide down
  pass: () => {
    tone({ f: vary(420), f2: 170, dur: 0.2, type: 'triangle', vol: 0.3 });
    noise({ dur: 0.12, vol: 0.12, hp: 1800 });
  },
  // a card flies off to the right: a happy slide up
  like: () => {
    tone({ f: vary(440), f2: 990, dur: 0.16, type: 'triangle', vol: 0.32 });
    noise({ dur: 0.1, vol: 0.1, hp: 2400 });
  },
  // it's a match
  match: () => tune([523, 659, 784, 1047, 1319], 0.08, 'square', 0.18),
  // the two meet in a cloud of dust
  poof: () => {
    noise({ dur: 0.35, vol: 0.4, lp: 900 });
    tone({ f: 160, f2: 60, dur: 0.2, type: 'triangle', vol: 0.3 });
  },
  // the egg lands, wobbles and cracks
  egg: () => tone({ f: 240, f2: 420, dur: 0.14, type: 'sine', vol: 0.4 }),
  crack: () => {
    noise({ dur: 0.05, vol: 0.45, hp: 2600 });
    tone({ f: vary(1500), f2: 700, dur: 0.05, type: 'square', vol: 0.12 });
  },
  // the child is there
  reveal: () => {
    noise({ dur: 0.18, vol: 0.3, lp: 3200 });
    tune([392, 523, 659, 784, 1047], 0.09, 'triangle', 0.32);
  },
  // a deck ran dry: a trombone
  dry: () => tune([330, 311, 294, 220], 0.2, 'sawtooth', 0.14),
  // a new deck is dealt
  deal: () => [0, 0.06, 0.12].forEach((delay) => noise({ dur: 0.04, vol: 0.18, hp: 3000, delay })),
};

/**
 * Play a sound of the page (nothing before the first touch, or when muted).
 * @param {keyof typeof SOUNDS} name
 */
export function play(name) {
  SOUNDS[name]?.();
}

/** Call from the first touch: browsers only allow sound after one. */
export const wake = () => unlock();

/** Whether sound is off. */
export const muted = () => isMuted();

/** Turn sound off or on again. Called from a touch, so turning it on may start the audio. */
export function toggleMute() {
  setMuted(!isMuted());
  if (!isMuted()) unlock();
}
