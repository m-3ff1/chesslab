import { useEffect, useRef, useState } from 'react';
import { getEngine } from '@/engine/pool';
import type { AnalysisSnapshot, EngineStatus } from '@/engine/types';
import { analysisCache, cacheKey } from '@/engine/cache';
import { Chess } from 'chess.js';

let seq = 0;

export interface EngineView {
  snapshot: AnalysisSnapshot | null;
  status: EngineStatus;
  searching: boolean;
  terminal: string | null;
}

/**
 * Continuous analysis of the current position. Each position change creates
 * a new request id; updates carrying any other id are discarded, so a slow
 * result for an old position can never overwrite the current one.
 */
export function useEngineAnalysis(fen: string, opts: { enabled: boolean; multipv: number; depth: number }): EngineView {
  const [snapshot, setSnapshot] = useState<AnalysisSnapshot | null>(null);
  const [status, setStatus] = useState<EngineStatus>({ state: 'idle' });
  const [searching, setSearching] = useState(false);
  const latest = useRef<string>('');
  const terminal = terminalReason(fen);

  useEffect(() => getEngine('analysis').subscribe(setStatus), []);

  useEffect(() => {
    const engine = getEngine('analysis');
    if (!opts.enabled || terminal) {
      latest.current = '';
      engine.cancelAll();
      setSnapshot(null);
      setSearching(false);
      return;
    }
    const id = `a${++seq}`;
    latest.current = id;
    const limits = { depth: opts.depth };
    const cached = analysisCache.get(cacheKey(fen, engine.engineName, opts.multipv, limits));
    if (cached) {
      setSnapshot({ ...cached, requestId: id });
      setSearching(false);
      return;
    }
    setSnapshot(null);
    setSearching(true);
    void engine
      .analyze({ id, fen, limits, multipv: opts.multipv, priority: 'interactive' }, (s) => {
        if (s.requestId === latest.current) setSnapshot(s);
      })
      .then((out) => {
        if (latest.current !== id) return;
        setSearching(false);
        if (out.status === 'complete') {
          setSnapshot(out.snapshot);
          analysisCache.set(cacheKey(fen, out.snapshot.engineName, opts.multipv, limits), out.snapshot);
        }
      });
    return () => {
      if (latest.current === id) engine.cancel(id);
    };
  }, [fen, opts.enabled, opts.multipv, opts.depth, terminal]);

  return { snapshot, status, searching, terminal };
}

function terminalReason(fen: string): string | null {
  try {
    const c = new Chess(fen);
    if (c.isCheckmate()) return 'Checkmate';
    if (c.isStalemate()) return 'Stalemate';
    if (c.isInsufficientMaterial()) return 'Insufficient material';
    return null;
  } catch {
    return 'Invalid position';
  }
}
