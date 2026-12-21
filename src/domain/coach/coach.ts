import { Chess } from 'chess.js';
import type { Color } from '../chess/position';
import { parseUci } from '../chess/position';
import { type Score, winPercentFor } from '../eval/score';
import { classifyMove, moveAccuracy, winLoss, type MoveClass } from '../eval/accuracy';
import { materialSwing } from '../review/review';

/**
 * Live move grading for the coach. Builds on the review classification
 * (docs/METRICS.md) and adds two grades that need the engine's second line:
 *
 *  - great: the played move is the engine's best, and the second-best move
 *    is at least GREAT_GAP points of expected score worse, so this was the
 *    only move that kept the position. Not awarded when the second-best move
 *    still wins comfortably (≥ 90%) — then there was no real choice to find.
 *  - brilliant: a best or near-best move (loss ≤ 2) that gives up at least two
 *    pawns of material along the engine's main line four plies deep, while
 *    the mover still scores ≥ 50% afterwards. In other words, a sound sacrifice.
 *
 * Pure: the caller supplies engine results and receives a verdict.
 */

export type CoachGrade = 'brilliant' | 'great' | MoveClass;

export const GREAT_GAP = 10;
export const SACRIFICE_PAWNS = 2;

export interface EngineLine {
  score: Score;
  pv: readonly string[];
}

export interface CoachInput {
  fenBefore: string;
  playedUci: string;
  /** Engine lines for the position before the move, best first (multipv ≥ 2 enables "great"). */
  before: readonly EngineLine[];
  /** Best engine line for the position after the move. */
  after: EngineLine;
  isBook: boolean;
}

export interface CoachVerdict {
  grade: CoachGrade;
  /** Loss of expected score, in percentage points. */
  loss: number;
  accuracy: number;
  winBefore: number;
  winAfter: number;
  bestUci: string | null;
  bestSan: string | null;
  playedSan: string;
  text: string;
}

export const GRADE_LABEL: Record<CoachGrade, string> = {
  brilliant: 'Brilliant',
  great: 'Great move',
  best: 'Best move',
  excellent: 'Excellent',
  good: 'Good',
  book: 'Book move',
  forced: 'Forced',
  inaccuracy: 'Inaccuracy',
  mistake: 'Mistake',
  blunder: 'Blunder',
};

export const GRADE_SYMBOL: Record<CoachGrade, string> = {
  brilliant: '!!',
  great: '!',
  best: '★',
  excellent: '✓',
  good: '✓',
  book: '',
  forced: '',
  inaccuracy: '?!',
  mistake: '?',
  blunder: '??',
};

/** Higher is better; used for effect intensity and sorting. */
export const GRADE_RANK: Record<CoachGrade, number> = {
  brilliant: 9,
  great: 8,
  best: 7,
  excellent: 6,
  good: 5,
  book: 4,
  forced: 4,
  inaccuracy: 3,
  mistake: 2,
  blunder: 1,
};

function san(fen: string, uci: string | null): string | null {
  if (!uci) return null;
  const m = parseUci(uci);
  if (!m) return null;
  try {
    return new Chess(fen).move(m).san;
  } catch {
    return null;
  }
}

const pct = (x: number) => `${Math.round(x)}%`;

export function gradeMove(i: CoachInput): CoachVerdict | null {
  const best = i.before[0];
  if (!best) return null;
  let chess: Chess;
  try {
    chess = new Chess(i.fenBefore);
  } catch {
    return null;
  }
  const mover = chess.turn() as Color;
  const legal = chess.moves().length;
  const playedSan = san(i.fenBefore, i.playedUci) ?? i.playedUci;
  const bestUci = best.pv[0] ?? null;
  const bestSan = san(i.fenBefore, bestUci);

  const base = classifyMove({ before: best.score, after: i.after.score, mover, playedUci: i.playedUci, bestUci, legalMoveCount: legal, isBook: i.isBook });
  const loss = base === 'forced' || base === 'book' ? 0 : winLoss(best.score, i.after.score, mover);
  const winBefore = winPercentFor(best.score, mover);
  const winAfter = winPercentFor(i.after.score, mover);
  let grade: CoachGrade = base;
  let text: string;

  const second = i.before[1];
  const playedIsBest = bestUci === i.playedUci || loss <= 1;
  const swing = materialSwing(i.fenBefore, [i.playedUci, ...i.after.pv], mover, 4);

  if (base !== 'forced' && base !== 'book' && loss <= 2 && swing <= -SACRIFICE_PAWNS && winAfter >= 50) {
    grade = 'brilliant';
    text = `${playedSan} gives up ${Math.round(-swing)} pawns' worth of material, and the engine still rates it as ${loss <= 1 ? 'the best move' : 'nearly best'} (${pct(winAfter)} for you).`;
  } else if (base === 'best' && playedIsBest && second) {
    const gap = winPercentFor(best.score, mover) - winPercentFor(second.score, mover);
    if (gap >= GREAT_GAP && winPercentFor(second.score, mover) < 90) {
      grade = 'great';
      const altSan = san(i.fenBefore, second.pv[0] ?? null);
      text = `The only good move. The next best${altSan ? `, ${altSan},` : ''} would have dropped your expected score by ${Math.round(gap)} points.`;
    } else text = `${playedSan} is the engine's choice.`;
  } else if (base === 'best') text = `${playedSan} is as good as the engine's choice.`;
  else if (base === 'forced') text = 'The only legal move.';
  else if (base === 'book') text = `${playedSan} is a known opening move.`;
  else if (base === 'excellent' || base === 'good') text = `${playedSan} is a solid move${bestSan ? `; ${bestSan} was slightly stronger` : ''}.`;
  else text = `${bestSan ? `${bestSan} was best. ` : ''}Your expected score went from ${pct(winBefore)} to ${pct(winAfter)}.`;

  return { grade, loss, accuracy: moveAccuracy(loss), winBefore, winAfter, bestUci, bestSan, playedSan, text };
}

/** Consecutive strong moves. Good and neutral moves hold the combo; errors reset it. */
export function nextCombo(prev: number, grade: CoachGrade): number {
  if (GRADE_RANK[grade] >= GRADE_RANK.excellent) return prev + 1;
  if (grade === 'inaccuracy' || grade === 'mistake' || grade === 'blunder') return 0;
  return prev;
}

export interface CoachSession {
  moves: number;
  accuracySum: number;
  counts: Partial<Record<CoachGrade, number>>;
  combo: number;
  bestCombo: number;
}

export const EMPTY_SESSION: CoachSession = { moves: 0, accuracySum: 0, counts: {}, combo: 0, bestCombo: 0 };

export function addToSession(s: CoachSession, v: CoachVerdict): CoachSession {
  const counted = v.grade !== 'book' && v.grade !== 'forced';
  const combo = nextCombo(s.combo, v.grade);
  return {
    moves: s.moves + (counted ? 1 : 0),
    accuracySum: s.accuracySum + (counted ? v.accuracy : 0),
    counts: { ...s.counts, [v.grade]: (s.counts[v.grade] ?? 0) + 1 },
    combo,
    bestCombo: Math.max(s.bestCombo, combo),
  };
}

export function sessionAccuracy(s: CoachSession): number | null {
  return s.moves ? s.accuracySum / s.moves : null;
}
