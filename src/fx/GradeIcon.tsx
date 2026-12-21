import { BookOpen, Check, ChevronsRight, Star, X } from 'lucide-react';
import type { CoachGrade } from '@/domain/coach/coach';
import { cx } from '@/ui/primitives';

const BG: Record<CoachGrade, string> = {
  brilliant: 'bg-[#1fa5a0] text-white',
  great: 'bg-[#d9a520] text-white',
  best: 'bg-[#2c9a68] text-white',
  excellent: 'bg-[#53b083] text-white',
  good: 'bg-[#7fae95] text-white',
  book: 'bg-[#a88865] text-white',
  forced: 'bg-[#8a94a6] text-white',
  inaccuracy: 'bg-[#d8a72d] text-white',
  mistake: 'bg-[#e07a3e] text-white',
  blunder: 'bg-[#c9372f] text-white',
};

export function GradeIcon({ grade, className }: { grade: CoachGrade; className?: string }) {
  const inner = (() => {
    switch (grade) {
      case 'brilliant':
        return <span className="font-bold tracking-tighter">!!</span>;
      case 'great':
        return <span className="font-bold">!</span>;
      case 'best':
        return <Star className="h-[60%] w-[60%] fill-current" strokeWidth={0} />;
      case 'excellent':
      case 'good':
        return <Check className="h-[62%] w-[62%]" strokeWidth={3.5} />;
      case 'book':
        return <BookOpen className="h-[58%] w-[58%]" strokeWidth={2.5} />;
      case 'forced':
        return <ChevronsRight className="h-[62%] w-[62%]" strokeWidth={3} />;
      case 'inaccuracy':
        return <span className="font-bold tracking-tighter">?!</span>;
      case 'mistake':
        return <span className="font-bold">?</span>;
      case 'blunder':
        return <X className="h-[60%] w-[60%]" strokeWidth={4} />;
    }
  })();
  return <span className={cx('inline-flex aspect-square items-center justify-center rounded-full leading-none shadow-[0_1px_3px_rgba(0,0,0,.35)] ring-2 ring-white/90', BG[grade], className)}>{inner}</span>;
}
