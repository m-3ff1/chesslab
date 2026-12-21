/**
 * Synthesised sound effects (Web Audio). No audio files are shipped, so
 * there is nothing to license and nothing extra to download.
 */
export type SoundName = 'coin' | 'star' | 'whoosh' | 'move' | 'capture' | 'check' | 'great' | 'best' | 'excellent' | 'good' | 'inaccuracy' | 'mistake' | 'blunder' | 'solve' | 'wrong' | 'streak' | 'levelup' | 'correct';

let ctx: AudioContext | null = null;
function audio(): AudioContext | null {
  if (typeof window === 'undefined' || !('AudioContext' in window)) return null;
  ctx ??= new AudioContext();
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

const NOTE = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

function tone(c: AudioContext, at: number, midi: number, dur: number, type: OscillatorType, gain: number, out: AudioNode) {
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(NOTE(midi), at);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(gain, at + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(out);
  o.start(at);
  o.stop(at + dur + 0.02);
}

function noise(c: AudioContext, at: number, dur: number, freq: number, gain: number, out: AudioNode) {
  const len = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = 1.2;
  const g = c.createGain();
  g.gain.value = gain;
  src.connect(f).connect(g).connect(out);
  src.start(at);
}

const SCORES: Record<SoundName, (c: AudioContext, t: number, out: AudioNode, level: number) => void> = {
  // Pitch climbs with each orb collected, like coins.
  coin: (c, t, o, level) => {
    const n = 84 + Math.min(14, level);
    tone(c, t, n, 0.09, 'square', 0.05, o);
    tone(c, t + 0.045, n + 7, 0.14, 'triangle', 0.09, o);
  },
  star: (c, t, o, level) => {
    const root = [76, 79, 84][Math.max(0, Math.min(2, level - 1))]!;
    [root, root + 4, root + 7, root + 12].forEach((n, i) => tone(c, t + i * 0.03, n, 0.35, 'triangle', 0.12, o));
  },
  whoosh: (c, t, o) => noise(c, t, 0.25, 1200, 0.5, o),
  move: (c, t, o) => noise(c, t, 0.06, 1800, 0.9, o),
  capture: (c, t, o) => {
    noise(c, t, 0.09, 900, 1.2, o);
    tone(c, t, 45, 0.12, 'sine', 0.25, o);
  },
  check: (c, t, o) => {
    tone(c, t, 76, 0.12, 'triangle', 0.18, o);
    tone(c, t + 0.07, 81, 0.16, 'triangle', 0.16, o);
  },
  correct: (c, t, o) => tone(c, t, 79, 0.18, 'sine', 0.2, o),
  good: (c, t, o) => {
    tone(c, t, 76, 0.16, 'sine', 0.18, o);
    tone(c, t + 0.07, 83, 0.22, 'sine', 0.16, o);
  },
  excellent: (c, t, o) => [72, 79, 84].forEach((n, i) => tone(c, t + i * 0.06, n, 0.26, 'sine', 0.18, o)),
  best: (c, t, o) => [72, 76, 79, 84].forEach((n, i) => tone(c, t + i * 0.055, n, 0.32, 'triangle', 0.17, o)),
  great: (c, t, o) => {
    [72, 76, 79, 84, 88, 91].forEach((n, i) => tone(c, t + i * 0.05, n, 0.45, 'triangle', 0.16, o));
    [96, 100].forEach((n, i) => tone(c, t + 0.32 + i * 0.04, n, 0.6, 'sine', 0.08, o));
  },
  inaccuracy: (c, t, o) => tone(c, t, 67, 0.22, 'sine', 0.14, o),
  mistake: (c, t, o) => {
    tone(c, t, 64, 0.2, 'triangle', 0.15, o);
    tone(c, t + 0.1, 60, 0.28, 'triangle', 0.14, o);
  },
  blunder: (c, t, o) => {
    tone(c, t, 55, 0.3, 'sawtooth', 0.09, o);
    tone(c, t + 0.12, 50, 0.45, 'sawtooth', 0.08, o);
    noise(c, t, 0.2, 300, 0.8, o);
  },
  wrong: (c, t, o) => {
    tone(c, t, 52, 0.18, 'square', 0.06, o);
    tone(c, t + 0.09, 49, 0.24, 'square', 0.05, o);
  },
  solve: (c, t, o) => {
    [72, 76, 79, 84].forEach((n, i) => tone(c, t + i * 0.07, n, 0.4, 'triangle', 0.17, o));
    tone(c, t + 0.3, 88, 0.7, 'sine', 0.1, o);
  },
  streak: (c, t, o, level) => {
    const root = 67 + Math.min(17, level);
    [root, root + 4, root + 7].forEach((n, i) => tone(c, t + i * 0.045, n, 0.28, 'triangle', 0.15, o));
  },
  levelup: (c, t, o) => {
    [60, 64, 67, 72, 76, 79, 84].forEach((n, i) => tone(c, t + i * 0.07, n, 0.5, 'triangle', 0.15, o));
    [72, 76, 79].forEach((n) => tone(c, t + 0.56, n, 1.1, 'sine', 0.1, o));
  },
};

export function playSound(name: SoundName, level = 0) {
  const c = audio();
  if (!c) return;
  const master = c.createGain();
  master.gain.value = 0.55;
  master.connect(c.destination);
  SCORES[name](c, c.currentTime + 0.005, master, level);
}
