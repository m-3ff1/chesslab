/**
 * Spaced repetition: SuperMemo SM-2 (Wozniak, 1990) with two documented
 * changes for chess move recall:
 *   1. A failed card is re-shown after 10 minutes in the same day before its
 *      interval resets to 1 day ("relearning step").
 *   2. Mastery is an explicit estimate: 1 − e^(−interval/30), shown as a
 *      percentage. It is a scheduling heuristic, not a probability.
 */

export type Grade = 'again' | 'hard' | 'good' | 'easy';
export const GRADE_QUALITY: Record<Grade, number> = { again: 1, hard: 3, good: 4, easy: 5 };

export interface SrsState {
  repetitions: number;
  /** Interval in days. 0 for new or relearning cards. */
  interval: number;
  ease: number;
  lapses: number;
  /** Epoch ms when the item is next due. */
  due: number;
  lastReviewed: number | null;
  reviews: number;
  correct: number;
}

export const DAY = 86_400_000;
export const RELEARN_DELAY = 10 * 60_000;

export function newSrsState(now: number): SrsState {
  return { repetitions: 0, interval: 0, ease: 2.5, lapses: 0, due: now, lastReviewed: null, reviews: 0, correct: 0 };
}

export function review(s: SrsState, grade: Grade, now: number): SrsState {
  const q = GRADE_QUALITY[grade];
  const ease = Math.max(1.3, s.ease + 0.1 - (5 - q) * (0.08 + (5 - q) * 0.02));
  const base = { ...s, ease, lastReviewed: now, reviews: s.reviews + 1 };
  if (q < 3) {
    return { ...base, repetitions: 0, interval: 0, lapses: s.lapses + 1, due: now + RELEARN_DELAY };
  }
  const repetitions = s.repetitions + 1;
  let interval: number;
  if (repetitions === 1) interval = 1;
  else if (repetitions === 2) interval = 6;
  else interval = Math.round(Math.max(1, s.interval) * ease);
  if (grade === 'hard') interval = Math.max(1, Math.round(interval * 0.8));
  if (grade === 'easy') interval = Math.round(interval * 1.3);
  return { ...base, repetitions, interval, due: now + interval * DAY, correct: s.correct + 1 };
}

export function mastery(s: SrsState): number {
  return 1 - Math.exp(-s.interval / 30);
}

export function isDue(s: SrsState, now: number): boolean {
  return s.due <= now;
}

/** Plain-language reason a card is in today's queue. */
export function scheduleReason(s: SrsState, now: number): string {
  if (s.reviews === 0) return 'New position you have not practised yet.';
  if (s.interval === 0) return `You missed this ${s.lapses === 1 ? 'once' : `${s.lapses} times`}; it comes back shortly after a miss.`;
  const days = Math.max(0, Math.round((now - (s.lastReviewed ?? now)) / DAY));
  const overdue = Math.round((now - s.due) / DAY);
  return `Last reviewed ${days === 0 ? 'today' : `${days} day${days === 1 ? '' : 's'} ago`} with a ${s.interval}-day interval${overdue > 0 ? `, ${overdue} day${overdue === 1 ? '' : 's'} overdue` : ''}.`;
}

/** Grade a move-recall attempt from correctness and time taken. */
export function gradeAttempt(correct: boolean, ms: number, hinted: boolean): Grade {
  if (!correct) return 'again';
  if (hinted) return 'hard';
  if (ms < 4000) return 'easy';
  if (ms < 15000) return 'good';
  return 'hard';
}
