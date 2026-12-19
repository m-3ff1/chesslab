import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Eye, Lightbulb } from 'lucide-react';
import { Board } from '@/board/Board';
import type { TrainingItemRecord } from '@/data/models';
import { applyUci, sideToMove, pvToSan, parseUci } from '@/domain/chess/position';
import { gradeAttempt, mastery, scheduleReason, type Grade } from '@/domain/srs/sm2';
import { winPercentFor } from '@/domain/eval/score';
import { getEngine } from '@/engine/pool';
import { Button, cx } from '@/ui/primitives';

let seq = 0;

/**
 * One spaced-repetition card: find the move. Repertoire cards accept the
 * moves stored in the repertoire. Mistake cards also accept any move that
 * Stockfish rates within 3% expected score of the stored best move.
 */
export function PositionDrill({ item, onDone }: { item: TrainingItemRecord; onDone: (grade: Grade, correct: boolean, ms: number) => void }) {
  const [fen, setFen] = useState(item.fen);
  const [last, setLast] = useState<string | null>(null);
  const [state, setState] = useState<'ask' | 'checking' | 'right' | 'wrong'>('ask');
  const [note, setNote] = useState<string | null>(null);
  const [hint, setHint] = useState(false);
  const start = useRef(Date.now());
  const result = useRef<{ grade: Grade; correct: boolean; ms: number } | null>(null);
  const solver = sideToMove(item.fen);

  useEffect(() => {
    setFen(item.fen);
    setLast(null);
    setState('ask');
    setNote(null);
    setHint(false);
    start.current = Date.now();
    result.current = null;
  }, [item]);

  const settle = (correct: boolean, text: string) => {
    const ms = Date.now() - start.current;
    result.current = { grade: gradeAttempt(correct, ms, hint), correct, ms };
    setState(correct ? 'right' : 'wrong');
    setNote(text);
  };

  const onMove = async (uci: string) => {
    if (state !== 'ask') return;
    const r = applyUci(item.fen, uci);
    if (!r) return;
    setFen(r.fen);
    setLast(uci);
    const best = item.answers[0]!;
    const bestSan = pvToSan(item.fen, [best], 1)[0] ?? best;
    if (item.answers.includes(uci)) {
      settle(true, item.kind === 'repertoire' && uci !== best ? `${r.move.san} is in your repertoire, though ${bestSan} is your main move.` : `${r.move.san} is correct.`);
      return;
    }
    if (item.kind === 'repertoire') {
      settle(false, `Your repertoire move here is ${bestSan}.`);
      return;
    }
    setState('checking');
    const [a, b] = await Promise.all([
      getEngine('analysis').analyze({ id: `drill${++seq}`, fen: r.fen, limits: { depth: 13 }, multipv: 1, priority: 'batch' }),
      getEngine('analysis').analyze({ id: `drill${++seq}`, fen: applyUci(item.fen, best)!.fen, limits: { depth: 13 }, multipv: 1, priority: 'batch' }),
    ]);
    const sa = a.status === 'complete' ? a.snapshot.lines[0]?.score : undefined;
    const sb = b.status === 'complete' ? b.snapshot.lines[0]?.score : undefined;
    if (sa && sb && winPercentFor(sb, solver) - winPercentFor(sa, solver) <= 3) settle(true, `${r.move.san} is as good as ${bestSan} according to Stockfish, so it counts.`);
    else settle(false, `${r.move.san} is not enough. The move was ${bestSan}${sa && sb ? ` (it keeps ${Math.round(winPercentFor(sb, solver))}% expected score against ${Math.round(winPercentFor(sa, solver))}%)` : ''}.`);
  };

  const reveal = () => {
    const best = item.answers[0]!;
    const r = applyUci(item.fen, best);
    if (r) {
      setFen(r.fen);
      setLast(best);
    }
    settle(false, `The move was ${pvToSan(item.fen, [best], 1)[0]}.`);
  };

  const hintShape = hint && state === 'ask' ? [{ orig: parseUci(item.answers[0]!)!.from, brush: 'green' as const }] : [];
  return (
    <div className="flex h-full min-h-0 flex-col lg:flex-row">
      <div className="flex flex-col items-center p-2 md:p-4 lg:w-[min(60%,calc(100vh-40px))] lg:shrink-0">
        <div className="w-full max-w-[min(100%,calc(100vh-130px))]">
          <Board fen={fen} orientation={solver === 'w' ? 'white' : 'black'} lastMove={last} interactive={state === 'ask' ? (solver === 'w' ? 'white' : 'black') : 'none'} onMove={(u) => void onMove(u)} autoShapes={hintShape} />
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-3 border-rule bg-surface px-4 py-4 lg:border-l">
        <p className="text-xs text-ink-3">{item.kind === 'repertoire' ? 'Repertoire' : item.kind === 'mistake' ? 'From your game' : item.kind === 'puzzle' ? 'Missed puzzle' : 'Endgame'} · mastery {Math.round(mastery(item.srs) * 100)}%</p>
        <p className="text-md font-semibold">{item.label}</p>
        <p className="text-sm text-ink-2">{state === 'ask' ? `${solver === 'w' ? 'White' : 'Black'} to play. ${item.kind === 'mistake' ? 'Find a better move than the one you played.' : 'Play your move.'}` : state === 'checking' ? 'Checking with Stockfish…' : ''}</p>
        {note && <p className={cx('font-serif text-[15px]', state === 'right' ? 'text-good' : 'text-blunder')}>{note}</p>}
        <p className="text-xs text-ink-3">Why now: {scheduleReason(item.srs, Date.now())}</p>
        {item.sourceGameId && (
          <Link to={`/review/${item.sourceGameId}`} className="text-xs text-accent hover:underline">Open the game this came from</Link>
        )}
        <div className="flex flex-wrap gap-2">
          {state === 'ask' && <Button size="sm" icon={<Lightbulb className="h-3.5 w-3.5" />} onClick={() => setHint(true)} disabled={hint}>Hint</Button>}
          {state === 'ask' && <Button size="sm" icon={<Eye className="h-3.5 w-3.5" />} onClick={reveal}>Show the move</Button>}
          {(state === 'right' || state === 'wrong') && (
            <Button size="sm" variant="primary" autoFocus onClick={() => result.current && onDone(result.current.grade, result.current.correct, result.current.ms)}>
              Next
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
