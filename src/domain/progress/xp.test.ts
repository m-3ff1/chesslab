import { describe, expect, it } from 'vitest';
import { award, dayStreak, feverMultiplier, nextFever, puzzleStars, puzzleXpParts, EMPTY_PROGRESS, levelCost, levelOf, parseProgress, xpFor } from './xp';

describe('levels', () => {
  it('starts at level 1 and rises with growing costs', () => {
    expect(levelOf(0)).toMatchObject({ level: 1, into: 0, needed: 100, title: 'Pawn' });
    expect(levelOf(99).level).toBe(1);
    expect(levelOf(100)).toMatchObject({ level: 2, into: 0, needed: levelCost(2) });
    const toFive = [1, 2, 3, 4].reduce((a, l) => a + levelCost(l), 0);
    expect(levelOf(toFive)).toMatchObject({ level: 5, title: 'Knight' });
  });
});

describe('xp', () => {
  it('rewards quality, hints less, and streak milestones', () => {
    expect(xpFor({ kind: 'move', grade: 'great' })).toBeGreaterThan(xpFor({ kind: 'move', grade: 'best' }));
    expect(xpFor({ kind: 'puzzle', success: true, hintUsed: false, daily: false, streak: 1 })).toBe(12);
    expect(xpFor({ kind: 'puzzle', success: true, hintUsed: true, daily: false, streak: 0 })).toBe(5);
    expect(xpFor({ kind: 'puzzle', success: true, hintUsed: false, daily: true, streak: 0 })).toBe(32);
    // 10 in a row: ×3 fever on the base, plus the milestone bonus.
    expect(xpFor({ kind: 'puzzle', success: true, hintUsed: false, daily: false, streak: 10 })).toBe(36 + 20);
    expect(xpFor({ kind: 'puzzle', success: true, hintUsed: false, daily: false, streak: 6 })).toBe(24);
    expect(feverMultiplier(4)).toBe(1);
    expect(feverMultiplier(5)).toBe(2);
    expect(xpFor({ kind: 'puzzle', success: false, hintUsed: false, daily: false, streak: 0 })).toBe(2);
  });

  it('reports a level up and records the day', () => {
    const p = { ...EMPTY_PROGRESS, xp: 95 };
    const r = award(p, { kind: 'puzzle', success: true, hintUsed: false, daily: false, streak: 1 }, '2026-12-21');
    expect(r.gained).toBe(12);
    expect(r.levelUp).toEqual({ from: 1, to: 2 });
    expect(r.progress.days['2026-12-21']).toBe(12);
    expect(award(r.progress, { kind: 'move', grade: 'good' }, '2026-12-21').levelUp).toBeNull();
  });
});

describe('day streak', () => {
  const p = { ...EMPTY_PROGRESS, days: { '2026-12-18': 5, '2026-12-19': 10, '2026-12-20': 3 } };
  it('counts up to yesterday when nothing is earned yet today', () => {
    expect(dayStreak(p, '2026-12-21')).toEqual({ days: 3, activeToday: false });
  });
  it('includes today once XP is earned', () => {
    expect(dayStreak({ ...p, days: { ...p.days, '2026-12-21': 1 } }, '2026-12-21')).toEqual({ days: 4, activeToday: true });
  });
  it('crosses month boundaries', () => {
    expect(dayStreak({ ...EMPTY_PROGRESS, days: { '2026-11-30': 1, '2026-12-01': 1 } }, '2026-12-01').days).toBe(2);
  });
  it('is zero after a missed day', () => {
    expect(dayStreak(p, '2026-12-23').days).toBe(0);
  });
});

describe('parseProgress', () => {
  it('drops invalid values', () => {
    expect(parseProgress({ xp: -5, days: { bad: 3, '2026-01-01': 'x', '2026-01-02': 4 } })).toEqual({ ...EMPTY_PROGRESS, days: { '2026-01-01': 0, '2026-01-02': 4 } });
    expect(parseProgress(null)).toEqual(EMPTY_PROGRESS);
  });
});

describe('solve rewards', () => {
  it('breaks puzzle XP into parts that add up', () => {
    const p = puzzleXpParts({ kind: 'puzzle', success: true, hintUsed: false, daily: true, streak: 5 });
    expect(p).toEqual({ base: 12, fever: 2, daily: 20, milestone: 10, total: 54 });
    expect(p.total).toBe(xpFor({ kind: 'puzzle', success: true, hintUsed: false, daily: true, streak: 5 }));
  });
  it('gives stars for speed without hints', () => {
    expect(puzzleStars(8_000, false)).toBe(3);
    expect(puzzleStars(30_000, false)).toBe(2);
    expect(puzzleStars(90_000, false)).toBe(1);
    expect(puzzleStars(5_000, true)).toBe(1);
  });
  it('counts down to the next fever level', () => {
    expect(nextFever(0)).toEqual({ need: 5, multiplier: 2 });
    expect(nextFever(7)).toEqual({ need: 3, multiplier: 3 });
    expect(nextFever(10)).toBeNull();
  });
});
