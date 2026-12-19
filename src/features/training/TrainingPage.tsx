import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { Play } from 'lucide-react';
import { useDocumentTitle } from '@/app/hooks';
import { buildTodayPlan, finishSession, gradeItem, startSession } from '@/services/training';
import { CATEGORY_LABEL, MIN_OBSERVATIONS, type PlanBlock, type TrainingPlan, type Goal } from '@/domain/training/pipeline';
import { db } from '@/data/db';
import type { PuzzleRecord, TrainingItemRecord, TrainingSessionRecord } from '@/data/models';
import { PositionDrill } from './PositionDrill';
import { PuzzleSolver } from '@/features/puzzles/PuzzleSolver';
import { getRating, nextRatedPuzzle, recordAttempt, ensurePacksFor, loadManifest, ensurePack, themeLabel } from '@/services/puzzles';
import { useReviewQueue } from '@/services/review';
import { usePrefs } from '@/state/prefs';
import { Button, Loading, PageHeader, Section, Select, cx, ErrorNote } from '@/ui/primitives';

const GOALS: { id: Goal; label: string }[] = [
  { id: 'tactics', label: 'Tactics' },
  { id: 'openings', label: 'Openings' },
  { id: 'endgames', label: 'Endgames' },
  { id: 'calculation', label: 'Calculation' },
  { id: 'fewer-blunders', label: 'Fewer blunders' },
];

export function TrainingPage() {
  useDocumentTitle('Training plan');
  const prefs = usePrefs((s) => s.prefs);
  const update = usePrefs((s) => s.update);
  const [plan, setPlan] = useState<TrainingPlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState<{ session: TrainingSessionRecord; blockIndex: number; done: number; correct: number } | null>(null);
  const counts = useLiveQuery(async () => ({ obs: await db.observations.count(), items: await db.trainingItems.count() }), []);

  const refresh = useCallback(() => {
    setError(null);
    buildTodayPlan().then(setPlan, (e: Error) => setError(e.message));
  }, []);
  useEffect(() => refresh(), [refresh, prefs.training.dailyMinutes, prefs.training.goals]);

  if (running && plan) {
    const block = plan.blocks[running.blockIndex];
    const advance = async (did: number, ok: number) => {
      const next = { ...running, blockIndex: running.blockIndex + 1, done: running.done + did, correct: running.correct + ok };
      if (next.blockIndex >= plan.blocks.length) {
        await finishSession(running.session, next.done, next.correct);
        setRunning(null);
        refresh();
      } else setRunning(next);
    };
    return (
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between border-b border-rule px-4 py-2 text-sm">
          <span>Part {running.blockIndex + 1} of {plan.blocks.length}: <span className="font-medium">{block?.title}</span></span>
          <span className="flex items-center gap-3">
            <span className="text-xs text-ink-3 tabular">{running.correct}/{running.done} correct</span>
            <Button size="sm" variant="ghost" onClick={async () => { await finishSession(running.session, running.done, running.correct); setRunning(null); refresh(); }}>End session</Button>
          </span>
        </div>
        <div className="min-h-0 flex-1">{block && <BlockRunner key={running.blockIndex} block={block} onFinish={advance} />}</div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Training plan"
        subtitle="Built from your reviewed games, puzzles and repertoire practice. Every recommendation links to the records behind it."
        actions={
          <>
            <label className="flex items-center gap-2 text-sm">
              Session
              <Select value={prefs.training.dailyMinutes} onChange={(e) => update((p) => ({ training: { ...p.training, dailyMinutes: Number(e.target.value) as 5 } }))}>
                {[5, 15, 30, 60].map((m) => <option key={m} value={m}>{m} minutes</option>)}
              </Select>
            </label>
            <Button variant="primary" icon={<Play className="h-4 w-4" />} disabled={!plan?.blocks.length} onClick={async () => { const ids = plan!.blocks.flatMap((b) => (b.kind === 'review-items' ? b.itemIds : [])); setRunning({ session: await startSession(plan!.minutes, ids), blockIndex: 0, done: 0, correct: 0 }); }}>
              Start today's session
            </Button>
          </>
        }
      />
      <div className="grid gap-x-8 px-4 md:px-6 xl:grid-cols-[1fr_380px]">
        <div>
          {error && <ErrorNote title="The plan could not be built" body={error} />}
          {!plan ? <Loading label="Building your plan" /> : (
            <Section title={`Today, about ${plan.blocks.reduce((s, b) => s + b.minutes, 0)} minutes`}>
              {plan.notes.map((n) => <p key={n} className="mb-2 text-sm text-ink-2">{n}</p>)}
              <ol className="divide-y divide-rule border-y border-rule">
                {plan.blocks.map((b, i) => (
                  <li key={i} className="flex gap-3 py-3">
                    <span className="w-5 shrink-0 text-sm text-ink-3 tabular">{i + 1}.</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="font-medium">{b.title}{b.kind === 'puzzles' && <span className="font-normal text-ink-2"> — {b.count} puzzle{b.count === 1 ? '' : 's'}</span>}{b.kind === 'review-items' && <span className="font-normal text-ink-2"> — {b.itemIds.length} position{b.itemIds.length === 1 ? '' : 's'}</span>}</p>
                        <span className="shrink-0 text-xs text-ink-3 tabular">~{b.minutes} min</span>
                      </div>
                      <p className="text-sm text-ink-2">{b.reason}</p>
                      <Evidence evidence={b.evidence} />
                    </div>
                  </li>
                ))}
              </ol>
            </Section>
          )}
          <Section title="Goals" aside="Goals raise the priority of related weaknesses">
            <div className="flex flex-wrap gap-2">
              {GOALS.map((g) => {
                const on = prefs.training.goals.includes(g.id);
                return (
                  <button key={g.id} type="button" aria-pressed={on} onClick={() => update((p) => ({ training: { ...p.training, goals: on ? p.training.goals.filter((x) => x !== g.id) : [...p.training.goals, g.id] } }))} className={cx('h-7 rounded-sm border px-2 text-sm', on ? 'border-accent bg-accent-soft' : 'border-rule-strong hover:bg-surface-2')}>
                    {g.label}
                  </button>
                );
              })}
            </div>
          </Section>
        </div>
        <aside>
          <Section title="Estimated weaknesses" aside={counts ? `${counts.obs} observations` : undefined}>
            <p className="mb-2 text-xs text-ink-3">Miss rate per area, weighted toward the last 60 days. Areas with fewer than {MIN_OBSERVATIONS} observations are not estimated.</p>
            <table className="w-full text-sm">
              <tbody>
                {plan?.weaknesses.map((w) => (
                  <tr key={w.category} className="border-b border-rule align-top">
                    <td className="py-1.5 pr-2">
                      <details>
                        <summary className="cursor-pointer">{CATEGORY_LABEL[w.category]}</summary>
                        {w.stats.topSkills.length > 0 && <p className="mt-1 text-xs text-ink-2">Most often: {w.stats.topSkills.map((s) => `${s.skill.startsWith('tactic.') ? themeLabel(s.skill.slice(7)) : s.skill} (${s.failures})`).join(', ')}</p>}
                        <Evidence evidence={w.stats.evidence} />
                      </details>
                    </td>
                    <td className="py-1.5 text-right text-xs text-ink-3 tabular">n={w.stats.n}</td>
                    <td className="w-24 py-1.5 pl-2 text-right tabular">
                      {w.failureRate.status === 'known' ? (
                        <span className="inline-flex items-center gap-1.5">
                          <span className="inline-block h-1.5 w-10 overflow-hidden rounded-full bg-surface-3"><span className="block h-full bg-mistake" style={{ width: `${w.failureRate.value * 100}%` }} /></span>
                          {Math.round(w.failureRate.value * 100)}%
                        </span>
                      ) : <span className="text-xs text-ink-3">not enough data</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Section>
          {plan && (
            <Section title="Spaced-repetition cards">
              <table className="w-full text-sm">
                <tbody>
                  {plan.itemMastery.map((m) => (
                    <tr key={m.kind} className="border-b border-rule">
                      <td className="py-1.5 capitalize">{m.kind === 'mistake' ? 'Game mistakes' : m.kind === 'puzzle' ? 'Missed puzzles' : m.kind}</td>
                      <td className="py-1.5 text-right text-ink-2 tabular">{m.due} due / {m.total}</td>
                      <td className="py-1.5 text-right tabular">{m.average === null ? '—' : `${Math.round(m.average * 100)}%`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-2 text-xs text-ink-3">Mastery is 1 − e^(−interval/30): a scheduling estimate, not a probability. <Link to="/about#metrics" className="text-accent underline">Details</Link></p>
            </Section>
          )}
        </aside>
      </div>
    </div>
  );
}

function Evidence({ evidence }: { evidence: PlanBlock['evidence'] }) {
  if (!evidence.length) return null;
  return (
    <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs">
      {evidence.slice(0, 6).map((e, i) => (
        <li key={i}>
          {e.source === 'game' ? (
            <Link className="text-accent hover:underline" to={`/review/${e.refId}${e.ply ? `?ply=${e.ply}` : ''}`}>game{e.ply ? `, move ${Math.ceil(e.ply / 2)}` : ''}</Link>
          ) : e.source === 'puzzle' ? (
            <Link className="text-accent hover:underline" to={`/puzzles?id=${e.refId}`}>puzzle</Link>
          ) : (
            <span className="text-ink-3">{e.source}</span>
          )}
        </li>
      ))}
    </ul>
  );
}

function BlockRunner({ block, onFinish }: { block: PlanBlock; onFinish: (done: number, correct: number) => void }) {
  const navigate = useNavigate();
  const [items, setItems] = useState<TrainingItemRecord[] | null>(null);
  const [idx, setIdx] = useState(0);
  const [score, setScore] = useState({ done: 0, correct: 0 });
  const [puzzle, setPuzzle] = useState<PuzzleRecord | null | undefined>(undefined);

  useEffect(() => {
    if (block.kind === 'review-items') void db.trainingItems.bulkGet(block.itemIds).then((l) => setItems(l.filter(Boolean) as TrainingItemRecord[]));
  }, [block]);

  const nextPuzzle = useCallback(async () => {
    if (block.kind !== 'puzzles') return;
    const r = await getRating();
    if (block.theme) {
      const m = await loadManifest();
      for (const p of m.packs) await ensurePack(p.id);
    } else await ensurePacksFor(r.rating);
    setPuzzle(await nextRatedPuzzle(r.rating, block.theme));
  }, [block]);
  useEffect(() => {
    if (block.kind === 'puzzles') void nextPuzzle();
  }, [block, nextPuzzle]);

  if (block.kind === 'review-items') {
    if (!items) return <div className="p-4"><Loading /></div>;
    const item = items[idx];
    if (!item) return <div className="p-6"><Button variant="primary" onClick={() => onFinish(score.done, score.correct)}>Continue</Button></div>;
    return (
      <PositionDrill
        item={item}
        onDone={async (grade, correct, ms) => {
          await gradeItem(item, grade, correct, ms);
          const s = { done: score.done + 1, correct: score.correct + (correct ? 1 : 0) };
          setScore(s);
          if (idx + 1 >= items.length) onFinish(s.done, s.correct);
          else setIdx(idx + 1);
        }}
      />
    );
  }
  if (block.kind === 'puzzles') {
    if (puzzle === undefined) return <div className="p-4"><Loading /></div>;
    if (!puzzle) return <div className="p-6"><p className="mb-3 text-sm">No suitable puzzle is available right now.</p><Button onClick={() => onFinish(score.done, score.correct)}>Skip</Button></div>;
    return (
      <PuzzleSolver
        puzzle={puzzle}
        headline={`Puzzle ${score.done + 1} of ${block.count}${block.theme ? ` · ${themeLabel(block.theme)}` : ''}`}
        onResult={(r) => {
          void recordAttempt({ puzzle, success: r.success, timeMs: r.timeMs, hintUsed: r.hintUsed, mode: block.theme ? 'theme' : 'rated', rated: true });
          setScore((s) => ({ done: s.done + 1, correct: s.correct + (r.success ? 1 : 0) }));
        }}
        onNext={() => (score.done >= block.count ? onFinish(score.done, score.correct) : void nextPuzzle())}
      />
    );
  }
  const go = block.kind === 'endgame' ? '/endgames' : block.kind === 'lesson' ? `/academy/${block.lessonId}` : '/review';
  return (
    <div className="max-w-xl p-6">
      <p className="font-medium">{block.title}</p>
      <p className="mt-1 text-sm text-ink-2">{block.reason}</p>
      <div className="mt-4 flex gap-2">
        <Button
          variant="primary"
          onClick={async () => {
            if (block.kind === 'review-games') {
              const ids = (await db.games.where('analysis').equals('none').filter((g) => g.userColor !== null).limit(block.count).toArray()).map((g) => g.id);
              useReviewQueue.getState().enqueue(ids);
            }
            navigate(go);
          }}
        >
          {block.kind === 'review-games' ? 'Queue the reviews and open Game review' : block.kind === 'lesson' ? 'Open the lesson' : 'Open the endgame lab'}
        </Button>
        <Button onClick={() => onFinish(score.done, score.correct)}>Mark done and continue</Button>
      </div>
    </div>
  );
}
