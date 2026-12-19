import type { Color } from '../chess/position';

/**
 * Engine evaluation, always stored from White's point of view.
 * Centipawn and mate scores are kept distinct; a mate is never turned into a
 * large centipawn number except where a metric explicitly documents a cap.
 */
export type Score = { kind: 'cp'; cp: number } | { kind: 'mate'; moves: number; winner: Color };

/**
 * Converts a UCI score (side-to-move perspective) to White's perspective.
 * "mate 0" means the side to move is checkmated.
 */
export function scoreFromUci(kind: 'cp' | 'mate', value: number, sideToMove: Color): Score {
  if (kind === 'cp') return { kind: 'cp', cp: sideToMove === 'w' ? value : -value };
  if (value === 0) return { kind: 'mate', moves: 0, winner: sideToMove === 'w' ? 'b' : 'w' };
  const stmWins = value > 0;
  const winner: Color = stmWins ? sideToMove : sideToMove === 'w' ? 'b' : 'w';
  return { kind: 'mate', moves: Math.abs(value), winner };
}

/** Logistic coefficient mapping centipawns to expected score (see docs/METRICS.md). */
export const WIN_K = 0.00368208;

/** Expected score for White in percent (0–100). */
export function whiteWinPercent(s: Score): number {
  if (s.kind === 'mate') return s.winner === 'w' ? 100 : 0;
  return 50 + 50 * (2 / (1 + Math.exp(-WIN_K * s.cp)) - 1);
}

export function winPercentFor(s: Score, color: Color): number {
  const w = whiteWinPercent(s);
  return color === 'w' ? w : 100 - w;
}

/** Centipawns from `color`'s perspective with mates capped at ±1000 (used only for ACPL). */
export function cappedCp(s: Score, color: Color, cap = 1000): number {
  const white = s.kind === 'cp' ? Math.max(-cap, Math.min(cap, s.cp)) : s.winner === 'w' ? cap : -cap;
  return color === 'w' ? white : -white;
}

export function formatScore(s: Score | null | undefined): string {
  if (!s) return '—';
  if (s.kind === 'mate') return s.moves === 0 ? (s.winner === 'w' ? '1-0' : '0-1') : `${s.winner === 'w' ? '' : '−'}M${s.moves}`;
  const v = s.cp / 100;
  const txt = Math.abs(v).toFixed(Math.abs(v) >= 10 ? 0 : 1);
  return v > 0.05 ? `+${txt}` : v < -0.05 ? `−${txt}` : '0.0';
}

/** Bar fill for White, 0–100, using the same expected-score curve. */
export function evalBarPercent(s: Score | null | undefined): number {
  return s ? whiteWinPercent(s) : 50;
}

export function scoresEqual(a: Score, b: Score): boolean {
  return a.kind === b.kind && (a.kind === 'cp' ? a.cp === (b as typeof a).cp : a.moves === (b as typeof a).moves && a.winner === (b as typeof a).winner);
}
