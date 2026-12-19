import { describe, expect, it } from 'vitest';
import { addResult, emptyWdl, score, wilson, halfTrend, weeklyActivity } from './aggregate';

describe('analytics aggregation', () => {
  it('counts results from the player’s side', () => {
    let w = emptyWdl();
    w = addResult(w, '1-0', 'w');
    w = addResult(w, '1-0', 'b');
    w = addResult(w, '1/2-1/2', 'b');
    w = addResult(w, '*', 'b');
    expect(w).toEqual({ wins: 1, draws: 1, losses: 1, n: 3 });
    expect(score(w)).toBe(0.5);
  });
  it('gives wide intervals for small samples', () => {
    const [lo, hi] = wilson(0.6, 5);
    expect(hi - lo).toBeGreaterThan(0.6);
    const [lo2, hi2] = wilson(0.6, 1000);
    expect(hi2 - lo2).toBeLessThan(0.07);
  });
  it('does not call noise an improvement', () => {
    expect(halfTrend([1, 2, 3])).toMatchObject({ status: 'insufficient' });
    const noisy = Array.from({ length: 40 }, (_, i) => 70 + ((i * 37) % 11) - 5);
    expect(halfTrend(noisy).status).toBe('unclear');
    const rising = Array.from({ length: 40 }, (_, i) => 60 + i + ((i * 37) % 5));
    expect(halfTrend(rising).status).toBe('improving');
  });
  it('counts active days per week', () => {
    const w = weeklyActivity(new Set(['2026-12-14', '2026-12-15', '2026-12-08']), '2026-12-19', 2);
    expect(w.map((x) => x.activeDays)).toEqual([1, 2]);
  });
});
