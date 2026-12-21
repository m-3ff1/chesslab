import { GRADE_LABEL, GRADE_RANK, type CoachGrade } from '@/domain/coach/coach';
import { emitFx } from './bus';
import type { FxPreset } from './presets';
import type { SoundName } from './sound';

/** Visual tone of each grade; also used by badges and the coach panel. */
export const GRADE_TONE: Record<CoachGrade, 'gold' | 'good' | 'accent' | 'warn' | 'bad'> = {
  brilliant: 'gold',
  great: 'gold',
  best: 'good',
  excellent: 'good',
  good: 'good',
  book: 'accent',
  forced: 'accent',
  inaccuracy: 'warn',
  mistake: 'warn',
  blunder: 'bad',
};

const PRESET: Record<CoachGrade, FxPreset> = {
  brilliant: 'great',
  great: 'great',
  best: 'best',
  excellent: 'excellent',
  good: 'good',
  book: 'book',
  forced: 'tick',
  inaccuracy: 'inaccuracy',
  mistake: 'mistake',
  blunder: 'blunder',
};

const SOUND: Partial<Record<CoachGrade, SoundName>> = {
  brilliant: 'great',
  great: 'great',
  best: 'best',
  excellent: 'excellent',
  good: 'good',
  inaccuracy: 'inaccuracy',
  mistake: 'mistake',
  blunder: 'blunder',
};

/**
 * The celebration for a graded move. Size follows quality and grows with
 * the combo, so a run of strong moves keeps getting louder.
 */
export function celebrateGrade(at: { x: number; y: number }, grade: CoachGrade, combo: number, xp: number) {
  const comboBoost = GRADE_RANK[grade] >= GRADE_RANK.excellent ? Math.min(0.7, Math.max(0, combo - 1) * 0.08) : 0;
  const scale = 1 + comboBoost + (grade === 'brilliant' ? 0.35 : 0);
  emitFx({ type: 'burst', preset: PRESET[grade], x: at.x, y: at.y, scale });
  if (grade === 'brilliant') emitFx({ type: 'burst', preset: 'solve', x: at.x, y: at.y, scale: 0.8 });
  const s = SOUND[grade];
  if (s) emitFx({ type: 'sound', name: s });
  if (GRADE_RANK[grade] >= GRADE_RANK.best || GRADE_RANK[grade] <= GRADE_RANK.mistake) {
    emitFx({ type: 'label', text: GRADE_LABEL[grade], x: at.x, y: at.y - 30, tone: GRADE_TONE[grade], size: GRADE_RANK[grade] >= GRADE_RANK.great ? 'lg' : 'md' });
  }
  if (grade === 'great' || grade === 'brilliant') emitFx({ type: 'flash', tone: 'gold' });
  if (grade === 'blunder') emitFx({ type: 'flash', tone: 'bad' });
  if (combo >= 3 && GRADE_RANK[grade] >= GRADE_RANK.excellent) {
    emitFx({ type: 'label', text: `${combo}× combo`, x: at.x, y: at.y + 34, tone: 'ember', size: 'sm' });
    if (combo % 5 === 0) emitFx({ type: 'burst', preset: 'streak', x: at.x, y: at.y, scale: 1 + combo / 20 }, { type: 'sound', name: 'streak', level: combo / 5 });
  }
  if (xp >= 5) emitFx({ type: 'label', text: `+${xp} XP`, x: at.x + 52, y: at.y + 18, tone: 'accent', size: 'sm' });
}
