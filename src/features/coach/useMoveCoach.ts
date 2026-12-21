import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getEngine } from '@/engine/pool';
import type { AnalysisOutcome } from '@/engine/client';
import { applyUci } from '@/domain/chess/position';
import { addToSession, EMPTY_SESSION, gradeMove, type CoachSession, type CoachVerdict, type EngineLine } from '@/domain/coach/coach';
import { isBookPosition, loadOpeningBook, type OpeningBook } from '@/domain/openings/openings';
import { Chess } from 'chess.js';
import { useProgress } from '@/state/progress';

/** Depth for live grading: fast enough to feel instant, deep enough to see tactics a few moves out. */
export const COACH_DEPTH = 13;

export interface GradedMove extends CoachVerdict {
  id: string;
  square: string;
  fenAfter: string;
  combo: number;
  xp: number;
}

interface Prepared {
  id: string;
  settled: boolean;
  claimed: boolean;
  promise: Promise<EngineLine[]>;
}

let seq = 0;
let bookPromise: Promise<OpeningBook | null> | null = null;
const book = () => (bookPromise ??= loadOpeningBook().catch(() => null));

function linesOf(out: AnalysisOutcome): EngineLine[] {
  if (out.status !== 'complete') return [];
  return out.snapshot.lines.filter((l) => l.score && l.pv.length).map((l) => ({ score: l.score!, pv: l.pv }));
}

function terminalLine(fen: string): EngineLine | null {
  const c = new Chess(fen);
  if (c.isCheckmate()) return { score: { kind: 'mate', moves: 0, winner: c.turn() === 'w' ? 'b' : 'w' }, pv: [] };
  if (c.isDraw()) return { score: { kind: 'cp', cp: 0 }, pv: [] };
  return null;
}

/**
 * Grades the user's moves as they are played. The position before each
 * user move is analysed ahead of time (two lines, so "great" can be
 * detected); the position after is analysed when the move lands.
 * Results for a position the user has moved away from are discarded.
 */
export function useMoveCoach(enabled: boolean) {
  const [latest, setLatest] = useState<GradedMove | null>(null);
  const [pending, setPending] = useState(false);
  const [session, setSession] = useState<CoachSession>(EMPTY_SESSION);
  const prepared = useRef(new Map<string, Prepared>());
  const generation = useRef(0);
  const sessionRef = useRef(session);
  sessionRef.current = session;

  useEffect(() => {
    if (enabled) void book();
  }, [enabled]);

  const analyse = useCallback((fen: string, multipv: number, id = `coach${++seq}`) => {
    return getEngine('coach').analyze({ id, fen, limits: { depth: COACH_DEPTH }, multipv, priority: 'batch' }).then(linesOf);
  }, []);

  const start = useCallback(
    (fen: string): Prepared => {
      const id = `coach${++seq}`;
      const entry: Prepared = { id, settled: false, claimed: false, promise: analyse(fen, 2, id) };
      void entry.promise.then(() => (entry.settled = true));
      if (prepared.current.size > 40) prepared.current.clear();
      prepared.current.set(fen, entry);
      return entry;
    },
    [analyse],
  );

  /**
   * Start analysing a position the user is about to move from. Only the
   * newest unclaimed preparation is kept, so browsing quickly through a game
   * doesn't pile up engine work.
   */
  const prepare = useCallback(
    (fen: string) => {
      if (!enabled || prepared.current.has(fen) || terminalLine(fen)) return;
      for (const [k, e] of prepared.current) {
        if (!e.settled && !e.claimed) {
          getEngine('coach').cancel(e.id);
          prepared.current.delete(k);
        }
      }
      start(fen);
    },
    [enabled, start],
  );

  const grade = useCallback(
    async (fenBefore: string, uci: string): Promise<GradedMove | null> => {
      if (!enabled) return null;
      const after = applyUci(fenBefore, uci);
      if (!after) return null;
      const gen = ++generation.current;
      setPending(true);
      const entry = prepared.current.get(fenBefore) ?? start(fenBefore);
      entry.claimed = true;
      const term = terminalLine(after.fen);
      const [first, afterLines, b] = await Promise.all([entry.promise, term ? Promise.resolve([term]) : analyse(after.fen, 1), book()]);
      const before = first.length ? first : await analyse(fenBefore, 2);
      if (gen !== generation.current) return null;
      setPending(false);
      if (!before.length || !afterLines.length) return null;
      const v = gradeMove({ fenBefore, playedUci: uci, before, after: afterLines[0]!, isBook: b ? isBookPosition(b, after.fen) : false });
      if (!v) return null;
      const s = addToSession(sessionRef.current, v);
      setSession(s);
      const xp = useProgress.getState().award({ kind: 'move', grade: v.grade });
      useProgress.getState().combo(s.combo);
      const g: GradedMove = { ...v, id: `g${seq}`, square: uci.slice(2, 4), fenAfter: after.fen, combo: s.combo, xp };
      setLatest(g);
      return g;
    },
    [enabled, analyse, start],
  );

  const reset = useCallback(() => {
    generation.current++;
    prepared.current.clear();
    getEngine('coach').cancelAll();
    setLatest(null);
    setPending(false);
    setSession(EMPTY_SESSION);
  }, []);

  /** Forget the badge without ending the session (e.g. after a takeback). */
  const clearLatest = useCallback(() => {
    generation.current++;
    setLatest(null);
    setPending(false);
  }, []);

  return useMemo(() => ({ latest, pending, session, prepare, grade, reset, clearLatest }), [latest, pending, session, prepare, grade, reset, clearLatest]);
}
