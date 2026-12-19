import { describe, expect, it } from 'vitest';
import { runPipeline, categoryOf, MIN_OBSERVATIONS } from './pipeline';
import type { SkillObservationRecord, TrainingItemRecord } from '@/data/models';
import { newSrsState } from '../srs/sm2';

const now = Date.UTC(2026, 11, 1);
const obs = (skill: string, outcome: 0 | 1, i: number): SkillObservationRecord => ({ id: `o${skill}${i}`, at: now - i * 3600_000, skill, outcome, weight: 1, source: 'game', refId: `g${i}`, ply: i, detail: '' });

describe('training pipeline', () => {
  it('produces a useful plan from empty input without inventing weaknesses', () => {
    const plan = runPipeline({ now, minutes: 15, goals: [], observations: [], items: [], attempts: [], unreviewedGames: 0, completedToday: 0 });
    expect(plan.blocks.length).toBeGreaterThan(0);
    expect(plan.blocks.at(-1)!.kind).toBe('puzzles');
    expect(plan.mastery.every((m) => m.value.status === 'insufficient')).toBe(true);
    expect(plan.notes[0]).toMatch(/not enough history/);
  });

  it('identifies the weakest category and cites evidence', () => {
    const o = [
      ...Array.from({ length: 10 }, (_, i) => obs('hanging-pieces', 0, i)),
      ...Array.from({ length: 10 }, (_, i) => obs('endgame', 1, i + 20)),
      ...Array.from({ length: 2 }, (_, i) => obs('endgame', 0, i + 40)),
    ];
    const plan = runPipeline({ now, minutes: 30, goals: [], observations: o, items: [], attempts: [], unreviewedGames: 0, completedToday: 0 });
    expect(plan.weaknesses[0]!.category).toBe('hanging-pieces');
    const block = plan.blocks.find((b) => b.kind === 'puzzles' && b.theme === 'hangingPiece');
    expect(block?.evidence.length).toBeGreaterThan(0);
    const endg = plan.mastery.find((m) => m.category === 'endgames')!;
    expect(endg.value.status).toBe('known');
  });

  it('marks categories below the evidence threshold as insufficient', () => {
    const plan = runPipeline({ now, minutes: 15, goals: [], observations: Array.from({ length: MIN_OBSERVATIONS - 1 }, (_, i) => obs('calculation', 0, i)), items: [], attempts: [], unreviewedGames: 0, completedToday: 0 });
    expect(plan.weaknesses.find((w) => w.category === 'calculation')!.failureRate).toEqual({ status: 'insufficient', samples: MIN_OBSERVATIONS - 1, required: MIN_OBSERVATIONS });
  });

  it('puts due spaced-repetition items first and explains why', () => {
    const item: TrainingItemRecord = { id: 't1', kind: 'mistake', refId: 'g', nodeId: null, positionKey: 'k', fen: '8/8/8/8/8/8/8/K6k w - - 0 1', answers: ['a1a2'], context: [], label: 'x', skills: [], srs: newSrsState(now - 1000), due: now - 1000, createdAt: now, sourceGameId: 'g', sourcePly: 3, suspended: 0 };
    const plan = runPipeline({ now, minutes: 5, goals: [], observations: [], items: [item], attempts: [], unreviewedGames: 0, completedToday: 0 });
    const first = plan.blocks[0]!;
    expect(first.kind).toBe('review-items');
    if (first.kind === 'review-items') expect(first.itemReasons.t1).toMatch(/New position/);
  });

  it('maps skills to categories', () => {
    expect(categoryOf('tactic.fork')).toBe('tactics');
    expect(categoryOf('tactic.hangingPiece')).toBe('hanging-pieces');
    expect(categoryOf('opening')).toBe('openings');
  });
});
