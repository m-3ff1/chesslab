import { pvToSan, sideToMove } from '@/domain/chess/position';
import { formatScore } from '@/domain/eval/score';
import type { EngineView } from './useEngineAnalysis';
import { cx } from '@/ui/primitives';
import { Loader2 } from 'lucide-react';

export function EngineLines({ view, fen, onPlayLine, maxPlies = 12 }: { view: EngineView; fen: string; onPlayLine?: (pv: string[]) => void; maxPlies?: number }) {
  const { snapshot, status, searching, terminal } = view;
  if (terminal) return <div className="px-3 py-2 text-sm text-ink-2">{terminal}. No moves to analyse.</div>;
  if (status.state === 'failed') return <div className="px-3 py-2 text-sm text-blunder">The engine could not start: {status.error}</div>;
  const moveNo = Number(fen.split(' ')[5] ?? '1');
  const blackFirst = sideToMove(fen) === 'b';
  return (
    <div>
      <div className="flex items-center justify-between px-3 py-1.5 text-xs text-ink-3">
        <span className="flex items-center gap-1.5">
          {searching && <Loader2 className="h-3 w-3 animate-spin" aria-hidden />}
          {status.state === 'loading' ? 'Loading Stockfish…' : snapshot ? `${snapshot.engineName} · depth ${snapshot.depth}` : searching ? 'Searching…' : 'Idle'}
        </span>
        <span className="tabular">
          {snapshot?.nps ? `${Math.round(snapshot.nps / 1000)} kN/s` : ''}
          {snapshot && (snapshot.complete ? ' · final' : ' · provisional')}
        </span>
      </div>
      <ol className="border-t border-rule">
        {(snapshot?.lines ?? []).map((l) => {
          const sans = pvToSan(fen, l.pv, maxPlies);
          return (
            <li key={l.multipv} className="border-b border-rule">
              <button type="button" onClick={() => onPlayLine?.(l.pv)} className="flex w-full items-baseline gap-2 px-3 py-1.5 text-left hover:bg-surface-2" title="Add this line to the move tree">
                <span className={cx('w-12 shrink-0 text-right text-sm font-semibold tabular', l.score.kind === 'mate' && 'text-accent')}>{formatScore(l.score)}</span>
                <span className="notation min-w-0 truncate text-sm">
                  {sans.map((s, i) => {
                    const ply = i + (blackFirst ? 1 : 0);
                    const num = moveNo + Math.floor(ply / 2);
                    const label = ply % 2 === 0 ? `${num}. ` : i === 0 ? `${num}… ` : '';
                    return (
                      <span key={i}>
                        <span className="text-ink-3">{label}</span>
                        {s}{' '}
                      </span>
                    );
                  })}
                </span>
              </button>
            </li>
          );
        })}
        {!snapshot && <li className="px-3 py-2 text-sm text-ink-3">{status.state === 'loading' ? 'Loading the engine (1.8 MB, cached after the first time)…' : 'Waiting for the first result…'}</li>}
      </ol>
    </div>
  );
}
