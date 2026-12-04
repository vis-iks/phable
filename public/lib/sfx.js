// Tiny synth: every sound is a couple of oscillators, no audio files. Quiet by default; mute with ?mute=1 or localStorage.mute = '1'.
let ac = null, master = null, muted = false;
try { muted = new URLSearchParams(location.search).get('mute') === '1' || localStorage.getItem('mute') === '1'; } catch { /* no DOM */ }

/** Browsers only allow audio after a user gesture: call from the first touch. */
export function unlock() {
  if (muted || typeof AudioContext === 'undefined') return;
  try {
    ac ||= new AudioContext();
    if (!master) { master = ac.createGain(); master.gain.value = 0.35; master.connect(ac.destination); }
    if (ac.state === 'suspended') ac.resume();
  } catch { /* audio unavailable */ }
}
export const setMuted = (m) => { muted = m; if (m && ac?.state === 'running') ac.suspend(); else if (!m && ac?.state === 'suspended') ac.resume(); try { localStorage.setItem('mute', m ? '1' : '0'); } catch { /* private mode */ } };
export const isMuted = () => muted;

/** The audio context and the gain every sound goes through, or null before the first touch (or when muted). For modules that bring their own sounds (games/joust.sound.js). */
export const audio = () => (muted || !ac || !master ? null : { ac, master });

/** One oscillator note. `out`: where it goes instead of the master gain (a quieter bus, say). */
export function tone({ f = 440, f2 = f, dur = 0.12, type = 'sine', vol = 0.5, delay = 0, out = master }) {
  if (muted || !ac || !master) return;
  const t = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.02);
}
/** A burst of filtered noise that dies away. `hp`: a high-pass instead of a low-pass at `lp` (hiss, not thud). */
export function noise({ dur = 0.1, vol = 0.4, lp = 1800, hp = 0, delay = 0, out = master }) {
  if (muted || !ac || !master) return;
  const n = Math.floor(ac.sampleRate * dur), buf = ac.createBuffer(1, n, ac.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = buf; f.type = hp ? 'highpass' : 'lowpass'; f.frequency.value = hp || lp; g.gain.value = vol; s.connect(f); f.connect(g); g.connect(out); s.start(ac.currentTime + delay);
}
const jitter = (f) => f * (0.93 + Math.random() * 0.14);       // never the exact same boop twice

/** Named sounds. `s` = strength 0..1. */
export const sfx = {
  hit(s = 0.5) { tone({ f: jitter(180 + s * 120), f2: 60, dur: 0.1 + s * 0.08, type: 'triangle', vol: 0.3 + s * 0.4 }); if (s > 0.5) noise({ dur: 0.07, vol: 0.25 * s }); },
  boop(s = 0.5) { tone({ f: jitter(520 + s * 300), f2: jitter(700), dur: 0.09, type: 'sine', vol: 0.4 }); },
  boing() { tone({ f: 220, f2: 620, dur: 0.22, type: 'sine', vol: 0.5 }); tone({ f: 330, f2: 780, dur: 0.2, type: 'triangle', vol: 0.2, delay: 0.03 }); },
  squeak() { tone({ f: jitter(900), f2: jitter(1500), dur: 0.08, type: 'square', vol: 0.12 }); },
  coin() { tone({ f: 880, f2: 880, dur: 0.07, type: 'square', vol: 0.18 }); tone({ f: 1320, f2: 1320, dur: 0.14, type: 'square', vol: 0.18, delay: 0.07 }); },
  splat() { noise({ dur: 0.16, vol: 0.5, lp: 900 }); tone({ f: 140, f2: 40, dur: 0.18, type: 'sawtooth', vol: 0.3 }); },
  smash() { noise({ dur: 0.22, vol: 0.55, lp: 2600 }); tone({ f: 120, f2: 40, dur: 0.25, type: 'square', vol: 0.3 }); },
  tick() { tone({ f: 1000, f2: 1000, dur: 0.03, type: 'square', vol: 0.12 }); },
  go() { tone({ f: 520, f2: 1040, dur: 0.18, type: 'square', vol: 0.25 }); },
  win() { [523, 659, 784, 1047].forEach((f, i) => tone({ f, f2: f, dur: 0.16, type: 'triangle', vol: 0.35, delay: i * 0.1 })); },
  lose() { [330, 262, 196].forEach((f, i) => tone({ f, f2: f * 0.9, dur: 0.22, type: 'sawtooth', vol: 0.2, delay: i * 0.14 })); },
  goal() { sfx.win(); noise({ dur: 0.3, vol: 0.25, lp: 3500 }); },
  place() { tone({ f: 300, f2: 180, dur: 0.1, type: 'triangle', vol: 0.4 }); },
  jump() { tone({ f: 260, f2: 520, dur: 0.12, type: 'square', vol: 0.12 }); },
  zap() { tone({ f: 1400, f2: 200, dur: 0.18, type: 'sawtooth', vol: 0.25 }); },
};
export function play(kind, s = 0.5) { sfx[kind]?.(s); }
