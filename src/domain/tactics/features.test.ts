import { describe, expect, it } from 'vitest';
import { forkAfterMove, pinsAgainst, loosePieces, isBackRankMate, isSmotheredMate, detectThemes, skewerAfterMove } from './features';

describe('tactical features', () => {
  it('detects a knight fork of king and rook', () => {
    // White knight on e7 checks g8 king? Use classic Nc7+ forking king e8 and rook a8.
    const fen = 'r3k3/2N5/8/8/8/8/8/4K3 b - - 0 1';
    const f = forkAfterMove(fen, 'c7');
    expect(f?.targets.map((t) => t.type).sort()).toEqual(['k', 'r']);
  });

  it('detects an absolute pin', () => {
    const fen = '4k3/4n3/8/8/8/8/8/4R1K1 b - - 0 1';
    const pins = pinsAgainst(fen, 'b');
    expect(pins[0]?.pinned.square).toBe('e7');
    expect(pins[0]?.absolute).toBe(true);
  });

  it('detects a skewer', () => {
    const fen = '8/8/8/2q5/8/4k3/8/K5B1 b - - 0 1';
    // Bishop g1... craft: bishop on a7? Simpler: rook skewers king then queen.
    const fen2 = '4q3/8/8/8/4k3/8/8/K3R3 b - - 0 1';
    expect(skewerAfterMove(fen2, 'e1')?.back.type).toBe('q');
    void fen;
  });

  it('finds loose pieces', () => {
    const fen = '4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1';
    expect(loosePieces(fen, 'b').map((p) => p.square)).toEqual(['d5']);
  });

  it('recognises back-rank and smothered mates', () => {
    expect(isBackRankMate('3R2k1/5ppp/8/8/8/8/8/6K1 b - - 0 1')).toBe(true);
    expect(isSmotheredMate('6rk/5Npp/8/8/8/8/8/6K1 b - - 0 1')).toBe(true);
  });

  it('tags a mate in one line', () => {
    expect(detectThemes('6k1/5ppp/8/8/8/8/8/3R2K1 w - - 0 1', ['d1d8'])).toEqual(expect.arrayContaining(['mateIn1', 'backRankMate']));
  });
});
