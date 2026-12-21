import { useEffect } from 'react';
import { useProgress } from '@/state/progress';
import { titleFor } from '@/domain/progress/xp';

const TITLE_LEVELS = [5, 10, 15, 20, 30];
import { emitFx } from './bus';
import { Button } from '@/ui/primitives';
import { usePrefs } from '@/state/prefs';

/** Full-screen celebration when a new level is reached. */
export function LevelUp() {
  const levelUp = useProgress((s) => s.levelUp);
  const dismiss = useProgress((s) => s.dismissLevelUp);
  const effects = usePrefs((s) => s.prefs.effects);
  useEffect(() => {
    if (!levelUp) return;
    const x = window.innerWidth / 2;
    const y = window.innerHeight / 2;
    emitFx({ type: 'burst', preset: 'levelup', x, y }, { type: 'flash', tone: 'gold' });
    const t1 = setTimeout(() => emitFx({ type: 'burst', preset: 'solveBig', x: x - 220, y: y + 60, scale: 0.8 }), 350);
    const t2 = setTimeout(() => emitFx({ type: 'burst', preset: 'solveBig', x: x + 220, y: y + 60, scale: 0.8 }), 600);
    const t3 = setTimeout(dismiss, 6000);
    return () => [t1, t2, t3].forEach(clearTimeout);
  }, [levelUp, dismiss]);
  if (!levelUp || effects === 'off') return null;
  const newTitle = titleFor(levelUp.to) !== titleFor(levelUp.from);
  const nextTitleAt = TITLE_LEVELS.find((l) => l > levelUp.to);
  return (
    <div className="fixed inset-0 z-[55] flex items-center justify-center bg-black/25 p-4" role="dialog" aria-label={`Level ${levelUp.to} reached`} onClick={dismiss}>
      <div className="levelup-card relative flex w-[min(340px,100%)] flex-col items-center gap-2 rounded-md border border-rule-strong bg-surface px-6 pt-8 pb-5 text-center shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="relative h-28 w-28">
          <svg viewBox="0 0 100 100" className="levelup-ring absolute inset-0" aria-hidden>
            {Array.from({ length: 12 }, (_, i) => (
              <rect key={i} x="48.5" y="2" width="3" height="12" rx="1.5" fill={i % 2 ? '#ffd75e' : '#6d93ff'} transform={`rotate(${i * 30} 50 50)`} />
            ))}
          </svg>
          <div className="absolute inset-5 flex flex-col items-center justify-center rounded-full bg-gradient-to-br from-[#ffd75e] to-[#f59e0b] text-[#3b2600] shadow-inner">
            <span className="text-2xs font-semibold">Level</span>
            <span className="text-4xl leading-none font-black tabular">{levelUp.to}</span>
          </div>
        </div>
        <p className="text-lg font-bold">Level up!</p>
        <p className="text-sm text-ink-2">{newTitle ? `New title: you are now a ${titleFor(levelUp.to)}.` : nextTitleAt ? `${titleFor(nextTitleAt)} title at level ${nextTitleAt}.` : 'The highest title. Keep climbing.'}</p>
        <Button variant="primary" className="mt-2" onClick={dismiss} autoFocus>
          Continue
        </Button>
      </div>
    </div>
  );
}
