import { describe, expect, it } from 'vitest';
import { START_FEN } from '../chess/position';
import { addToSession, EMPTY_SESSION, gradeMove, nextCombo, sessionAccuracy } from './coach';

const cp = (n: number) => ({ kind: 'cp' as const, cp: n });

describe('gradeMove', () => {
  it('calls the only good move "great"', () => {
    const v = gradeMove({ fenBefore: START_FEN, playedUci: 'e2e4', before: [{ score: cp(50), pv: ['e2e4'] }, { score: cp(-200), pv: ['d2d4'] }], after: { score: cp(50), pv: ['e7e5'] }, isBook: false })!;
    expect(v.grade).toBe('great');
    expect(v.text).toContain('d4');
  });

  it('does not call it great when the alternative also wins easily', () => {
    const v = gradeMove({ fenBefore: START_FEN, playedUci: 'e2e4', before: [{ score: cp(900), pv: ['e2e4'] }, { score: cp(600), pv: ['d2d4'] }], after: { score: cp(900), pv: [] }, isBook: false })!;
    expect(v.grade).toBe('best');
  });

  it('calls a sound sacrifice "brilliant"', () => {
    // The queen goes to g4 where the f5 pawn takes it, yet the (supplied) evaluation stays winning.
    const fen = '4k3/8/8/5p2/8/8/8/3QK3 w - - 0 1';
    const v = gradeMove({ fenBefore: fen, playedUci: 'd1g4', before: [{ score: cp(300), pv: ['d1g4'] }], after: { score: cp(300), pv: ['f5g4', 'e1f2', 'e8d7'] }, isBook: false })!;
    expect(v.grade).toBe('brilliant');
    expect(v.text).toMatch(/gives up 9 pawns/);
  });

  it('does not call a losing sacrifice brilliant', () => {
    const fen = '4k3/8/8/5p2/8/8/8/3QK3 w - - 0 1';
    const v = gradeMove({ fenBefore: fen, playedUci: 'd1g4', before: [{ score: cp(300), pv: ['d1d5'] }], after: { score: cp(-600), pv: ['f5g4', 'e1f2', 'e8d7'] }, isBook: false })!;
    expect(v.grade).toBe('blunder');
    expect(v.text).toMatch(/expected score went from/);
  });

  it('keeps book and forced moves out of accuracy', () => {
    const book = gradeMove({ fenBefore: START_FEN, playedUci: 'e2e4', before: [{ score: cp(30), pv: ['d2d4'] }], after: { score: cp(25), pv: [] }, isBook: true })!;
    expect(book.grade).toBe('book');
    const s = addToSession(EMPTY_SESSION, book);
    expect(s.moves).toBe(0);
    expect(sessionAccuracy(s)).toBeNull();
  });

  it('returns null without engine lines', () => {
    expect(gradeMove({ fenBefore: START_FEN, playedUci: 'e2e4', before: [], after: { score: cp(0), pv: [] }, isBook: false })).toBeNull();
  });
});

describe('combo', () => {
  it('grows on strong moves, holds on good ones and resets on errors', () => {
    let c = 0;
    for (const g of ['best', 'great', 'excellent'] as const) c = nextCombo(c, g);
    expect(c).toBe(3);
    expect(nextCombo(c, 'good')).toBe(3);
    expect(nextCombo(c, 'book')).toBe(3);
    expect(nextCombo(c, 'inaccuracy')).toBe(0);
  });
});
