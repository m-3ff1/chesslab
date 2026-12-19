import { ChevronFirst, ChevronLast, ChevronLeft, ChevronRight, FlipVertical2 } from 'lucide-react';
import { IconButton } from '@/ui/primitives';
import type { ReactNode } from 'react';

export function NavControls({ onFirst, onPrev, onNext, onLast, onFlip, children }: { onFirst: () => void; onPrev: () => void; onNext: () => void; onLast: () => void; onFlip?: () => void; children?: ReactNode }) {
  return (
    <div className="flex items-center gap-0.5">
      <IconButton label="First move (Home)" onClick={onFirst}><ChevronFirst className="h-4 w-4" /></IconButton>
      <IconButton label="Previous move (←)" onClick={onPrev}><ChevronLeft className="h-5 w-5" /></IconButton>
      <IconButton label="Next move (→)" onClick={onNext}><ChevronRight className="h-5 w-5" /></IconButton>
      <IconButton label="Last move (End)" onClick={onLast}><ChevronLast className="h-4 w-4" /></IconButton>
      {onFlip && <IconButton label="Flip board (F)" onClick={onFlip}><FlipVertical2 className="h-4 w-4" /></IconButton>}
      {children}
    </div>
  );
}
