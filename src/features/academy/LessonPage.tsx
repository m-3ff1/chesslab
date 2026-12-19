import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { Board } from '@/board/Board';
import { lessonById, LESSONS, type LessonStep } from '@/content/lessons';
import { SafeMarkdown } from '@/features/studies/SafeMarkdown';
import { db } from '@/data/db';
import { applyEffects, put } from '@/data/effects';
import { applyUci, sideToMove } from '@/domain/chess/position';
import { useDocumentTitle } from '@/app/hooks';
import { localDay } from '@/services/imports';
import { Button, EmptyState, cx } from '@/ui/primitives';

export function LessonPage() {
  const { lessonId = '' } = useParams();
  const navigate = useNavigate();
  const lesson = lessonById(lessonId);
  const progress = useLiveQuery(() => db.lessons.get(lessonId), [lessonId]);
  const [step, setStep] = useState(0);
  const passed = useRef(new Set<number>());
  useDocumentTitle(lesson?.title ?? 'Lesson');
  useEffect(() => {
    setStep(0);
    passed.current = new Set();
  }, [lessonId]);

  if (!lesson) return <div className="px-6"><EmptyState title="Lesson not found" action={<Button onClick={() => navigate('/academy')}>All lessons</Button>} /></div>;
  const checks = lesson.steps.map((s, i) => (s.type === 'move' || s.type === 'quiz' ? i : -1)).filter((i) => i >= 0);
  const s = lesson.steps[step]!;
  const save = (viewed: number) => {
    const prev = progress;
    const checksPassed = Math.max(prev?.checksPassed ?? 0, passed.current.size);
    const now = Date.now();
    void applyEffects([
      put('lessons', {
        lessonId: lesson.id,
        viewedSteps: Math.max(prev?.viewedSteps ?? 0, viewed),
        totalSteps: lesson.steps.length,
        checksPassed,
        checksTotal: checks.length,
        completedAt: prev?.completedAt ?? (viewed >= lesson.steps.length ? now : null),
        demonstratedAt: prev?.demonstratedAt ?? (checksPassed >= checks.length ? now : null),
      }),
      put('activity', { at: now, day: localDay(), kind: 'lesson', seconds: 0, refId: lesson.id }),
    ]);
  };
  const next = () => {
    save(step + 1);
    setStep((x) => Math.min(lesson.steps.length, x + 1));
  };
  const idx = LESSONS.findIndex((l) => l.id === lesson.id);
  const following = LESSONS[idx + 1];

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4 px-4 py-4 md:px-6">
      <div className="flex items-baseline justify-between gap-2">
        <div>
          <Link to="/academy" className="text-xs text-accent hover:underline">Academy</Link>
          <h1 className="font-serif text-xl font-semibold">{lesson.title}</h1>
        </div>
        <span className="text-xs text-ink-3 tabular">Step {Math.min(step + 1, lesson.steps.length)} of {lesson.steps.length}</span>
      </div>
      <div className="flex h-1 gap-0.5" aria-hidden>
        {lesson.steps.map((_, i) => <div key={i} className={cx('flex-1 rounded-full', i < step ? 'bg-accent' : i === step ? 'bg-ink-3' : 'bg-surface-3')} />)}
      </div>
      {step >= lesson.steps.length ? (
        <div className="py-6">
          <p className="text-md font-semibold">Lesson finished.</p>
          <p className="mt-1 text-sm text-ink-2">Checks passed: {Math.max(progress?.checksPassed ?? 0, passed.current.size)} of {checks.length}.{passed.current.size < checks.length ? ' Repeat the lesson to pass the rest.' : ''}</p>
          <div className="mt-4 flex gap-2">
            <Button onClick={() => { setStep(0); passed.current = new Set(); }}>Start again</Button>
            {following && <Button variant="primary" onClick={() => navigate(`/academy/${following.id}`)}>Next: {following.title}</Button>}
          </div>
        </div>
      ) : (
        <StepView key={`${lesson.id}-${step}`} step={s} onPassed={() => passed.current.add(step)} onNext={next} onBack={step > 0 ? () => setStep(step - 1) : undefined} />
      )}
    </div>
  );
}

function StepView({ step, onPassed, onNext, onBack }: { step: LessonStep; onPassed: () => void; onNext: () => void; onBack?: () => void }) {
  const [fen, setFen] = useState(step.type === 'move' || step.type === 'position' ? step.fen : '');
  const [last, setLast] = useState<string | null>(null);
  const [state, setState] = useState<'ask' | 'right' | 'wrong'>('ask');
  const [choice, setChoice] = useState<number | null>(null);
  const nav = (
    <div className="flex gap-2">
      {onBack && <Button variant="ghost" onClick={onBack}>Back</Button>}
      <Button variant="primary" onClick={onNext} disabled={(step.type === 'move' || step.type === 'quiz') && state === 'ask'}>Continue</Button>
      {(step.type === 'move' || step.type === 'quiz') && state === 'ask' && <Button variant="ghost" onClick={() => setState('wrong')}>Skip</Button>}
    </div>
  );
  if (step.type === 'text') return <div className="flex flex-col gap-4"><SafeMarkdown text={step.md} />{nav}</div>;
  if (step.type === 'quiz')
    return (
      <div className="flex max-w-2xl flex-col gap-3">
        <p className="font-serif text-lg">{step.question}</p>
        <ul className="flex flex-col gap-1.5">
          {step.options.map((o, i) => (
            <li key={i}>
              <button
                type="button"
                disabled={state !== 'ask'}
                onClick={() => {
                  setChoice(i);
                  const ok = i === step.correct;
                  setState(ok ? 'right' : 'wrong');
                  if (ok) onPassed();
                }}
                className={cx('w-full rounded-sm border px-3 py-2 text-left text-sm', state === 'ask' ? 'border-rule-strong hover:bg-surface-2' : i === step.correct ? 'border-good bg-surface text-good' : i === choice ? 'border-blunder text-blunder' : 'border-rule text-ink-3')}
              >
                {o}
              </button>
            </li>
          ))}
        </ul>
        {state !== 'ask' && <p className="font-serif text-[15px] text-ink-2">{state === 'right' ? 'Correct. ' : 'Not quite. '}{step.explanation}</p>}
        {nav}
      </div>
    );
  const interactive = step.type === 'move' && state === 'ask';
  return (
    <div className="flex flex-col gap-4 md:flex-row">
      <div className="w-full max-w-[460px] shrink-0">
        <Board
          fen={fen}
          orientation={sideToMove(step.fen) === 'w' ? 'white' : 'black'}
          lastMove={last}
          interactive={interactive ? (sideToMove(step.fen) === 'w' ? 'white' : 'black') : 'none'}
          autoShapes={step.type === 'position' ? (step.arrows ?? []).map((a) => ({ orig: a.from as never, dest: a.to as never, brush: 'green' as const })) : []}
          onMove={(u) => {
            if (step.type !== 'move') return;
            const r = applyUci(step.fen, u);
            if (!r) return;
            setFen(r.fen);
            setLast(u);
            const ok = step.answers.includes(u);
            setState(ok ? 'right' : 'wrong');
            if (ok) onPassed();
          }}
        />
      </div>
      <div className="flex flex-col gap-3">
        {step.type === 'position' ? <p className="font-serif text-[16px] leading-relaxed">{step.caption}</p> : <p className="font-serif text-lg">{step.prompt}</p>}
        {step.type === 'move' && state !== 'ask' && (
          <>
            <p className={cx('font-serif text-[15px]', state === 'right' ? 'text-good' : 'text-blunder')}>{state === 'right' ? 'Correct.' : 'That is not it.'} {step.explanation}</p>
            {state === 'wrong' && <Button size="sm" className="self-start" onClick={() => { setFen(step.fen); setLast(null); setState('ask'); }}>Try again</Button>}
          </>
        )}
        {nav}
      </div>
    </div>
  );
}
