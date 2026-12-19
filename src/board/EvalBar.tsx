import type { Score } from '@/domain/eval/score';
import { evalBarPercent, formatScore } from '@/domain/eval/score';

export function EvalBar({ score, orientation, provisional }: { score: Score | null; orientation: 'white' | 'black'; provisional?: boolean }) {
  const white = evalBarPercent(score);
  const pct = orientation === 'white' ? white : 100 - white;
  const label = formatScore(score);
  const whiteOnBottom = orientation === 'white';
  return (
    <div className="relative w-4 shrink-0 self-stretch overflow-hidden rounded-[2px] border border-rule-strong" style={{ background: whiteOnBottom ? 'var(--eval-black)' : 'var(--eval-white)' }} role="meter" aria-label={`Evaluation ${label}${provisional ? ', still searching' : ''}`} aria-valuenow={Math.round(white)} aria-valuemin={0} aria-valuemax={100}>
      <div className="absolute inset-x-0 bottom-0 transition-[height] duration-300" style={{ height: `${pct}%`, background: whiteOnBottom ? 'var(--eval-white)' : 'var(--eval-black)' }} />
      <div className="absolute inset-x-0 top-1/2 h-px bg-[color:var(--rule-strong)] opacity-70" />
      <div className={`absolute inset-x-0 text-center text-[9px] leading-none font-semibold tabular [writing-mode:vertical-rl] rotate-180 ${white >= 50 === whiteOnBottom ? 'bottom-1 text-[color:var(--eval-black)]' : 'top-1 text-[color:var(--eval-white)]'}`}>
        {score ? label.replace('+', '') : ''}
      </div>
    </div>
  );
}
