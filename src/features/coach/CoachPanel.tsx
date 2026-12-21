import { Loader2, Volume2, VolumeX } from 'lucide-react';
import { GRADE_LABEL, GRADE_RANK, sessionAccuracy, type CoachGrade, type CoachSession } from '@/domain/coach/coach';
import { GradeIcon } from '@/fx/GradeIcon';
import { StreakFlame } from '@/fx/StreakFlame';
import { usePrefs } from '@/state/prefs';
import { useProgress } from '@/state/progress';
import { IconButton, Switch, cx } from '@/ui/primitives';
import type { GradedMove } from './useMoveCoach';

const SHOWN: CoachGrade[] = ['brilliant', 'great', 'best', 'excellent', 'good', 'inaccuracy', 'mistake', 'blunder'];

const TONE_TEXT: Record<string, string> = {
  gold: 'text-[#c48a00] dark:text-[#ffcf3f]',
  good: 'text-good',
  warn: 'text-[#c07a12] dark:text-[#f0a03a]',
  bad: 'text-blunder',
  accent: 'text-ink-2',
};

const toneOf = (g: CoachGrade) => (g === 'brilliant' || g === 'great' ? 'gold' : GRADE_RANK[g] >= GRADE_RANK.good ? 'good' : g === 'blunder' ? 'bad' : g === 'mistake' || g === 'inaccuracy' ? 'warn' : 'accent');

/** Next combo milestone, for the meter. */
const nextMilestone = (n: number) => (Math.floor(n / 5) + 1) * 5;

export function CoachPanel({ latest, pending, session, waitingFor }: { latest: GradedMove | null; pending: boolean; session: CoachSession; waitingFor?: string }) {
  const coach = usePrefs((s) => s.prefs.coach);
  const sound = usePrefs((s) => s.prefs.sound);
  const update = usePrefs((s) => s.update);
  const bestCombo = useProgress((s) => s.progress.bestCombo);
  const acc = sessionAccuracy(session);
  const milestone = nextMilestone(session.combo);
  return (
    <section aria-label="Move coach" className="border-b border-rule px-3 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <Switch checked={coach} onChange={(v) => update({ coach: v })} label="Live coach" />
        <IconButton size="sm" label={sound ? 'Turn sound off' : 'Turn sound on'} onClick={() => update({ sound: !sound })}>
          {sound ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
        </IconButton>
      </div>
      {coach && (
        <>
          <div className="mt-2 min-h-[64px]" aria-live="polite">
            {pending ? (
              <p className="flex items-center gap-2 text-sm text-ink-3">
                <Loader2 className="h-4 w-4 animate-spin" /> Rating your move…
              </p>
            ) : latest ? (
              <div key={latest.id} className="coach-verdict flex items-start gap-3">
                <GradeIcon grade={latest.grade} className={cx('mt-0.5 text-[15px]', GRADE_RANK[latest.grade] >= GRADE_RANK.great ? 'h-9 w-9 text-[17px]' : 'h-7 w-7')} />
                <div className="min-w-0">
                  <p className={cx('font-bold', GRADE_RANK[latest.grade] >= GRADE_RANK.great ? 'text-lg' : 'text-md', TONE_TEXT[toneOf(latest.grade)])}>
                    {latest.playedSan} <span className="font-semibold">— {GRADE_LABEL[latest.grade]}</span>
                  </p>
                  <p className="text-sm text-ink-2">{latest.text}</p>
                </div>
              </div>
            ) : (
              <p className="text-sm text-ink-3">{waitingFor ?? 'Make a move and the coach rates it straight away.'}</p>
            )}
          </div>
          <div className="mt-2 flex items-center gap-3">
            <StreakFlame count={session.combo} size={22} label="move combo" />
            <div className="min-w-0 flex-1">
              <div className="flex justify-between text-2xs text-ink-3">
                <span>Combo{session.combo > 0 ? ` · next burst at ${milestone}` : ''}</span>
                <span>Best ever {Math.max(bestCombo, session.bestCombo)}</span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-3">
                <div className="combo-meter h-full rounded-full bg-gradient-to-r from-[#f97316] to-[#fbbf24]" style={{ width: `${((session.combo % 5) / 5) * 100}%` }} />
              </div>
            </div>
            <div className="text-right">
              <div className="text-md font-bold tabular">{acc === null ? '–' : `${acc.toFixed(1)}%`}</div>
              <div className="text-2xs text-ink-3">accuracy</div>
            </div>
          </div>
          {session.moves > 0 && (
            <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-2" aria-label="Move grades this game">
              {SHOWN.filter((g) => session.counts[g]).map((g) => (
                <li key={g} className="flex items-center gap-1" title={GRADE_LABEL[g]}>
                  <GradeIcon grade={g} className="h-4 w-4 text-[9px] ring-1" />
                  <span className="tabular">{session.counts[g]}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
