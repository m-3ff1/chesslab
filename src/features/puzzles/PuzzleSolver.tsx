import { useCallback, useEffect, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { Bookmark, Eye, Lightbulb, RotateCcw, ExternalLink } from 'lucide-react';
import { Board } from '@/board/Board';
import { sideToMove, applyUci, parseUci } from '@/domain/chess/position';
import { winPercentFor } from '@/domain/eval/score';
import { getEngine } from '@/engine/pool';
import type { PuzzleRecord } from '@/data/models';
import { Button, IconButton, cx } from '@/ui/primitives';
import { themeLabel } from '@/services/puzzles';
import { db } from '@/data/db';
import { applyEffects } from '@/data/effects';
import { emitFx, centerOf, squareCenter } from '@/fx/bus';
import { useProgress } from '@/state/progress';
import { puzzleStars, puzzleXpParts, type PuzzleXpParts } from '@/domain/progress/xp';

export interface SolveResult {
  success: boolean;
  timeMs: number;
  hintUsed: boolean;
  alternative: boolean;
  /** Reward details, for layouts that show their own celebration. */
  xp: number;
  parts: PuzzleXpParts;
  /** Clean solves in a row including this one (0 after a miss or hint). */
  run: number;
  stars: 1 | 2 | 3 | 0;
  /** Square of the last move played, where celebrations start. */
  square: string | null;
}

type Phase = 'solving' | 'checking' | 'wrong' | 'solved' | 'shown';

let seq = 0;
const sameMove = (a: string, b: string) => a === b || (a.length === 4 && b.length === 5 && b.startsWith(a) && b[4] === 'q');

export interface PuzzleSolveOptions {
  puzzle: PuzzleRecord;
  onResult: (r: SolveResult) => void;
  /** Today's daily puzzle earns bonus XP. */
  daily?: boolean;
  /** Clean solves in a row before this puzzle (streak, timed and feed modes); scales the celebration and XP. */
  streak?: number;
  /** Skip the built-in celebration; the caller shows its own from the result. */
  quiet?: boolean;
}

/**
 * The puzzle rules, shared by every layout. The first wrong move counts as a
 * failure (reported once); the user can keep trying or view the solution
 * afterwards. A different move is accepted when it mates, or when Stockfish
 * confirms it keeps a winning position (≥ 90% expected score) — see docs/METRICS.md.
 */
export function usePuzzleSolve({ puzzle, onResult, daily = false, streak = 0, quiet = false }: PuzzleSolveOptions) {
  const solver = sideToMove(puzzle.fen);
  const [fen, setFen] = useState(puzzle.fen);
  const [last, setLast] = useState<string | null>(puzzle.lastMove);
  const [step, setStep] = useState(0);
  const [phase, setPhase] = useState<Phase>('solving');
  const [hint, setHint] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const reported = useRef(false);
  const started = useRef(Date.now());
  const [bookmarked, setBookmarked] = useState(Boolean(puzzle.bookmarked));
  const boardEl = useRef<HTMLDivElement | null>(null);
  const [shake, setShake] = useState(0);
  const orientation: 'white' | 'black' = solver === 'w' ? 'white' : 'black';

  useEffect(() => {
    setFen(puzzle.fen);
    setLast(puzzle.lastMove);
    setStep(0);
    setPhase('solving');
    setHint(false);
    setMessage(null);
    reported.current = false;
    started.current = Date.now();
    setBookmarked(Boolean(puzzle.bookmarked));
  }, [puzzle]);

  const lastSquare = useRef<string | null>(null);
  const report = useCallback(
    (success: boolean, alternative = false) => {
      if (reported.current) return;
      reported.current = true;
      const timeMs = Date.now() - started.current;
      const run = success && !hint ? streak + 1 : 0;
      const event = { kind: 'puzzle' as const, success, hintUsed: hint, daily, streak: run };
      const xp = useProgress.getState().award(event);
      const stars = success ? puzzleStars(timeMs, hint) : 0;
      onResult({ success, timeMs, hintUsed: hint, alternative, xp, parts: puzzleXpParts(event), run, stars, square: lastSquare.current });
      if (quiet) return;
      const c = centerOf(boardEl.current);
      if (success) {
        const big = daily || run >= 5;
        emitFx(
          { type: 'burst', preset: big ? 'solveBig' : 'solve', x: c.x, y: c.y, scale: 1 + Math.min(0.6, run * 0.04) },
          { type: 'sound', name: 'solve' },
          { type: 'flash', tone: 'good' },
          { type: 'label', text: daily ? 'Daily puzzle solved!' : hint ? 'Solved' : timeMs < 10_000 ? 'Lightning fast!' : 'Solved!', x: c.x, y: c.y - 30, tone: daily ? 'gold' : 'good', size: 'lg' },
        );
        if (run >= 2) emitFx({ type: 'burst', preset: 'streak', x: c.x, y: c.y + 40, scale: 1 + run / 12 }, { type: 'label', text: `${run} in a row`, x: c.x, y: c.y + 80, tone: 'ember', size: 'md' }, { type: 'sound', name: 'streak', level: run });
      }
      if (xp > 0) emitFx({ type: 'label', text: `+${xp} XP`, x: c.x, y: c.y + (success ? 30 : 0), tone: 'accent', size: 'md' });
    },
    [hint, onResult, daily, streak, quiet],
  );

  const play = (uci: string, f: string) => {
    const r = applyUci(f, uci);
    if (!r) return f;
    setFen(r.fen);
    setLast(uci);
    lastSquare.current = uci.slice(2, 4);
    return r.fen;
  };

  const onMove = async (uci: string) => {
    if (phase !== 'solving' && phase !== 'wrong') return;
    const expected = puzzle.solution[step];
    if (!expected) return;
    if (sameMove(uci, expected)) {
      const f1 = play(expected, fen);
      if (step + 1 < puzzle.solution.length) {
        const at = squareCenter(boardEl.current, expected.slice(2, 4), orientation);
        emitFx({ type: 'burst', preset: 'good', x: at.x, y: at.y }, { type: 'sound', name: 'correct' });
      }
      setPhase('solving');
      setMessage(null);
      setHint(false);
      const nextStep = step + 1;
      if (nextStep >= puzzle.solution.length) {
        setPhase('solved');
        setStep(nextStep);
        report(true);
        return;
      }
      const reply = puzzle.solution[nextStep]!;
      setTimeout(() => {
        play(reply, f1);
        setStep(nextStep + 1);
      }, 320);
      setStep(nextStep);
      return;
    }
    // Alternative move: checkmate is always accepted.
    const alt = applyUci(fen, uci);
    if (!alt) return;
    if (new Chess(alt.fen).isCheckmate()) {
      play(uci, fen);
      setPhase('solved');
      setMessage('Checkmate — a different mate from the stored solution, which also counts.');
      report(true, true);
      return;
    }
    setPhase('checking');
    setMessage('Checking your move with Stockfish…');
    const out = await getEngine('analysis').analyze({ id: `pz${++seq}`, fen: alt.fen, limits: { depth: 14 }, multipv: 1, priority: 'interactive' });
    const score = out.status === 'complete' ? out.snapshot.lines[0]?.score : undefined;
    const ok = score ? winPercentFor(score, solver) >= 90 : false;
    if (ok && step === 0) {
      play(uci, fen);
      setPhase('solved');
      setMessage('A different winning move. Stockfish confirms it keeps a decisive advantage, so it counts as solved.');
      report(true, true);
      return;
    }
    setPhase('wrong');
    setShake((n) => n + 1);
    emitFx({ type: 'sound', name: 'wrong' }, { type: 'flash', tone: 'bad' });
    setMessage(out.status !== 'complete' ? 'That is not the stored solution, and the engine could not check it.' : ok ? 'That also keeps an advantage, but it is not the line this puzzle is testing. Try again.' : 'That is not the solution. Try again or view the answer.');
    report(false);
  };

  const showSolution = () => {
    report(false);
    setPhase('shown');
    let f = fen;
    puzzle.solution.slice(step).forEach((u, i) => {
      setTimeout(() => {
        const r = applyUci(f, u);
        if (r) {
          f = r.fen;
          setFen(r.fen);
          setLast(u);
        }
      }, 450 * (i + 1));
    });
    setStep(puzzle.solution.length);
  };

  const retry = () => {
    setFen(puzzle.fen);
    setLast(puzzle.lastMove);
    setStep(0);
    setPhase('solving');
    setMessage(null);
  };

  const expected = puzzle.solution[step];
  const hintShape = hint && expected && phase !== 'solved' && phase !== 'shown' ? [{ orig: parseUci(expected)!.from, brush: 'green' as const }] : [];
  const done = phase === 'solved' || phase === 'shown';

  return { solver, orientation, fen, last, phase, step, hint, setHint, message, onMove, showSolution, retry, hintShape, done, shake, boardEl, bookmarked, setBookmarked };
}

export function PuzzleSolver({
  puzzle,
  onResult,
  onNext,
  showMeta = true,
  headline,
  daily = false,
  streak = 0,
}: {
  puzzle: PuzzleRecord;
  onResult: (r: SolveResult) => void;
  onNext?: () => void;
  showMeta?: boolean;
  headline?: string;
  daily?: boolean;
  streak?: number;
}) {
  const { solver, orientation, fen, last, phase, hint, setHint, message, onMove, showSolution, retry, hintShape, done, shake, boardEl, bookmarked, setBookmarked } = usePuzzleSolve({ puzzle, onResult, daily, streak });
  return (
    <div className="flex h-full min-h-0 flex-col lg:flex-row">
      <div className="flex flex-col items-center p-2 md:p-4 lg:w-[min(60%,calc(100vh-40px))] lg:shrink-0">
        <div className="w-full max-w-[min(100%,calc(100vh-110px))]">
          <Board fen={fen} orientation={orientation} shake={shake} onElement={(el) => (boardEl.current = el)} lastMove={last} interactive={done || phase === 'checking' || sideToMove(fen) !== solver ? 'none' : solver === 'w' ? 'white' : 'black'} onMove={(u) => void onMove(u)} autoShapes={hintShape} />
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-3 border-rule bg-surface px-4 py-4 lg:border-l">
        {headline && <p className="text-xs text-ink-3">{headline}</p>}
        <p key={phase} className={cx('text-md font-semibold', phase === 'solved' && 'coach-verdict text-lg text-good', phase === 'wrong' && 'coach-verdict', (phase === 'wrong' || phase === 'shown') && 'text-blunder')}>
          {phase === 'solved' ? 'Solved' : phase === 'shown' ? 'Solution shown' : phase === 'wrong' ? 'Not quite' : phase === 'checking' ? 'Checking…' : `${solver === 'w' ? 'White' : 'Black'} to play`}
        </p>
        {message && <p className="text-sm text-ink-2">{message}</p>}
        {!done && phase !== 'checking' && <p className="text-sm text-ink-2">Find the best move{puzzle.solution.length > 1 ? ` — the line is ${Math.ceil(puzzle.solution.length / 2)} moves long` : ''}.</p>}
        <div className="flex flex-wrap gap-2">
          {!done && <Button size="sm" icon={<Lightbulb className="h-3.5 w-3.5" />} onClick={() => setHint(true)} disabled={hint}>Hint</Button>}
          {!done && <Button size="sm" icon={<Eye className="h-3.5 w-3.5" />} onClick={showSolution}>View solution</Button>}
          {phase === 'wrong' && <Button size="sm" icon={<RotateCcw className="h-3.5 w-3.5" />} onClick={retry}>Start over</Button>}
          {done && onNext && <Button size="sm" variant="primary" onClick={onNext}>Next puzzle</Button>}
          <IconButton
            size="sm"
            label={bookmarked ? 'Remove bookmark' : 'Bookmark this puzzle'}
            onClick={async () => {
              const v = bookmarked ? 0 : 1;
              setBookmarked(Boolean(v));
              await applyEffects([{ kind: 'update', table: 'puzzles', key: puzzle.id, changes: { bookmarked: v } }]);
              void db;
            }}
          >
            <Bookmark className={cx('h-4 w-4', bookmarked && 'fill-current text-accent')} />
          </IconButton>
        </div>
        {showMeta && (
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 border-t border-rule pt-3 text-sm">
            {puzzle.source !== 'personal' && <><dt className="text-ink-3">Puzzle rating</dt><dd className="tabular">{done ? puzzle.rating : 'shown after solving'}</dd></>}
            <dt className="text-ink-3">Themes</dt>
            <dd>{done ? puzzle.themes.map(themeLabel).join(', ') : 'shown after solving'}</dd>
            <dt className="text-ink-3">Source</dt>
            <dd>
              {puzzle.source === 'personal' ? (
                'From one of your reviewed games'
              ) : (
                <a href={`https://lichess.org/training/${puzzle.id.replace(/^li_/, '')}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-accent hover:underline">
                  Lichess puzzle {puzzle.id.replace(/^li_/, '')} <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </dd>
          </dl>
        )}
      </div>
    </div>
  );
}
