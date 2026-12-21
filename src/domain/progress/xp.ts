import type { CoachGrade } from '../coach/coach';

/**
 * Experience points and levels. XP is only earned from real practice in
 * this app (moves graded by the coach, puzzle attempts, finished games), and
 * nothing is ever taken away: missing a day ends the day streak but keeps
 * your level. Documented in docs/METRICS.md.
 */

export type XpEvent =
  | { kind: 'move'; grade: CoachGrade }
  | { kind: 'puzzle'; success: boolean; hintUsed: boolean; daily: boolean; streak: number }
  | { kind: 'game'; won: boolean; level: number };

export const MOVE_XP: Record<CoachGrade, number> = {
  brilliant: 30,
  great: 20,
  best: 8,
  excellent: 6,
  good: 3,
  book: 1,
  forced: 0,
  inaccuracy: 1,
  mistake: 1,
  blunder: 1,
};

export function xpFor(e: XpEvent): number {
  switch (e.kind) {
    case 'move':
      return MOVE_XP[e.grade];
    case 'puzzle':
      return puzzleXpParts(e).total;
    case 'game':
      return 25 + (e.won ? 5 * e.level : 0);
  }
}

export interface PuzzleXpParts {
  base: number;
  fever: number;
  daily: number;
  milestone: number;
  total: number;
}

/** The pieces of a puzzle's XP, for showing the breakdown after a solve. */
export function puzzleXpParts(e: Extract<XpEvent, { kind: 'puzzle' }>): PuzzleXpParts {
  if (!e.success) return { base: 2, fever: 1, daily: 0, milestone: 0, total: 2 };
  const base = e.hintUsed ? 5 : 12;
  const fever = feverMultiplier(e.streak);
  const daily = e.daily ? 20 : 0;
  const milestone = e.streak > 0 && e.streak % 5 === 0 ? 2 * e.streak : 0;
  return { base, fever, daily, milestone, total: base * fever + daily + milestone };
}

/**
 * Stars for a solved puzzle: 3 without a hint in under 20 seconds, 2 without
 * a hint in under a minute, otherwise 1. (A wrong move already counts as a
 * miss, so a solve never includes one.)
 */
export function puzzleStars(timeMs: number, hintUsed: boolean): 1 | 2 | 3 {
  if (hintUsed) return 1;
  return timeMs < 20_000 ? 3 : timeMs < 60_000 ? 2 : 1;
}

/** Clean solves still needed for the next fever level, or null at the top. */
export function nextFever(run: number): { need: number; multiplier: number } | null {
  if (run < 5) return { need: 5 - run, multiplier: 2 };
  if (run < 10) return { need: 10 - run, multiplier: 3 };
  return null;
}

/**
 * Fever: a run of clean solves multiplies the base puzzle XP.
 * ×2 from the 5th puzzle in a row, ×3 from the 10th.
 */
export function feverMultiplier(streak: number): number {
  return streak >= 10 ? 3 : streak >= 5 ? 2 : 1;
}

/** XP needed to go from level L to L + 1. */
export const levelCost = (level: number) => 100 + 50 * (level - 1);

export interface LevelInfo {
  level: number;
  /** XP earned inside the current level. */
  into: number;
  /** XP the current level needs in total. */
  needed: number;
  title: string;
}

const TITLES: [number, string][] = [
  [30, 'King'],
  [20, 'Queen'],
  [15, 'Rook'],
  [10, 'Bishop'],
  [5, 'Knight'],
  [1, 'Pawn'],
];

export function titleFor(level: number): string {
  return TITLES.find(([min]) => level >= min)![1];
}

export function levelOf(totalXp: number): LevelInfo {
  let level = 1;
  let rest = Math.max(0, Math.floor(totalXp));
  while (rest >= levelCost(level)) {
    rest -= levelCost(level);
    level++;
  }
  return { level, into: rest, needed: levelCost(level), title: titleFor(level) };
}

export interface Progress {
  version: 1;
  xp: number;
  /** Local day (YYYY-MM-DD) → XP earned that day. */
  days: Record<string, number>;
  bestCombo: number;
  bestPuzzleStreak: number;
}

export const EMPTY_PROGRESS: Progress = { version: 1, xp: 0, days: {}, bestCombo: 0, bestPuzzleStreak: 0 };
export const DAILY_GOAL = 100;
const KEEP_DAYS = 400;

export interface Award {
  progress: Progress;
  gained: number;
  levelUp: { from: number; to: number } | null;
}

export function award(p: Progress, e: XpEvent, day: string): Award {
  const gained = xpFor(e);
  const fromLevel = levelOf(p.xp).level;
  const days = { ...p.days, [day]: (p.days[day] ?? 0) + gained };
  const keys = Object.keys(days).sort();
  for (const k of keys.slice(0, Math.max(0, keys.length - KEEP_DAYS))) delete days[k];
  const bestPuzzleStreak = e.kind === 'puzzle' && e.success ? Math.max(p.bestPuzzleStreak, e.streak) : p.bestPuzzleStreak;
  const next: Progress = { ...p, xp: p.xp + gained, days, bestPuzzleStreak };
  const toLevel = levelOf(next.xp).level;
  return { progress: next, gained, levelUp: toLevel > fromLevel ? { from: fromLevel, to: toLevel } : null };
}

export function recordCombo(p: Progress, combo: number): Progress {
  return combo > p.bestCombo ? { ...p, bestCombo: combo } : p;
}

function prevDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const dt = new Date(y, m - 1, d - 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

/**
 * Consecutive days with XP, ending today, or yesterday if nothing has been
 * earned yet today, so the streak doesn't look broken first thing in the morning.
 */
export function dayStreak(p: Progress, today: string): { days: number; activeToday: boolean } {
  const activeToday = (p.days[today] ?? 0) > 0;
  let d = activeToday ? today : prevDay(today);
  let n = 0;
  while ((p.days[d] ?? 0) > 0) {
    n++;
    d = prevDay(d);
  }
  return { days: n, activeToday };
}

export function parseProgress(raw: unknown): Progress {
  if (!raw || typeof raw !== 'object') return EMPTY_PROGRESS;
  const r = raw as Partial<Progress>;
  const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : 0);
  const days: Record<string, number> = {};
  if (r.days && typeof r.days === 'object') for (const [k, v] of Object.entries(r.days)) if (/^\d{4}-\d{2}-\d{2}$/.test(k)) days[k] = num(v);
  return { version: 1, xp: num(r.xp), days, bestCombo: num(r.bestCombo), bestPuzzleStreak: num(r.bestPuzzleStreak) };
}
