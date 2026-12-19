import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { gameStatus, positionKey, validateFen, applyUci, materialBalance, capturedPieces, gamePhase, START_FEN, pvToSan } from './position';
import { characteristics } from './characteristics';

const keysAlong = (fen: string, moves: string[]) => {
  const c = new Chess(fen);
  const keys = [positionKey(c.fen())];
  for (const m of moves) {
    c.move(m);
    keys.push(positionKey(c.fen()));
  }
  return { fen: c.fen(), keys };
};

describe('rules and game status', () => {
  it('detects checkmate (fool’s mate)', () => {
    const { fen, keys } = keysAlong(START_FEN, ['f3', 'e5', 'g4', 'Qh4#']);
    expect(gameStatus(fen, keys)).toEqual({ kind: 'checkmate', winner: 'b' });
  });
  it('detects stalemate and insufficient material', () => {
    expect(gameStatus('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', [])).toEqual({ kind: 'draw', reason: 'stalemate' });
    expect(gameStatus('8/8/8/4k3/8/8/2B5/4K3 w - - 0 1', [])).toEqual({ kind: 'draw', reason: 'insufficient-material' });
  });
  it('makes threefold claimable and fivefold automatic', () => {
    const shuffle = ['Nf3', 'Nf6', 'Ng1', 'Ng8'];
    const three = keysAlong(START_FEN, [...shuffle, ...shuffle]);
    const s3 = gameStatus(three.fen, three.keys);
    expect(s3.kind === 'ongoing' && s3.claimable).toEqual(['threefold-repetition']);
    const five = keysAlong(START_FEN, [...shuffle, ...shuffle, ...shuffle, ...shuffle]);
    expect(gameStatus(five.fen, five.keys)).toEqual({ kind: 'draw', reason: 'fivefold-repetition' });
  });
  it('distinguishes the 50-move claim from the automatic 75-move draw', () => {
    const s50 = gameStatus('4k3/8/8/8/8/8/8/R3K3 w - - 100 80', []);
    expect(s50.kind === 'ongoing' && s50.claimable).toEqual(['fifty-move-rule']);
    expect(gameStatus('4k3/8/8/8/8/8/8/R3K3 w - - 150 100', [])).toEqual({ kind: 'draw', reason: 'seventy-five-move-rule' });
  });
  it('handles castling, en passant and promotion', () => {
    expect(applyUci('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 'e1g1')?.move.san).toBe('O-O');
    expect(applyUci('r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1', 'e8c8')?.move.san).toBe('O-O-O');
    expect(applyUci('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', 'e5d6')?.move.flags).toContain('e');
    expect(applyUci('4k3/1P6/8/8/8/8/8/4K3 w - - 0 1', 'b7b8n')?.move.san).toBe('b8=N');
    expect(applyUci('4k3/8/8/8/8/8/8/4K3 w - - 0 1', 'e1e3')).toBeNull();
    // Castling through check is illegal.
    expect(applyUci('4kr2/8/8/8/8/8/8/4K2R w K - 0 1', 'e1g1')).toBeNull();
  });
  it('validates FEN input', () => {
    expect(validateFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -').valid).toBe(true);
    expect(validateFen('8/8/8/8/8/8/8/8 w - - 0 1').valid).toBe(false);
    expect(validateFen('garbage').valid).toBe(false);
  });
  it('position identity ignores clocks and unusable en passant squares', () => {
    expect(positionKey('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1')).toBe(positionKey('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 5 9'));
    const viaE4 = keysAlong(START_FEN, ['e4']).fen;
    expect(viaE4.split(' ')[3]).toBe('-');
  });
  it('computes material, phases and characteristics', () => {
    expect(materialBalance('4k3/8/8/8/8/8/8/3QK3 w - - 0 1')).toBe(9);
    expect(capturedPieces('4k3/8/8/8/8/8/8/3QK3 w - - 0 1').w).toEqual(['r', 'r', 'b', 'b', 'n', 'n', 'p', 'p', 'p', 'p', 'p', 'p', 'p', 'p']);
    expect(gamePhase(START_FEN, 1)).toBe('opening');
    expect(gamePhase('4k3/8/8/8/8/8/8/R3K3 w - - 0 1', 60)).toBe('endgame');
    const ch = characteristics('4k3/8/8/3p4/8/2P5/8/4K3 w - - 0 1');
    expect(ch.pawns.b.isolated).toEqual(['d']);
    expect(ch.pawns.b.passed).toEqual([]);
    expect(pvToSan(START_FEN, ['e2e4', 'e7e5', 'zzzz', 'g1f3'])).toEqual(['e4', 'e5']);
  });
});
