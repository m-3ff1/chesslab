import { db } from '@/data/db';
import { applyEffects, put } from '@/data/effects';
import type { TrainingItemRecord, TrainingSessionRecord } from '@/data/models';
import { review, type Grade } from '@/domain/srs/sm2';
import { runPipeline, type TrainingPlan } from '@/domain/training/pipeline';
import { hashId, newId } from '@/domain/hash';
import { usePrefs } from '@/state/prefs';
import { localDay } from './imports';

/** Collects a bounded snapshot of stored activity and runs the training pipeline on it. */
export async function buildTodayPlan(minutes?: 5 | 15 | 30 | 60): Promise<TrainingPlan> {
  const prefs = usePrefs.getState().prefs;
  const now = Date.now();
  const since = now - 365 * 86_400_000;
  const [observations, items, attempts, unreviewedGames, sessions] = await Promise.all([
    db.observations.where('at').above(since).reverse().limit(5000).toArray(),
    db.trainingItems.where('suspended').equals(0).toArray(),
    db.puzzleAttempts.where('at').above(now - 30 * 86_400_000).toArray(),
    db.games.where('analysis').equals('none').filter((g) => g.userColor !== null).count(),
    db.trainingSessions.where('planDate').equals(localDay()).toArray(),
  ]);
  return runPipeline({
    now,
    minutes: minutes ?? prefs.training.dailyMinutes,
    goals: prefs.training.goals,
    observations,
    items,
    attempts,
    unreviewedGames,
    completedToday: sessions.filter((s) => s.endedAt).length,
  });
}

export async function gradeItem(item: TrainingItemRecord, grade: Grade, correct: boolean, ms: number): Promise<TrainingItemRecord> {
  const now = Date.now();
  const srs = review(item.srs, grade, now);
  const next = { ...item, srs, due: srs.due };
  const skills = item.kind === 'repertoire' ? ['repertoire'] : item.skills.length ? item.skills : [item.kind];
  await applyEffects([
    put('trainingItems', next),
    put(
      'observations',
      ...skills.map((s) => ({ id: hashId('ob', `ti:${item.id}:${now}:${s}`), at: now, skill: s.includes('.') || ['repertoire', 'opening', 'endgame', 'middlegame', 'calculation', 'defense', 'conversion', 'positional', 'hanging-pieces', 'forcing-moves', 'king-safety'].includes(s) ? s : `tactic.${s}`, outcome: correct ? 1 : 0, weight: 0.5, source: item.kind === 'repertoire' ? 'repertoire' : item.kind === 'endgame' ? 'endgame' : 'puzzle', refId: item.refId, ply: item.sourcePly, detail: `training ${item.kind}` })),
    ),
    put('activity', { at: now, day: localDay(), kind: item.kind === 'repertoire' ? 'repertoire' : 'training', seconds: Math.round(ms / 1000), refId: item.id }),
  ]);
  return next;
}

export async function startSession(plannedMinutes: number, itemIds: string[]): Promise<TrainingSessionRecord> {
  const s: TrainingSessionRecord = { id: newId('ts'), startedAt: Date.now(), endedAt: null, plannedMinutes, planDate: localDay(), completed: 0, correct: 0, itemIds };
  await applyEffects([put('trainingSessions', s)]);
  return s;
}

export async function finishSession(s: TrainingSessionRecord, completed: number, correct: number) {
  await applyEffects([put('trainingSessions', { ...s, endedAt: Date.now(), completed, correct })]);
}
