import { useEffect, useRef, useState } from 'react';
import { cx } from '@/ui/primitives';

/** Colour tiers: the flame gets hotter as the streak grows. */
export function flameTier(n: number): { outer: string; mid: string; core: string; name: string } {
  if (n >= 25) return { outer: '#8b5cf6', mid: '#c084fc', core: '#f5e8ff', name: 'violet' };
  if (n >= 15) return { outer: '#2563eb', mid: '#60a5fa', core: '#e0f2ff', name: 'blue' };
  if (n >= 8) return { outer: '#ef4444', mid: '#fb923c', core: '#fff7cc', name: 'red' };
  return { outer: '#f97316', mid: '#fbbf24', core: '#fff3c4', name: 'orange' };
}

export function StreakFlame({ count, size = 28, className, label = 'streak' }: { count: number; size?: number; className?: string; label?: string }) {
  const [bump, setBump] = useState(false);
  const prev = useRef(count);
  useEffect(() => {
    if (count > prev.current) setBump(true);
    prev.current = count;
  }, [count]);
  const t = flameTier(count);
  const out = count === 0;
  const grow = out ? 0.75 : Math.min(1.35, 0.9 + count * 0.02);
  return (
    <span className={cx('inline-flex items-center gap-1.5', className)} aria-label={`${count} ${label}`}>
      <span className={cx('flame', out && 'is-out opacity-40 grayscale', bump && 'bump')} onAnimationEnd={() => setBump(false)} style={{ width: size, height: size }}>
        <svg viewBox="0 0 32 32" width={size} height={size} style={{ transform: `scale(${grow})`, transformOrigin: '50% 90%' }} aria-hidden>
          <defs>
            <filter id="flame-glow" x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="1.4" />
            </filter>
          </defs>
          {!out && <ellipse cx="16" cy="24" rx="9" ry="7" fill={t.outer} opacity="0.35" filter="url(#flame-glow)" />}
          <path className="f-outer" d="M16 2c1 5 8 8 8 17a8 8 0 0 1-16 0c0-4 2-7 4-9 0 3 1 5 3 6-1-5 0-10 1-14z" fill={t.outer} />
          <path className="f-mid" d="M16 10c.6 3 5 5.4 5 10.5a5 5 0 0 1-10 0c0-2.5 1.3-4.3 2.6-5.4 0 1.8.7 3 1.8 3.6-.4-3.2.1-6.3.6-8.7z" fill={t.mid} />
          <path className="f-core" d="M16 17c.3 1.6 2.7 2.8 2.7 5.4a2.7 2.7 0 0 1-5.4 0c0-1.6 1.1-2.6 1.9-3.2.2 1 .4 1.4.8 1.6-.2-1.4-.2-2.6 0-3.8z" fill={t.core} />
        </svg>
      </span>
      <span className={cx('streak-count text-md font-bold', bump && 'bump')} style={{ color: out ? undefined : t.outer }}>
        {count}
      </span>
    </span>
  );
}
