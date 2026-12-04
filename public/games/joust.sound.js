// @ts-check
// Tiny Joust: its sounds. One map from named events to sounds (SOUNDS), two loops (the gallop and the
// music), and the mute switch.
//
// Every event has a synth voice made of the oscillators and noise of lib/sfx.js, so the game sounds without
// any files. Drop a recording into public/audio/joust/ and list it in manifest.json there, and that event
// plays the recording instead (see the README next to it). Files are fetched and decoded with Web Audio once
// sound is unlocked; an event whose file is missing or still loading plays its synth voice.
//
// Phones only make sound after a touch: lib/sfx.js creates the audio context on the first touch (app.js),
// and nothing here creates an audio node before that. Up to eight phones lie on one table, so not every
// sound plays everywhere (see the three scopes of SOUNDS, and bandPhone for the music).
import * as sfx from '../lib/sfx.js';

/**
 * A note of the synth and a burst of its noise (lib/sfx.js): f and f2 the pitch it starts and ends on, dur
 * seconds, vol 0..1, delay seconds, lp and hp filter the noise, out where it goes instead of the master gain.
 * @typedef {{ f?: number, f2?: number, dur?: number, type?: string, vol?: number, delay?: number, out?: AudioNode | null }} Note
 * @typedef {{ dur?: number, vol?: number, lp?: number, hp?: number, delay?: number, out?: AudioNode | null }} Burst
 */
/** lib/sfx.js is plain JavaScript: this says what this file uses of it. */
const { audio, tone, noise, unlock, isMuted, setMuted } =
  /** @type {{
   *   audio: () => { ac: AudioContext, master: GainNode } | null,
   *   tone: (note: Note) => void,
   *   noise: (burst: Burst) => void,
   *   unlock: () => void,
   *   isMuted: () => boolean,
   *   setMuted: (muted: boolean) => void,
   * }} */ (/** @type {unknown} */ (sfx));

/**
 * Who hears an event.
 * - own: this phone alone made it happen (a button, my own strike): full volume, here only.
 * - duel: it belongs to one duel: full volume on the phones of its two knights, silent on the others.
 * - table: it is for everybody (the countdown, the fanfare): every phone plays it, each at 1 / sqrt(phones)
 *   of the volume, so a full table is about as loud as one phone.
 * @typedef {'own' | 'duel' | 'table'} Scope
 */
/**
 * What a synth voice is handed: v volume (0..1), r rate (1 normal; pitch and speed follow it), d delay in s.
 * @typedef {{ v: number, r: number, d: number }} Voice
 */

/** @param {Voice} o @param {Note} t */
const T = (o, t) => tone({ ...t, vol: (t.vol ?? 0.5) * o.v, delay: (t.delay ?? 0) + o.d });
/** @param {Voice} o @param {Burst} n */
const N = (o, n) => noise({ ...n, vol: (n.vol ?? 0.4) * o.v, delay: (n.delay ?? 0) + o.d });
/** Never the exact same sound twice. @param {number} f */
const vary = (f) => f * (0.94 + Math.random() * 0.12);

/**
 * Every sound event of the game: who hears it, and its synth voice. The name is also the name of its file
 * in public/audio/joust/ (without the extension).
 * @type {Record<string, { scope: Scope, synth: (o: Voice) => void }>}
 */
export const SOUNDS = {
  // ---- the fitting room (this phone only)
  step: { scope: 'own', synth: (o) => T(o, { f: vary(620), f2: 760, dur: 0.06, type: 'square', vol: 0.14 }) },
  pick: { scope: 'own', synth: (o) => T(o, { f: 520, f2: 780, dur: 0.09, type: 'triangle', vol: 0.3 }) },
  buy: {
    scope: 'own',
    synth: (o) => {
      T(o, { f: 990, dur: 0.06, type: 'square', vol: 0.16 });
      T(o, { f: 1480, dur: 0.12, type: 'square', vol: 0.16, delay: 0.06 });
    },
  },
  deny: { scope: 'own', synth: (o) => T(o, { f: 190, f2: 120, dur: 0.16, type: 'sawtooth', vol: 0.18 }) },
  ride: {
    scope: 'own',
    synth: (o) => {
      T(o, { f: 392, dur: 0.09, type: 'square', vol: 0.2 });
      T(o, { f: 523, dur: 0.09, type: 'square', vol: 0.2, delay: 0.09 });
      T(o, { f: 784, dur: 0.18, type: 'square', vol: 0.2, delay: 0.18 });
    },
  },
  // ---- the beats of a round (everybody)
  vs: {
    scope: 'table',
    synth: (o) => {
      T(o, { f: 196, f2: 147, dur: 0.3, type: 'sawtooth', vol: 0.22 });
      N(o, { dur: 0.18, vol: 0.2, lp: 700 });
    },
  },
  tick: { scope: 'table', synth: (o) => T(o, { f: 660, dur: 0.07, type: 'square', vol: 0.2 }) },
  go: { scope: 'table', synth: (o) => T(o, { f: 660, f2: 1320, dur: 0.22, type: 'square', vol: 0.26 }) },
  crowd_cheer: {
    scope: 'table',
    synth: (o) => {
      N(o, { dur: 0.9, vol: 0.22, lp: 2600 });
      for (let i = 0; i < 4; i++) {
        T(o, {
          f: vary(700 + i * 90),
          f2: vary(900),
          dur: 0.2,
          type: 'triangle',
          vol: 0.05,
          delay: i * 0.11,
        });
      }
    },
  },
  crowd_gasp: {
    scope: 'table',
    synth: (o) => {
      N(o, { dur: 0.35, vol: 0.16, hp: 1400 });
      T(o, { f: 520, f2: 300, dur: 0.3, type: 'sine', vol: 0.08 });
    },
  },
  fanfare: {
    scope: 'table',
    synth: (o) => {
      [523, 523, 659, 784, 1047, 784, 1047].forEach((f, i) => {
        T(o, { f, dur: i === 6 ? 0.5 : 0.14, type: 'square', vol: 0.2, delay: i * 0.15 });
        T(o, { f: f / 2, dur: 0.14, type: 'triangle', vol: 0.2, delay: i * 0.15 });
      });
    },
  },
  // ---- the charge (the two phones of the duel)
  lance_down: { scope: 'duel', synth: (o) => N(o, { dur: 0.16, vol: 0.14, hp: 1800 }) },
  trumpet: {
    scope: 'duel',
    synth: (o) => {
      T(o, { f: 310 * o.r, f2: 520 * o.r, dur: 0.22, type: 'sawtooth', vol: 0.16 });
      T(o, { f: 520 * o.r, f2: 430 * o.r, dur: 0.3, type: 'sawtooth', vol: 0.16, delay: 0.2 });
    },
  },
  jet: {
    scope: 'duel',
    synth: (o) => {
      N(o, { dur: 0.7, vol: 0.2, hp: 700 });
      T(o, { f: 90, f2: 170, dur: 0.6, type: 'sawtooth', vol: 0.12 });
    },
  },
  // ---- the hit (the two phones of the duel)
  thud: {
    scope: 'duel',
    synth: (o) => {
      T(o, { f: 120, f2: 42, dur: 0.2, type: 'sine', vol: 0.6 });
      N(o, { dur: 0.08, vol: 0.3, lp: 500 });
    },
  },
  hit_glance: {
    scope: 'duel',
    synth: (o) => {
      T(o, { f: vary(900), f2: 500, dur: 0.07, type: 'triangle', vol: 0.2 });
      N(o, { dur: 0.06, vol: 0.14, hp: 2000 });
    },
  },
  hit_clean: {
    scope: 'duel',
    synth: (o) => {
      T(o, { f: vary(260), f2: 80, dur: 0.14, type: 'square', vol: 0.3 });
      N(o, { dur: 0.1, vol: 0.3, lp: 2400 });
    },
  },
  hit_perfect: {
    scope: 'duel',
    synth: (o) => {
      T(o, { f: 300, f2: 60, dur: 0.2, type: 'square', vol: 0.34 });
      N(o, { dur: 0.16, vol: 0.36, lp: 3200 });
      T(o, { f: 1320, dur: 0.1, type: 'square', vol: 0.12, delay: 0.05 });
      T(o, { f: 1760, dur: 0.2, type: 'square', vol: 0.12, delay: 0.13 });
    },
  },
  miss: { scope: 'duel', synth: (o) => N(o, { dur: 0.28, vol: 0.18, hp: 900 }) },
  lance_break: {
    scope: 'duel',
    synth: (o) => {
      N(o, { dur: 0.09, vol: 0.34, hp: 1200 });
      T(o, { f: vary(480), f2: 160, dur: 0.07, type: 'sawtooth', vol: 0.2 });
      N(o, { dur: 0.05, vol: 0.2, hp: 2600, delay: 0.07 });
    },
  },
  splat: {
    scope: 'duel',
    synth: (o) => {
      N(o, { dur: 0.14, vol: 0.3, lp: 800 });
      T(o, { f: 170, f2: 60, dur: 0.12, type: 'sawtooth', vol: 0.14 });
    },
  },
  fall: {
    scope: 'duel',
    synth: (o) => {
      T(o, { f: 700, f2: 180, dur: 0.45, type: 'sine', vol: 0.14 });
      N(o, { dur: 0.16, vol: 0.34, lp: 600, delay: 0.5 });
      T(o, { f: 90, f2: 45, dur: 0.18, type: 'sine', vol: 0.4, delay: 0.5 });
    },
  },
  // ---- how it went (this phone only)
  win: {
    scope: 'own',
    synth: (o) =>
      [523, 659, 784, 1047].forEach((f, i) =>
        T(o, { f, dur: 0.14, type: 'triangle', vol: 0.3, delay: i * 0.09 }),
      ),
  },
  lose: {
    scope: 'own',
    synth: (o) =>
      [330, 262, 196].forEach((f, i) =>
        T(o, { f, f2: f * 0.92, dur: 0.2, type: 'sawtooth', vol: 0.14, delay: i * 0.13 }),
      ),
  },
  coins: {
    scope: 'own',
    synth: (o) =>
      [1175, 1568, 1175, 1568].forEach((f, i) =>
        T(o, { f, dur: 0.05, type: 'square', vol: 0.12, delay: i * 0.06 }),
      ),
  },
  // ---- the gallop: one step of each kind of mount; the loop below repeats it with the speed
  gallop_hooves: {
    scope: 'duel',
    synth: (o) => {
      T(o, { f: vary(110) * o.r, f2: 55, dur: 0.06, type: 'sine', vol: 0.3 });
      N(o, { dur: 0.04, vol: 0.12, lp: 900 });
    },
  },
  gallop_wheels: { scope: 'duel', synth: (o) => N(o, { dur: 0.05, vol: 0.12, hp: 1500 }) },
  gallop_wings: { scope: 'duel', synth: (o) => N(o, { dur: 0.16, vol: 0.14, lp: 700 }) },
  gallop_hop: {
    scope: 'duel',
    synth: (o) => T(o, { f: 180 * o.r, f2: 420 * o.r, dur: 0.12, type: 'sine', vol: 0.22 }),
  },
};

/** The two pieces of music. A recording replaces the generated tune like any other event's. */
export const MUSIC_FILES = { room: 'music_room', track: 'music_track' };

/**
 * A debug counter: how often each event was asked for (`cues`, counted whether or not there is sound),
 * how many of those were really played (`played`), and which loops are running. The play-through checks
 * read it; nobody can listen in a test.
 */
export const soundLog = {
  /** @type {Record<string, number>} */
  cues: {},
  played: 0,
  music: '',
  gallop: '',
  files: 0,
};

// ------------------------------------------------------------------ recordings
/** Where the recordings are. */
const AUDIO_PATH = '/audio/joust/';
/** The recordings that have been decoded, by event name. @type {Record<string, AudioBuffer>} */
const buffers = {};
let loading = false;

/** Fetch and decode the recordings the manifest lists. Once, and only when there is an audio context. */
async function loadFiles() {
  const a = audio();
  if (loading || !a || typeof fetch === 'undefined') return;
  loading = true;
  try {
    const manifest = await (await fetch(AUDIO_PATH + 'manifest.json')).json();
    const files = /** @type {[string, unknown][]} */ (Object.entries(manifest.files || {}));
    await Promise.all(
      files.map(async ([name, file]) => {
        try {
          const data = await (await fetch(AUDIO_PATH + String(file))).arrayBuffer();
          buffers[name] = await a.ac.decodeAudioData(data);
          soundLog.files++;
        } catch {
          /* a missing or broken file: the synth voice stays */
        }
      }),
    );
  } catch {
    /* no manifest: synth voices only */
  }
}

/**
 * Play a recording.
 * @param {AudioBuffer} buffer @param {number} volume @param {number} rate @param {number} delay
 * @param {boolean} [loop]
 */
function playFile(buffer, volume, rate, delay, loop = false) {
  const a = audio();
  if (!a) return null;
  const source = a.ac.createBufferSource();
  const gain = a.ac.createGain();
  source.buffer = buffer;
  source.loop = loop;
  source.playbackRate.value = rate;
  gain.gain.value = volume;
  source.connect(gain);
  gain.connect(a.master);
  source.start(a.ac.currentTime + delay);
  return { source, gain };
}

// ------------------------------------------------------------------ events
/**
 * The volume of a table-wide sound on one phone of a table of `phones`.
 * @param {number} phones
 */
export const tableVolume = (phones) => 1 / Math.sqrt(Math.max(1, phones));

/**
 * Play an event. The caller decides whether this phone should hear it at all (the scope of the event says
 * who should) and hands in the volume for a table-wide one.
 * @param {string} name  a key of SOUNDS
 * @param {{ volume?: number, rate?: number, delay?: number }} [how]
 */
export function cue(name, { volume = 1, rate = 1, delay = 0 } = {}) {
  soundLog.cues[name] = (soundLog.cues[name] || 0) + 1;
  const sound = SOUNDS[name];
  if (!sound || !audio()) return;
  loadFiles();
  soundLog.played++;
  if (buffers[name]) playFile(buffers[name], volume, rate, delay);
  else sound.synth({ v: volume, r: rate, d: delay });
}

// ------------------------------------------------------------------ the gallop
/** The steps of a mount at full speed are this far apart, seconds, by kind of mount. */
const STEP_SECONDS = { hooves: 0.16, wheels: 0.07, wings: 0.26, hop: 0.36 };
/** @typedef {keyof typeof STEP_SECONDS} Gait */
/** @type {{ gait: Gait | null, nextAt: number, file: ReturnType<typeof playFile> }} */
const run = { gait: null, nextAt: 0, file: null };

/**
 * Keep the gallop going: call every frame with the kind of mount and how fast it is going (0..1 of its top
 * speed), or with null when nothing runs. Steps come faster and a little higher with the speed.
 * @param {Gait | null} gait
 * @param {number} [speed]
 */
export function gallop(gait, speed = 1) {
  const a = audio();
  if (gait !== run.gait) {
    run.file?.source.stop();
    run.file = null;
    run.gait = gait;
    run.nextAt = 0;
    soundLog.gallop = gait || '';
    if (gait) soundLog.cues['gallop_' + gait] = (soundLog.cues['gallop_' + gait] || 0) + 1;
  }
  if (!gait || !a) return;
  const rate = 0.6 + 0.6 * Math.max(0, Math.min(1, speed));
  const buffer = buffers['gallop_' + gait];
  if (buffer) {
    // a recording loops, faster with the speed
    run.file ||= playFile(buffer, 0.8, rate, 0, true);
    if (run.file) run.file.source.playbackRate.value = rate;
    return;
  }
  const now = a.ac.currentTime;
  if (now < run.nextAt) return;
  run.nextAt = now + STEP_SECONDS[gait] / rate;
  SOUNDS['gallop_' + gait].synth({ v: 0.8, r: rate, d: 0 });
}

/**
 * How a mount sounds when it runs.
 * @param {{ wheel: number, wing: number, hop: number, spring: number }} genome
 * @returns {Gait}
 */
export function gaitOf(genome) {
  if (genome.wheel > 0.35) return 'wheels';
  if (genome.hop + genome.spring > 0.5) return 'hop';
  if (genome.wing > 0.5) return 'wings';
  return 'hooves';
}

// ------------------------------------------------------------------ the music
/** Music is this much quieter than the effects. */
const MUSIC_VOLUME = 0.3;
/**
 * The generated tunes: steps per minute, and for each step the note of the lead and of the bass as
 * semitones above A3 (null: a rest). Sixteen steps, then round again.
 */
const TUNES = {
  room: {
    stepsPerMinute: 200,
    lead: [0, null, 4, 7, null, 4, 9, null, 7, null, 4, 7, 12, null, 9, null],
    bass: [-12, null, null, -12, -5, null, null, null, -8, null, null, -8, -5, null, -3, null],
  },
  track: {
    stepsPerMinute: 320,
    lead: [0, 0, 7, null, 5, 7, 10, null, 12, null, 10, 7, 5, null, 7, null],
    bass: [-12, null, -12, null, -12, null, -5, null, -7, null, -7, null, -5, null, -5, -3],
  },
};
/** @typedef {keyof typeof TUNES} Tune */
/** @type {{ tune: Tune | null, step: number, nextAt: number, timer: ReturnType<typeof setInterval> | null, file: ReturnType<typeof playFile>, bus: GainNode | null }} */
const band = { tune: null, step: 0, nextAt: 0, timer: null, file: null, bus: null };
/** Notes are scheduled this far ahead, seconds, every MUSIC_TICK_MS. */
const MUSIC_AHEAD = 0.4;
const MUSIC_TICK_MS = 120;

/** @param {number} semitones  above A3 */
const pitch = (semitones) => 220 * 2 ** (semitones / 12);

/** Schedule the notes of the tune that are due soon. */
function playAhead() {
  const a = audio();
  const tune = band.tune ? TUNES[band.tune] : null;
  if (!a || !tune || !band.tune) return;
  const file = buffers[MUSIC_FILES[band.tune]];
  if (file) {
    band.file ||= playFile(file, MUSIC_VOLUME, 1, 0, true);
    return;
  }
  if (!band.bus) {
    band.bus = a.ac.createGain();
    band.bus.gain.value = MUSIC_VOLUME;
    band.bus.connect(a.master);
  }
  const stepSeconds = 60 / tune.stepsPerMinute;
  const now = a.ac.currentTime;
  if (band.nextAt < now) band.nextAt = now + 0.05;
  while (band.nextAt < now + MUSIC_AHEAD) {
    const at = band.step % tune.lead.length;
    const delay = band.nextAt - now;
    const lead = tune.lead[at];
    const bass = tune.bass[at];
    if (lead !== null)
      tone({ f: pitch(lead), dur: stepSeconds * 0.9, type: 'square', vol: 0.16, delay, out: band.bus });
    if (bass !== null)
      tone({ f: pitch(bass), dur: stepSeconds * 1.6, type: 'triangle', vol: 0.3, delay, out: band.bus });
    band.step++;
    band.nextAt += stepSeconds;
  }
}

/**
 * Play a piece of music, or none. Call as often as you like: it only changes when the piece does.
 * @param {Tune | null} tune
 */
export function music(tune) {
  if (tune === band.tune) return;
  band.file?.source.stop();
  band.file = null;
  band.tune = tune;
  band.step = 0;
  band.nextAt = 0;
  soundLog.music = tune || '';
  if (band.timer) clearInterval(band.timer);
  band.timer = tune ? setInterval(playAhead, MUSIC_TICK_MS) : null;
}

/**
 * Whether this phone is the one that plays the music. Loops on several phones would not stay in step, so
 * one phone is the band: the first player of the table who has a phone.
 * @param {{ id: string, bot?: boolean }[]} players
 * @param {string} me
 */
export const bandPhone = (players, me) => players.find((p) => !p.bot)?.id === me;

// ------------------------------------------------------------------ the mute switch
/** Whether sound is off on this phone. It is remembered (lib/sfx.js keeps it in localStorage). */
export const muted = () => isMuted();

/** Turn sound off or on again. Called from a touch, so turning it on may start the audio. */
export function toggleMute() {
  const off = !isMuted();
  setMuted(off);
  if (off) {
    gallop(null);
    run.file = null;
    band.file?.source.stop();
    band.file = null;
  } else unlock();
}

/** Everything that loops, off: the game is over or was left. */
export function silence() {
  gallop(null);
  music(null);
}
