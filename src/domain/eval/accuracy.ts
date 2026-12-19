import type { Color } from '../chess/position';
import { type Score, winPercentFor, cappedCp } from './score';

/**
 * ChessLab move classification and accuracy. Documented in docs/METRICS.md.
 *
 * All thresholds use the loss in the mover's expected score (win%), which
 * treats a 200cp drop in a level position as serious and the same drop in a
 * totally won position as almost irrelevant.
 */

export type MoveClass = 'book' | 'forced' | 'best' | 'excellent' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';

export const CLASS_THRESHOLDS = {
  best: 1,
  excellent: 3,
  good: 7,
  inaccuracy: 12,
  mistake: 22,
} as const;

export const CLASS_LABEL: Record<MoveClass, string> = {
  book: 'Book',
  forced: 'Forced',
  best: 'Best',
  excellent: 'Excellent',
  good: 'Good',
  inaccuracy: 'Inaccuracy',
  mistake: 'Mistake',
  blunder: 'Blunder',
};

export const CLASS_SYMBOL: Partial<Record<MoveClass, string>> = { inaccuracy: '?!', mistake: '?', blunder: '??' };

export function winLoss(before: Score, after: Score, mover: Color): number {
  return Math.max(0, winPercentFor(before, mover) - winPercentFor(after, mover));
}

export interface ClassifyInput {
  before: Score;
  after: Score;
  mover: Color;
  playedUci: string;
  bestUci: string | null;
  legalMoveCount: number;
  isBook: boolean;
}

export function classifyMove(i: ClassifyInput): MoveClass {
  if (i.legalMoveCount === 1) return 'forced';
  if (i.isBook) return 'book';
  const loss = winLoss(i.before, i.after, i.mover);
  if (i.bestUci === i.playedUci || loss <= CLASS_THRESHOLDS.best) return 'best';
  if (loss <= CLASS_THRESHOLDS.excellent) return 'excellent';
  if (loss <= CLASS_THRESHOLDS.good) return 'good';
  if (loss <= CLASS_THRESHOLDS.inaccuracy) return 'inaccuracy';
  if (loss <= CLASS_THRESHOLDS.mistake) return 'mistake';
  return 'blunder';
}

/** Per-move accuracy: 100·e^(−loss/18), where loss is the win% the move gave up. */
export const ACCURACY_DECAY = 18;
export function moveAccuracy(loss: number): number {
  return Math.max(0, Math.min(100, 100 * Math.exp(-loss / ACCURACY_DECAY)));
}

/**
 * Game accuracy: the average of the arithmetic and harmonic means of the
 * per-move accuracies. The harmonic mean keeps a single blunder from being
 * diluted by many trivial moves; the arithmetic mean keeps one bad move from
 * dominating completely. Values are floored at 1 for the harmonic mean.
 */
export function gameAccuracy(moveAccuracies: readonly number[]): number | null {
  if (moveAccuracies.length === 0) return null;
  const n = moveAccuracies.length;
  const arith = moveAccuracies.reduce((a, b) => a + b, 0) / n;
  const harm = n / moveAccuracies.reduce((a, b) => a + 1 / Math.max(1, b), 0);
  return (arith + harm) / 2;
}

/** Centipawn loss with mates capped at ±1000 and losses floored at 0. */
export function centipawnLoss(before: Score, after: Score, mover: Color): number {
  return Math.max(0, cappedCp(before, mover) - cappedCp(after, mover));
}
