import type { PieceSymbol } from 'chess.js';
import { capturedPieces, materialBalance } from '@/domain/chess/position';
import { usePrefs } from '@/state/prefs';
import { pieceUrl } from './themes';

/** Pieces captured from `color`'s opponent, plus the material lead. */
export function CapturedBar({ fen, color, name }: { fen: string; color: 'w' | 'b'; name?: string }) {
  const set = usePrefs((s) => s.prefs.pieceSet);
  const cap = capturedPieces(fen);
  const taken: PieceSymbol[] = color === 'w' ? cap.b : cap.w;
  const bal = materialBalance(fen) * (color === 'w' ? 1 : -1);
  return (
    <div className="flex h-6 items-center gap-2 text-xs text-ink-2">
      {name && <span className="truncate font-medium text-ink">{name}</span>}
      <span className="flex items-center" aria-label={`Captured: ${taken.join(', ') || 'none'}`}>
        {taken.map((p, i) => (
          <img key={i} src={pieceUrl(set, color === 'w' ? 'b' : 'w', p)} alt="" className="-mr-1.5 h-4 w-4 opacity-80" />
        ))}
      </span>
      {bal > 0 && <span className="tabular">+{bal}</span>}
    </div>
  );
}
