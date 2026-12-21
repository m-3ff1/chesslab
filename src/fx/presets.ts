import type { BurstSpec } from './particles';

/**
 * Effect presets, from quiet to loud. The size of the celebration follows
 * the quality of the move or result, so a great find feels different from
 * a merely good move.
 */
export type FxPreset =
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'book'
  | 'inaccuracy'
  | 'mistake'
  | 'blunder'
  | 'solve'
  | 'solveBig'
  | 'streak'
  | 'levelup'
  | 'tick';

const GOLD = ['#ffd75e', '#ffc23a', '#fff1b8', '#ffb020', '#ffffff'];
const GREEN = ['#53c48e', '#8fe0b6', '#2c9a68', '#d6f5e4'];
const BLUE = ['#8aa8ee', '#5d86e6', '#c9d8fb', '#ffffff'];
const CONFETTI = ['#ffd75e', '#5d86e6', '#53c48e', '#ef6b62', '#ef8a52', '#c9d8fb', '#ffffff'];
const EMBER = ['#ffb020', '#ff7a1a', '#ffd75e', '#ff5a36'];

const base: Omit<BurstSpec, 'count' | 'colors'> = {
  shapes: ['spark', 'dot'],
  speed: [120, 320],
  size: [2, 4],
  life: [0.5, 0.9],
  gravity: 380,
  drag: 0.94,
  angle: -Math.PI / 2,
  spread: Math.PI * 2,
  rings: 0,
  ringColor: '#ffffff',
  ringRadius: 40,
};

export const PRESETS: Record<FxPreset, BurstSpec | null> = {
  great: { ...base, count: 110, colors: GOLD, shapes: ['spark', 'star', 'confetti', 'dot'], speed: [220, 620], size: [3, 7], life: [0.8, 1.5], rings: 3, ringColor: '#ffd75e', ringRadius: 70 },
  best: { ...base, count: 60, colors: [...GOLD, ...BLUE], shapes: ['spark', 'star', 'dot'], speed: [180, 460], size: [2.5, 5.5], life: [0.6, 1.1], rings: 2, ringColor: '#ffd75e', ringRadius: 52 },
  excellent: { ...base, count: 34, colors: [...GREEN, ...BLUE], speed: [150, 360], size: [2, 4.5], life: [0.5, 0.9], rings: 1, ringColor: '#53c48e', ringRadius: 44 },
  good: { ...base, count: 16, colors: GREEN, speed: [100, 240], size: [2, 3.5], life: [0.4, 0.7], rings: 1, ringColor: '#8fe0b6', ringRadius: 30 },
  book: { ...base, count: 10, colors: ['#c4a27c', '#e8d5bd', '#ffffff'], speed: [80, 180], size: [2, 3], life: [0.4, 0.7] },
  inaccuracy: { ...base, count: 10, colors: ['#e0b04a', '#f3d58e'], speed: [60, 150], size: [2, 3.5], life: [0.4, 0.7], gravity: 520 },
  mistake: { ...base, count: 14, colors: ['#ef8a52', '#f7b48f'], speed: [60, 170], size: [2, 4], life: [0.4, 0.8], gravity: 620 },
  blunder: { ...base, count: 22, colors: ['#ef6b62', '#b3302a', '#5b1a16'], shapes: ['dot', 'spark'], speed: [60, 200], size: [2.5, 5], life: [0.5, 0.9], gravity: 900, rings: 1, ringColor: '#ef6b62', ringRadius: 38 },
  solve: { ...base, count: 90, colors: CONFETTI, shapes: ['confetti', 'confetti', 'spark', 'star'], speed: [260, 640], size: [4, 8], life: [1.1, 1.9], gravity: 700, drag: 0.965, rings: 2, ringColor: '#53c48e', ringRadius: 90 },
  solveBig: { ...base, count: 170, colors: CONFETTI, shapes: ['confetti', 'confetti', 'star', 'spark'], speed: [320, 820], size: [4, 9], life: [1.3, 2.3], gravity: 640, drag: 0.968, rings: 3, ringColor: '#ffd75e', ringRadius: 120 },
  streak: { ...base, count: 26, colors: EMBER, shapes: ['ember', 'spark'], speed: [80, 240], size: [2, 4.5], life: [0.6, 1.2], gravity: -260, drag: 0.95, angle: -Math.PI / 2, spread: Math.PI * 0.9 },
  levelup: { ...base, count: 240, colors: CONFETTI, shapes: ['confetti', 'confetti', 'star', 'spark'], speed: [380, 980], size: [4, 9], life: [1.6, 2.8], gravity: 620, drag: 0.972, rings: 3, ringColor: '#ffd75e', ringRadius: 160 },
  tick: null,
};
