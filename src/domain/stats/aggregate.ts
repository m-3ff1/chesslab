import type { Color } from '../chess/position';

/** Analytics helpers. Every aggregate carries its sample size. */

export interface Wdl {
  wins: number;
  draws: number;
  losses: number;
  n: number;
}

export const emptyWdl = (): Wdl => ({ wins: 0, draws: 0, losses: 0, n: 0 });

export function addResult(w: Wdl, result: string, color: Color): Wdl {
  if (result === '*') return w;
  const win = (result === '1-0' && color === 'w') || (result === '0-1' && color === 'b');
  const draw = result === '1/2-1/2';
  return { wins: w.wins + (win ? 1 : 0), draws: w.draws + (draw ? 1 : 0), losses: w.losses + (!win && !draw ? 1 : 0), n: w.n + 1 };
}

export function score(w: Wdl): number | null {
  return w.n ? (w.wins + w.draws / 2) / w.n : null;
}

/** Wilson 95% interval for a proportion; draws count half. */
export function wilson(p: number, n: number, z = 1.96): [number, number] {
  if (n === 0) return [0, 1];
  const d = 1 + (z * z) / n;
  const c = p + (z * z) / (2 * n);
  const m = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return [Math.max(0, (c - m) / d), Math.min(1, (c + m) / d)];
}

export const SMALL_SAMPLE = 10;

export function monthKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function dateNumToMonth(n: number): string | null {
  if (!n) return null;
  const s = String(n);
  const m = s.slice(4, 6);
  return m === '00' ? null : `${s.slice(0, 4)}-${m}`;
}

export function mean(xs: readonly number[]): number | null {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
}

export function median(xs: readonly number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

export function sd(xs: readonly number[]): number | null {
  const m = mean(xs);
  if (m === null || xs.length < 2) return null;
  return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1));
}

export type Trend =
  | { status: 'insufficient'; n: number; required: number }
  | { status: 'unclear'; early: number; late: number; difference: number; margin: number; n: number }
  | { status: 'improving' | 'declining'; early: number; late: number; difference: number; margin: number; n: number };

/**
 * Compares the earlier and later halves of a chronological series with a
 * Welch-style 95% margin. A change smaller than the margin is reported as
 * "unclear" rather than as improvement.
 */
export function halfTrend(chronological: readonly number[], required = 20): Trend {
  const n = chronological.length;
  if (n < required) return { status: 'insufficient', n, required };
  const a = chronological.slice(0, Math.floor(n / 2));
  const b = chronological.slice(Math.floor(n / 2));
  const ma = mean(a)!;
  const mb = mean(b)!;
  const se = Math.sqrt((sd(a)! ** 2) / a.length + (sd(b)! ** 2) / b.length);
  const margin = 1.96 * se;
  const diff = mb - ma;
  if (Math.abs(diff) <= margin) return { status: 'unclear', early: ma, late: mb, difference: diff, margin, n };
  return { status: diff > 0 ? 'improving' : 'declining', early: ma, late: mb, difference: diff, margin, n };
}

export function weeklyActivity(days: ReadonlySet<string>, today: string, weeks: number): { week: string; activeDays: number }[] {
  const out: { week: string; activeDays: number }[] = [];
  const t = new Date(`${today}T12:00:00`);
  const dow = (t.getDay() + 6) % 7;
  const monday = new Date(t);
  monday.setDate(t.getDate() - dow);
  for (let w = weeks - 1; w >= 0; w--) {
    const start = new Date(monday);
    start.setDate(monday.getDate() - w * 7);
    let active = 0;
    for (let d = 0; d < 7; d++) {
      const x = new Date(start);
      x.setDate(start.getDate() + d);
      const k = `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
      if (days.has(k)) active++;
    }
    out.push({ week: `${start.getMonth() + 1}/${start.getDate()}`, activeDays: active });
  }
  return out;
}
