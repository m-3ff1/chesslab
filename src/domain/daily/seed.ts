import { cyrb53 } from '../hash';

/**
 * Daily challenges are derived from the UTC calendar date so that everybody
 * running the same app version gets the same challenge without a server.
 *   seed = cyrb53("chesslab-daily-v1:" + YYYY-MM-DD)
 *   index = seed mod poolSize
 */
export const DAILY_SEED_VERSION = 'chesslab-daily-v1';

export function utcDateKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function localDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function dailySeed(dateKey: string, salt = ''): number {
  return cyrb53(`${DAILY_SEED_VERSION}:${dateKey}${salt ? `:${salt}` : ''}`);
}

export function dailyIndex(dateKey: string, poolSize: number, salt = ''): number {
  if (poolSize <= 0) return -1;
  return dailySeed(dateKey, salt) % poolSize;
}

/** Deterministic PRNG (mulberry32) for reproducible shuffles. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Consecutive-day streak ending today or yesterday (missing today does not break it yet). */
export function streakFromDays(activeDays: ReadonlySet<string>, today: string): { current: number; best: number } {
  const sorted = [...activeDays].sort();
  let best = 0;
  let run = 0;
  let prev: string | null = null;
  for (const d of sorted) {
    run = prev && dayDiff(prev, d) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  let current = 0;
  let cursor = activeDays.has(today) ? today : shiftDay(today, -1);
  while (activeDays.has(cursor)) {
    current++;
    cursor = shiftDay(cursor, -1);
  }
  return { current, best };
}

export function shiftDay(key: string, delta: number): string {
  const d = new Date(`${key}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

export function dayDiff(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);
}
