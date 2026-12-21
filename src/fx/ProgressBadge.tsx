import { useEffect, useRef, useState } from 'react';
import { DAILY_GOAL, dayStreak, levelOf } from '@/domain/progress/xp';
import { useProgress } from '@/state/progress';
import { localDay } from '@/services/imports';
import { cx } from '@/ui/primitives';
import { StreakFlame } from './StreakFlame';

/** Level, XP bar, daily goal ring and day streak, for the sidebar. */
export function ProgressBadge({ collapsed }: { collapsed: boolean }) {
  const progress = useProgress((s) => s.progress);
  const info = levelOf(progress.xp);
  const today = localDay();
  const todayXp = progress.days[today] ?? 0;
  const streak = dayStreak(progress, today);
  const [gain, setGain] = useState(false);
  const prev = useRef(progress.xp);
  useEffect(() => {
    if (progress.xp > prev.current) setGain(true);
    prev.current = progress.xp;
  }, [progress.xp]);
  const goal = Math.min(1, todayXp / DAILY_GOAL);
  const C = 2 * Math.PI * 9;
  const ring = (
    <svg viewBox="0 0 24 24" className="h-7 w-7 shrink-0 -rotate-90" aria-hidden>
      <circle cx="12" cy="12" r="9" fill="none" stroke="var(--rule-strong)" strokeWidth="3" />
      <circle cx="12" cy="12" r="9" fill="none" stroke={goal >= 1 ? 'var(--good)' : 'var(--accent)'} strokeWidth="3" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - goal)} style={{ transition: 'stroke-dashoffset 700ms ease' }} />
    </svg>
  );
  const title = `Level ${info.level} ${info.title}: ${info.into} of ${info.needed} XP to the next level. Today ${todayXp} of ${DAILY_GOAL} XP. ${streak.days}-day streak.`;
  if (collapsed)
    return (
      <div className="flex flex-col items-center gap-1 border-t border-rule py-2" title={title}>
        <span className="relative">
          {ring}
          <span className="absolute inset-0 flex items-center justify-center text-2xs font-bold tabular">{info.level}</span>
        </span>
      </div>
    );
  return (
    <div className="border-t border-rule px-3 py-2.5" title={title}>
      <div className="flex items-center gap-2">
        <span className="relative">
          {ring}
          <span className="absolute inset-0 flex items-center justify-center text-2xs font-bold tabular">{info.level}</span>
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between text-xs">
            <span className="font-semibold">{info.title}</span>
            <span className="text-ink-3 tabular">{info.into}/{info.needed}</span>
          </div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-3">
            <div className={cx('xp-fill h-full rounded-full', gain && 'gain')} style={{ width: `${(info.into / info.needed) * 100}%` }} onAnimationEnd={() => setGain(false)} />
          </div>
        </div>
        <StreakFlame count={streak.days} size={20} label="day streak" className={cx(!streak.activeToday && streak.days > 0 && 'opacity-70')} />
      </div>
      <p className="mt-1 text-2xs text-ink-3">{goal >= 1 ? `Daily goal reached · ${todayXp} XP today` : `${todayXp} of ${DAILY_GOAL} XP today`}</p>
    </div>
  );
}

/** Compact level and streak for the mobile header. */
export function ProgressPill() {
  const progress = useProgress((s) => s.progress);
  const info = levelOf(progress.xp);
  const streak = dayStreak(progress, localDay());
  return (
    <span className="flex items-center gap-2 text-xs" title={`Level ${info.level} ${info.title}, ${info.into} of ${info.needed} XP. ${streak.days}-day streak.`}>
      <span className="flex items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5 font-semibold tabular">
        Lv {info.level}
        <span className="h-1 w-8 overflow-hidden rounded-full bg-surface-3"><span className="xp-fill block h-full" style={{ width: `${(info.into / info.needed) * 100}%` }} /></span>
      </span>
      <StreakFlame count={streak.days} size={16} label="day streak" />
    </span>
  );
}
