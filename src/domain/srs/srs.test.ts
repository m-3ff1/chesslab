import { describe, expect, it } from 'vitest';
import { newSrsState, review, DAY, RELEARN_DELAY, mastery, gradeAttempt } from './sm2';
import { updateGlicko, DEFAULT_GLICKO } from '../rating/glicko2';
import { moveAccuracy, gameAccuracy, classifyMove } from '../eval/accuracy';
import { dailyIndex, streakFromDays } from '../daily/seed';

describe('SM-2 scheduling', () => {
  it('follows the 1, 6, ×ease interval sequence', () => {
    const t0 = 0;
    let s = review(newSrsState(t0), 'good', t0);
    expect(s.interval).toBe(1);
    s = review(s, 'good', s.due);
    expect(s.interval).toBe(6);
    s = review(s, 'good', s.due);
    expect(s.interval).toBe(Math.round(6 * s.ease));
    expect(s.due).toBe(s.lastReviewed! + s.interval * DAY);
  });
  it('relearns after a lapse', () => {
    let s = review(newSrsState(0), 'good', 0);
    s = review(s, 'again', 10);
    expect(s).toMatchObject({ interval: 0, repetitions: 0, lapses: 1, due: 10 + RELEARN_DELAY });
    expect(s.ease).toBeLessThan(2.5);
    expect(mastery(s)).toBe(0);
  });
  it('grades attempts', () => {
    expect(gradeAttempt(false, 1000, false)).toBe('again');
    expect(gradeAttempt(true, 2000, false)).toBe('easy');
    expect(gradeAttempt(true, 2000, true)).toBe('hard');
  });
});

describe('Glicko-2', () => {
  it('matches the worked example in Glickman (2012) for the first game direction', () => {
    const p = { rating: 1500, rd: 200, vol: 0.06 };
    const win = updateGlicko(p, { rating: 1400, rd: 30 }, 1);
    const loss = updateGlicko(p, { rating: 1550, rd: 100 }, 0);
    expect(win.rating).toBeGreaterThan(1500);
    expect(loss.rating).toBeLessThan(1500);
    expect(win.rd).toBeLessThan(200);
  });
  it('moves a new player quickly', () => {
    const r = updateGlicko(DEFAULT_GLICKO, { rating: 1800, rd: 80 }, 1);
    expect(r.rating).toBeGreaterThan(1650);
  });
});

describe('accuracy', () => {
  it('is 100 for no loss and decays', () => {
    expect(moveAccuracy(0)).toBe(100);
    expect(moveAccuracy(18)).toBeCloseTo(36.79, 1);
    expect(gameAccuracy([])).toBeNull();
    expect(gameAccuracy([100, 100, 10])!).toBeLessThan((100 + 100 + 10) / 3);
  });
  it('classifies by expected-score loss', () => {
    const base = { mover: 'w' as const, playedUci: 'e2e4', bestUci: 'd2d4', legalMoveCount: 20, isBook: false };
    expect(classifyMove({ ...base, before: { kind: 'cp', cp: 0 }, after: { kind: 'cp', cp: -10 } })).toBe('best');
    expect(classifyMove({ ...base, before: { kind: 'cp', cp: 0 }, after: { kind: 'cp', cp: -300 } })).toBe('blunder');
    expect(classifyMove({ ...base, before: { kind: 'mate', moves: 2, winner: 'w' }, after: { kind: 'cp', cp: 900 } })).toBe('good'); // 100% -> 96.5% expected score: a 3.5% loss
    expect(classifyMove({ ...base, legalMoveCount: 1, before: { kind: 'cp', cp: 0 }, after: { kind: 'cp', cp: -900 } })).toBe('forced');
  });
});

describe('daily seed', () => {
  it('is deterministic and in range', () => {
    expect(dailyIndex('2026-12-19', 300)).toBe(dailyIndex('2026-12-19', 300));
    expect(dailyIndex('2026-12-19', 300)).not.toBe(dailyIndex('2026-12-20', 300));
    expect(dailyIndex('2026-12-19', 0)).toBe(-1);
  });
  it('computes streaks without punishing an unfinished today', () => {
    expect(streakFromDays(new Set(['2026-12-17', '2026-12-18']), '2026-12-19')).toEqual({ current: 2, best: 2 });
    expect(streakFromDays(new Set(['2026-12-15', '2026-12-18', '2026-12-19']), '2026-12-19')).toEqual({ current: 2, best: 2 });
  });
});
