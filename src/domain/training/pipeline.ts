import type { SkillObservationRecord, TrainingItemRecord, PuzzleAttemptRecord } from '@/data/models';
import { mastery as srsMastery, scheduleReason } from '../srs/sm2';
import { known, insufficient, type Measured } from '../result';

/**
 * The personalised training pipeline.
 *
 * Twelve pure stages run in the same order on every invocation. Each stage
 * receives the accumulated context and returns it with its own output added.
 * Empty inputs flow through as empty collections, and skills without enough
 * evidence are marked `insufficient` rather than guessed. Persistence of the
 * result happens outside, in the effect interpreter.
 */

export type Category =
  | 'tactics'
  | 'calculation'
  | 'openings'
  | 'endgames'
  | 'defense'
  | 'hanging-pieces'
  | 'forcing-moves'
  | 'king-safety'
  | 'conversion'
  | 'positional'
  | 'time-management';

export const CATEGORY_LABEL: Record<Category, string> = {
  tactics: 'Tactical motifs',
  calculation: 'Calculation',
  openings: 'Opening knowledge',
  endgames: 'Endgame technique',
  defense: 'Defending worse positions',
  'hanging-pieces': 'Leaving pieces undefended',
  'forcing-moves': 'Spotting forcing moves',
  'king-safety': 'King safety',
  conversion: 'Converting advantages',
  positional: 'Quiet, positional decisions',
  'time-management': 'Time management',
};

export type Goal = 'tactics' | 'openings' | 'endgames' | 'calculation' | 'fewer-blunders';

export interface PipelineInput {
  now: number;
  minutes: 5 | 15 | 30 | 60;
  goals: readonly Goal[];
  observations: readonly SkillObservationRecord[];
  items: readonly TrainingItemRecord[];
  attempts: readonly PuzzleAttemptRecord[];
  unreviewedGames: number;
  /** Sessions finished today, used to avoid repeating the same plan after it was done. */
  completedToday: number;
}

export interface NormalizedObservation {
  skill: string;
  category: Category;
  outcome: 0 | 1;
  weight: number;
  source: SkillObservationRecord['source'];
  refId: string;
  ply: number | null;
  detail: string;
  at: number;
}

export interface CategoryStats {
  category: Category;
  failures: number;
  successes: number;
  weightedFailures: number;
  weightedTotal: number;
  n: number;
  topSkills: { skill: string; failures: number }[];
  evidence: { refId: string; ply: number | null; source: NormalizedObservation['source']; detail: string }[];
}

export interface Weakness {
  category: Category;
  /** Posterior mean failure rate, Beta(1,1) prior, time-weighted. */
  failureRate: Measured<number>;
  priority: number;
  stats: CategoryStats;
}

export type PlanBlock =
  | { kind: 'review-items'; title: string; reason: string; minutes: number; itemIds: string[]; itemReasons: Record<string, string>; evidence: CategoryStats['evidence'] }
  | { kind: 'puzzles'; title: string; reason: string; minutes: number; theme: string | null; count: number; evidence: CategoryStats['evidence'] }
  | { kind: 'endgame'; title: string; reason: string; minutes: number; evidence: CategoryStats['evidence'] }
  | { kind: 'review-games'; title: string; reason: string; minutes: number; count: number; evidence: CategoryStats['evidence'] }
  | { kind: 'lesson'; title: string; reason: string; minutes: number; lessonId: string; evidence: CategoryStats['evidence'] };

export interface TrainingPlan {
  generatedAt: number;
  minutes: number;
  blocks: PlanBlock[];
  weaknesses: Weakness[];
  mastery: { category: Category; value: Measured<number> }[];
  itemMastery: { kind: TrainingItemRecord['kind']; due: number; total: number; average: number | null }[];
  notes: string[];
}

interface Ctx {
  input: PipelineInput;
  normalized: NormalizedObservation[];
  features: Map<string, { failures: number; successes: number }>;
  classified: NormalizedObservation[];
  aggregates: CategoryStats[];
  weaknesses: Weakness[];
  priorities: Weakness[];
  candidates: PlanBlock[];
  scheduled: PlanBlock[];
  outcomes: { correct: number; total: number };
  mastery: TrainingPlan['mastery'];
  plan: TrainingPlan | null;
}

export const MIN_OBSERVATIONS = 6;
export const HALF_LIFE_DAYS = 60;
const DAY = 86_400_000;

export function categoryOf(skill: string): Category {
  if (skill.startsWith('tactic.')) {
    const t = skill.slice(7);
    if (['mate', 'mateIn1', 'mateIn2', 'mateIn3', 'backRankMate', 'smotheredMate'].includes(t)) return 'king-safety' === t ? 'king-safety' : 'tactics';
    if (t === 'defensiveMove') return 'defense';
    if (t === 'hangingPiece') return 'hanging-pieces';
    if (t === 'rookEndgame' || t === 'endgame') return 'endgames';
    if (t === 'quietMove') return 'calculation';
    return 'tactics';
  }
  const map: Record<string, Category> = {
    opening: 'openings',
    repertoire: 'openings',
    endgame: 'endgames',
    middlegame: 'positional',
    positional: 'positional',
    calculation: 'calculation',
    defense: 'defense',
    'defensive-awareness': 'defense',
    'hanging-pieces': 'hanging-pieces',
    'forcing-moves': 'forcing-moves',
    'king-safety': 'king-safety',
    conversion: 'conversion',
    'time-management': 'time-management',
  };
  return map[skill] ?? 'positional';
}

// Stage 1: collect — the input is the collected snapshot; this stage only bounds it.
const collect = (c: Ctx): Ctx => ({ ...c, input: { ...c.input, observations: c.input.observations.filter((o) => o.at <= c.input.now && c.input.now - o.at < 365 * DAY) } });

// Stage 2: normalize — time decay with a 60-day half-life.
const normalize = (c: Ctx): Ctx => ({
  ...c,
  normalized: c.input.observations.map((o) => ({
    skill: o.skill,
    category: categoryOf(o.skill),
    outcome: o.outcome,
    weight: o.weight * Math.pow(0.5, (c.input.now - o.at) / (HALF_LIFE_DAYS * DAY)),
    source: o.source,
    refId: o.refId,
    ply: o.ply,
    detail: o.detail,
    at: o.at,
  })),
});

// Stage 3: extract features — per-skill counts.
const extract = (c: Ctx): Ctx => {
  const features = new Map<string, { failures: number; successes: number }>();
  for (const o of c.normalized) {
    const f = features.get(o.skill) ?? { failures: 0, successes: 0 };
    if (o.outcome) f.successes++;
    else f.failures++;
    features.set(o.skill, f);
  }
  return { ...c, features };
};

// Stage 4: classify — observations already carry their category; keep the ones with a known mapping.
const classify = (c: Ctx): Ctx => ({ ...c, classified: c.normalized.filter((o) => o.category in CATEGORY_LABEL) });

// Stage 5: aggregate recurring patterns per category.
const aggregate = (c: Ctx): Ctx => {
  const by = new Map<Category, CategoryStats>();
  for (const cat of Object.keys(CATEGORY_LABEL) as Category[]) by.set(cat, { category: cat, failures: 0, successes: 0, weightedFailures: 0, weightedTotal: 0, n: 0, topSkills: [], evidence: [] });
  const skillFails = new Map<Category, Map<string, number>>();
  for (const o of [...c.classified].sort((a, b) => b.at - a.at)) {
    const s = by.get(o.category)!;
    s.n++;
    s.weightedTotal += o.weight;
    if (o.outcome) s.successes++;
    else {
      s.failures++;
      s.weightedFailures += o.weight;
      if (s.evidence.length < 8) s.evidence.push({ refId: o.refId, ply: o.ply, source: o.source, detail: o.detail });
      const m = skillFails.get(o.category) ?? new Map();
      m.set(o.skill, (m.get(o.skill) ?? 0) + 1);
      skillFails.set(o.category, m);
    }
  }
  for (const [cat, m] of skillFails) by.get(cat)!.topSkills = [...m].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([skill, failures]) => ({ skill, failures }));
  return { ...c, aggregates: [...by.values()] };
};

// Stage 6: estimate weaknesses with a Beta(1,1) prior on the failure rate.
const estimate = (c: Ctx): Ctx => ({
  ...c,
  weaknesses: c.aggregates.map((s) => ({
    category: s.category,
    failureRate: s.n < MIN_OBSERVATIONS ? insufficient(s.n, MIN_OBSERVATIONS) : known((s.weightedFailures + 1) / (s.weightedTotal + 2)),
    priority: 0,
    stats: s,
  })),
});

const GOAL_BOOST: Record<Goal, Category[]> = {
  tactics: ['tactics', 'forcing-moves'],
  openings: ['openings'],
  endgames: ['endgames', 'conversion'],
  calculation: ['calculation', 'defense'],
  'fewer-blunders': ['hanging-pieces', 'king-safety', 'defense'],
};

// Stage 7: priorities = failure rate × evidence confidence × goal boost.
const prioritize = (c: Ctx): Ctx => {
  const boosted = new Set(c.input.goals.flatMap((g) => GOAL_BOOST[g]));
  const priorities = c.weaknesses
    .map((w) => {
      const rate = w.failureRate.status === 'known' ? w.failureRate.value : 0;
      const confidence = 1 - Math.exp(-w.stats.n / 20);
      return { ...w, priority: rate * confidence * (boosted.has(w.category) ? 1.5 : 1) };
    })
    .sort((a, b) => b.priority - a.priority);
  return { ...c, priorities };
};

const PUZZLE_THEME: Partial<Record<Category, string>> = {
  'hanging-pieces': 'hangingPiece',
  defense: 'defensiveMove',
  'king-safety': 'mateIn2',
  'forcing-moves': 'fork',
  calculation: 'quietMove',
  endgames: 'rookEndgame',
};
const LESSON_FOR: Partial<Record<Category, string>> = {
  openings: 'opening-principles',
  'king-safety': 'king-safety',
  positional: 'piece-activity',
  calculation: 'candidate-moves',
  conversion: 'exchanges',
  'hanging-pieces': 'loose-pieces',
  defense: 'prophylaxis',
  endgames: 'king-and-pawn',
};

// Stage 8: generate candidate exercises.
const generate = (c: Ctx): Ctx => {
  const now = c.input.now;
  const due = c.input.items.filter((i) => !i.suspended && i.due <= now);
  const byKind = (k: TrainingItemRecord['kind']) => due.filter((i) => i.kind === k).sort((a, b) => b.srs.lapses - a.srs.lapses || a.due - b.due);
  const candidates: PlanBlock[] = [];
  const reasons = (list: TrainingItemRecord[]) => Object.fromEntries(list.map((i) => [i.id, scheduleReason(i.srs, now)]));
  const mistakes = byKind('mistake');
  if (mistakes.length) candidates.push({ kind: 'review-items', title: 'Positions from your games', reason: `${mistakes.length} mistake${mistakes.length === 1 ? '' : 's'} from your reviewed games ${mistakes.length === 1 ? 'is' : 'are'} due for another try.`, minutes: 0, itemIds: mistakes.map((i) => i.id), itemReasons: reasons(mistakes), evidence: mistakes.slice(0, 6).map((i) => ({ refId: i.sourceGameId ?? i.refId, ply: i.sourcePly, source: 'game' as const, detail: i.label })) });
  const rep = byKind('repertoire');
  if (rep.length) candidates.push({ kind: 'review-items', title: 'Repertoire review', reason: `${rep.length} repertoire position${rep.length === 1 ? '' : 's'} due under spaced repetition.`, minutes: 0, itemIds: rep.map((i) => i.id), itemReasons: reasons(rep), evidence: [] });
  const missed = [...byKind('puzzle'), ...byKind('endgame')];
  if (missed.length) candidates.push({ kind: 'review-items', title: 'Missed puzzles', reason: `${missed.length} puzzle${missed.length === 1 ? '' : 's'} you missed earlier ${missed.length === 1 ? 'is' : 'are'} due again.`, minutes: 0, itemIds: missed.map((i) => i.id), itemReasons: reasons(missed), evidence: [] });
  for (const w of c.priorities.slice(0, 3)) {
    if (w.failureRate.status !== 'known' || w.priority < 0.08) continue;
    const pct = Math.round(w.failureRate.value * 100);
    const why = `${CATEGORY_LABEL[w.category]}: ${w.stats.failures} failed out of ${w.stats.n} recent observations (estimated ${pct}% miss rate).`;
    if (w.category === 'tactics' || w.category === 'forcing-moves' || PUZZLE_THEME[w.category]) {
      const skill = w.stats.topSkills[0]?.skill;
      const theme = skill?.startsWith('tactic.') ? skill.slice(7) : (PUZZLE_THEME[w.category] ?? null);
      candidates.push({ kind: 'puzzles', title: `Puzzles: ${theme ?? 'mixed tactics'}`, reason: why, minutes: 0, theme, count: 0, evidence: w.stats.evidence });
    }
    if (w.category === 'endgames' || w.category === 'conversion') candidates.push({ kind: 'endgame', title: 'Endgame practice against Stockfish', reason: why, minutes: 0, evidence: w.stats.evidence });
    const lesson = LESSON_FOR[w.category];
    if (lesson) candidates.push({ kind: 'lesson', title: 'Academy lesson', reason: why, minutes: 0, lessonId: lesson, evidence: w.stats.evidence });
  }
  if (c.input.unreviewedGames > 0) candidates.push({ kind: 'review-games', title: 'Review your recent games', reason: `${c.input.unreviewedGames} of your games have not been reviewed yet. Reviews feed every other recommendation.`, minutes: 0, count: Math.min(3, c.input.unreviewedGames), evidence: [] });
  // Always offer rated puzzles as the general-purpose filler.
  candidates.push({ kind: 'puzzles', title: 'Rated puzzles', reason: c.normalized.length < MIN_OBSERVATIONS ? 'Not enough history yet to target a weakness, so this starts with general tactics.' : 'General tactics practice near your puzzle rating.', minutes: 0, theme: null, count: 0, evidence: [] });
  return { ...c, candidates };
};

const COST = { item: 1, puzzle: 1.5, endgame: 8, lesson: 8, game: 4 };

// Stage 9: schedule — fit candidates into the session length, keeping order of importance.
const schedule = (c: Ctx): Ctx => {
  let left = c.input.minutes;
  const out: PlanBlock[] = [];
  for (const b of c.candidates) {
    if (left <= 0) break;
    if (b.kind === 'review-items') {
      const n = Math.min(b.itemIds.length, Math.max(1, Math.floor((left * 0.6) / COST.item)));
      const ids = b.itemIds.slice(0, n);
      out.push({ ...b, itemIds: ids, minutes: Math.ceil(n * COST.item) });
      left -= n * COST.item;
    } else if (b.kind === 'puzzles') {
      const budget = b.theme === null ? left : Math.min(left, c.input.minutes * 0.4);
      const n = Math.max(1, Math.floor(budget / COST.puzzle));
      out.push({ ...b, count: n, minutes: Math.ceil(n * COST.puzzle) });
      left -= n * COST.puzzle;
    } else if (b.kind === 'endgame' || b.kind === 'lesson') {
      if (left >= COST[b.kind] || c.input.minutes >= 30) {
        out.push({ ...b, minutes: COST[b.kind] });
        left -= COST[b.kind];
      }
    } else if (b.kind === 'review-games') {
      if (left >= COST.game) {
        out.push({ ...b, minutes: COST.game * b.count });
        left -= COST.game * b.count;
      }
    }
  }
  return { ...c, scheduled: out };
};

// Stage 10: record outcomes — summarise recent puzzle results that will feed the next run.
const recordOutcomes = (c: Ctx): Ctx => {
  const recent = c.input.attempts.filter((a) => c.input.now - a.at < 7 * DAY);
  return { ...c, outcomes: { correct: recent.filter((a) => a.success).length, total: recent.length } };
};

// Stage 11: mastery estimates per category (1 − failure rate), explicit when insufficient.
const masteryStage = (c: Ctx): Ctx => ({ ...c, mastery: c.weaknesses.map((w) => ({ category: w.category, value: w.failureRate.status === 'known' ? known(1 - w.failureRate.value) : w.failureRate })) });

// Stage 12: publish the plan.
const publish = (c: Ctx): Ctx => {
  const kinds: TrainingItemRecord['kind'][] = ['repertoire', 'mistake', 'puzzle', 'endgame'];
  const itemMastery = kinds.map((k) => {
    const list = c.input.items.filter((i) => i.kind === k && !i.suspended);
    return { kind: k, due: list.filter((i) => i.due <= c.input.now).length, total: list.length, average: list.length ? list.reduce((s, i) => s + srsMastery(i.srs), 0) / list.length : null };
  });
  const notes: string[] = [];
  if (c.normalized.length < MIN_OBSERVATIONS) notes.push('There is not enough history to estimate weaknesses yet. Review a few of your games and solve some puzzles; the plan becomes personal as evidence accumulates.');
  if (c.input.completedToday > 0) notes.push(`You already finished ${c.input.completedToday} session${c.input.completedToday === 1 ? '' : 's'} today. This plan is optional extra practice.`);
  if (c.outcomes.total > 0) notes.push(`Last 7 days: ${c.outcomes.correct} of ${c.outcomes.total} puzzles solved.`);
  return {
    ...c,
    plan: { generatedAt: c.input.now, minutes: c.input.minutes, blocks: c.scheduled, weaknesses: c.priorities, mastery: c.mastery, itemMastery, notes },
  };
};

export const STAGES = [collect, normalize, extract, classify, aggregate, estimate, prioritize, generate, schedule, recordOutcomes, masteryStage, publish] as const;
export const STAGE_NAMES = ['collect', 'normalize', 'extract', 'classify', 'aggregate', 'estimate', 'prioritize', 'generate', 'schedule', 'record-outcomes', 'mastery', 'publish'];

export function runPipeline(input: PipelineInput): TrainingPlan {
  const start: Ctx = { input, normalized: [], features: new Map(), classified: [], aggregates: [], weaknesses: [], priorities: [], candidates: [], scheduled: [], outcomes: { correct: 0, total: 0 }, mastery: [], plan: null };
  const end = STAGES.reduce<Ctx>((ctx, stage) => stage(ctx), start);
  return end.plan!;
}
