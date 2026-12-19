/**
 * Computer levels. These are configurations of Stockfish's "Skill Level"
 * option and search limits, not rating estimates: ChessLab does not claim a
 * human Elo for any level.
 */
export interface EngineLevel {
  level: number;
  skill: number;
  limits: { depth?: number; movetime?: number };
  description: string;
}

export const LEVELS: EngineLevel[] = [
  { level: 1, skill: 0, limits: { depth: 1 }, description: 'Looks one move ahead and often misses threats.' },
  { level: 2, skill: 2, limits: { depth: 2 }, description: 'Sees simple captures, blunders regularly.' },
  { level: 3, skill: 4, limits: { depth: 3 }, description: 'Punishes loose pieces some of the time.' },
  { level: 4, skill: 6, limits: { depth: 5 }, description: 'Solid at short tactics, weak long-term play.' },
  { level: 5, skill: 9, limits: { movetime: 150 } , description: 'Consistent tactics, occasional inaccuracies.' },
  { level: 6, skill: 12, limits: { movetime: 300 }, description: 'Plays purposeful moves; mistakes are rarer.' },
  { level: 7, skill: 15, limits: { movetime: 500 }, description: 'Strong club-player style play.' },
  { level: 8, skill: 18, limits: { movetime: 800 }, description: 'Very strong; mistakes are subtle.' },
  { level: 9, skill: 20, limits: { movetime: 1200 }, description: 'Full strength with a short think.' },
  { level: 10, skill: 20, limits: { movetime: 2500 }, description: 'Full strength, longer think.' },
];

export const TIME_CONTROLS: { id: string; label: string; base: number | null; inc: number }[] = [
  { id: 'none', label: 'No clock', base: null, inc: 0 },
  { id: '1+0', label: '1 min', base: 60, inc: 0 },
  { id: '3+2', label: '3 + 2', base: 180, inc: 2 },
  { id: '5+0', label: '5 min', base: 300, inc: 0 },
  { id: '10+0', label: '10 min', base: 600, inc: 0 },
  { id: '15+10', label: '15 + 10', base: 900, inc: 10 },
  { id: '30+0', label: '30 min', base: 1800, inc: 0 },
];
