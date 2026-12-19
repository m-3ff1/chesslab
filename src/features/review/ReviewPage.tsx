import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, Link, useSearchParams } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { Dumbbell, Microscope, RefreshCw, Lightbulb } from 'lucide-react';
import { db } from '@/data/db';
import { Board } from '@/board/Board';
import { EvalBar } from '@/board/EvalBar';
import { MoveList, type MoveMark } from '@/board/MoveList';
import { NavControls } from '@/board/NavControls';
import { EvalGraph, type EvalPoint } from '@/board/EvalGraph';
import { useTree } from '@/board/useTree';
import { useBoardKeys, useDocumentTitle } from '@/app/hooks';
import { parseSinglePgn } from '@/domain/pgn/parse';
import { mainlineFrom, ROOT } from '@/domain/tree/moveTree';
import { formatScore } from '@/domain/eval/score';
import { CLASS_LABEL, CLASS_SYMBOL, CLASS_THRESHOLDS, type MoveClass } from '@/domain/eval/accuracy';
import { pvToSan } from '@/domain/chess/position';
import { useReviewQueue } from '@/services/review';
import { createExercisesForGame } from '@/services/exercises';
import { Button, EmptyState, Loading, Progress, Tabs, cx, ErrorNote } from '@/ui/primitives';
import { toast } from '@/state/toast';
import type { MoveReview } from '@/data/models';

const TONE: Partial<Record<MoveClass, MoveMark['tone']>> = { inaccuracy: 'inaccuracy', mistake: 'mistake', blunder: 'blunder' };
const CLASS_COLOR: Record<MoveClass, string> = {
  book: 'text-book', forced: 'text-ink-2', best: 'text-good', excellent: 'text-good', good: 'text-ink', inaccuracy: 'text-inaccuracy', mistake: 'text-mistake', blunder: 'text-blunder',
};

export function ReviewPage() {
  const { gameId = '' } = useParams();
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const game = useLiveQuery(() => db.games.get(gameId), [gameId]);
  const review = useLiveQuery(() => db.reviews.get(gameId), [gameId]);
  const queue = useReviewQueue();
  const t = useTree();
  const [orientation, setOrientation] = useState<'white' | 'black'>('white');
  const [showBest, setShowBest] = useState(false);
  useDocumentTitle(game ? `Review: ${game.white} – ${game.black}` : 'Game review');

  useEffect(() => {
    if (!game) return;
    const r = parseSinglePgn(game.pgn);
    if (r.ok) {
      const ply = Number(search.get('ply') ?? 'NaN');
      const ids = mainlineFrom(r.game.tree);
      t.load(r.game.tree, Number.isFinite(ply) ? (ids[ply] ?? ROOT) : ROOT);
    }
    if (game.userColor === 'b') setOrientation('black');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game?.id, search]);

  const line = useMemo(() => mainlineFrom(t.tree), [t.tree]);
  const byNode = useMemo(() => {
    const m = new Map<string, MoveReview>();
    if (review) line.slice(1).forEach((id, i) => review.moves[i] && m.set(id, review.moves[i]!));
    return m;
  }, [review, line]);
  const marks = useMemo(() => {
    const out: Record<string, MoveMark> = {};
    for (const [id, mv] of byNode) {
      const tone = TONE[mv.classification];
      if (tone) out[id] = { symbol: CLASS_SYMBOL[mv.classification]!, tone };
    }
    return out;
  }, [byNode]);

  useEffect(() => setShowBest(false), [t.cursor]);
  useBoardKeys({ prev: () => t.dispatch({ type: 'prev' }), next: () => t.dispatch({ type: 'next' }), first: () => t.dispatch({ type: 'first' }), last: () => t.dispatch({ type: 'last' }), flip: () => setOrientation((o) => (o === 'white' ? 'black' : 'white')) });

  if (game === undefined) return <div className="px-6"><Loading /></div>;
  if (game === null) return <div className="px-6"><EmptyState title="Game not found" body="It may have been deleted." action={<Button onClick={() => navigate('/library')}>Go to the library</Button>} /></div>;

  const reviewing = queue.current?.gameId === gameId;
  if (!review) {
    return (
      <div className="mx-auto max-w-2xl px-6 py-8">
        <h1 className="text-lg font-semibold">{game.white} – {game.black}</h1>
        <p className="text-sm text-ink-2">{game.event} {game.date}</p>
        <div className="mt-6">
          {reviewing ? (
            <Progress value={queue.current!.done / queue.current!.total} label={`Analysing position ${queue.current!.done} of ${queue.current!.total}`} />
          ) : game.analysis === 'queued' ? (
            <p className="text-sm text-ink-2">Waiting in the review queue…</p>
          ) : (
            <EmptyState
              title="This game has not been reviewed yet"
              body="Stockfish analyses every position locally. A 40-move game takes roughly half a minute to two minutes at the standard setting."
              action={<><Button variant="primary" onClick={() => queue.enqueue([gameId])}>Review this game</Button><Button onClick={() => navigate(`/analysis?game=${gameId}`)}>Open in analysis</Button></>}
            />
          )}
          {game.analysis === 'failed' && queue.lastError && <ErrorNote title="The last review attempt failed" body={queue.lastError} />}
        </div>
      </div>
    );
  }

  const mv = byNode.get(t.cursor) ?? null;
  const plyIndex = line.indexOf(t.cursor);
  const evalHere = review.evals[plyIndex] ?? null;
  const nextMv = review.moves[plyIndex] ?? null; // the move about to be played from this position
  const points: EvalPoint[] = review.evals.map((s, i) => ({ ply: i, score: s, tone: i > 0 ? (TONE[review.moves[i - 1]!.classification] as EvalPoint['tone']) ?? null : null }));
  const bestArrow = showBest && nextMv?.bestUci ? [{ orig: nextMv.bestUci.slice(0, 2) as never, dest: nextMv.bestUci.slice(2, 4) as never, brush: 'green' as const }] : [];
  const playedArrow = mv && mv.classification !== 'best' && mv.bestUci && ['inaccuracy', 'mistake', 'blunder'].includes(mv.classification) ? [{ orig: mv.bestUci.slice(0, 2) as never, dest: mv.bestUci.slice(2, 4) as never, brush: 'green' as const }] : [];
  const sides = ['w', 'b'] as const;

  const summary = (
    <div className="flex flex-col gap-4 px-3 py-3 text-sm">
      <table className="w-full text-left">
        <thead className="text-xs text-ink-3">
          <tr className="border-b border-rule"><th className="py-1 font-normal" /><th className="py-1 font-normal">{game.white}</th><th className="py-1 font-normal">{game.black}</th></tr>
        </thead>
        <tbody className="tabular">
          <tr className="border-b border-rule"><td className="py-1 text-ink-2">Accuracy</td>{sides.map((s) => <td key={s} className="py-1 text-md font-semibold">{review.accuracy[s]?.toFixed(1) ?? '—'}</td>)}</tr>
          <tr className="border-b border-rule"><td className="py-1 text-ink-2">Avg. centipawn loss</td>{sides.map((s) => <td key={s} className="py-1">{review.acpl[s]?.toFixed(0) ?? '—'}</td>)}</tr>
          {(['opening', 'middlegame', 'endgame'] as const).map((p) => (
            <tr key={p} className="border-b border-rule"><td className="py-1 text-ink-2">{p[0]!.toUpperCase() + p.slice(1)}</td>{sides.map((s) => <td key={s} className="py-1">{review.phaseAccuracy[s][p]?.toFixed(1) ?? '—'}</td>)}</tr>
          ))}
          {(['best', 'excellent', 'good', 'inaccuracy', 'mistake', 'blunder', 'book', 'forced'] as MoveClass[]).map((c) => (
            <tr key={c} className="border-b border-rule"><td className={cx('py-1', CLASS_COLOR[c])}>{CLASS_LABEL[c]}</td>{sides.map((s) => <td key={s} className="py-1">{review.counts[s][c]}</td>)}</tr>
          ))}
        </tbody>
      </table>
      <div className="text-xs text-ink-2">
        {review.openingName && <p><span className="text-ink-3">Opening:</span> {review.openingName}{review.openingDeviationPly !== null && <> — left the opening book at move {Math.ceil(review.openingDeviationPly / 2)}{review.openingDeviationPly % 2 ? '' : '…'} ({review.moves[review.openingDeviationPly - 1]?.san})</>}</p>}
        <p className="mt-1"><span className="text-ink-3">Engine:</span> {review.engine}, {review.limits}. <Link to="/about#metrics" className="text-accent underline">How these numbers are calculated</Link></p>
      </div>
      {review.turningPoints.length > 0 && (
        <div>
          <div className="mb-1 text-xs text-ink-3">Turning points (expected score changed by 15% or more)</div>
          <ul className="flex flex-wrap gap-2">
            {review.turningPoints.map((ply) => {
              const m = review.moves[ply - 1]!;
              return (
                <li key={ply}>
                  <button type="button" onClick={() => t.select(line[ply]!)} className="notation rounded-sm border border-rule px-2 py-0.5 hover:bg-surface-2">
                    {Math.ceil(ply / 2)}{ply % 2 ? '.' : '…'} {m.san}<span className={CLASS_COLOR[m.classification]}>{CLASS_SYMBOL[m.classification] ?? ''}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <MistakeList moves={review.moves} userColor={game.userColor} onSelect={(ply) => t.select(line[ply]!)} />
    </div>
  );

  return (
    <div className="flex h-full min-h-0 flex-col lg:flex-row">
      <div className="flex flex-col items-center gap-1 p-2 md:p-4 lg:w-[min(56%,calc(100vh-40px))] lg:shrink-0">
        <div className="flex w-full max-w-[min(100%,calc(100vh-190px))] gap-1.5">
          <EvalBar score={evalHere} orientation={orientation} />
          <div className="min-w-0 flex-1">
            <Board fen={t.node.fen} orientation={orientation} lastMove={t.node.uci} interactive="none" autoShapes={[...bestArrow, ...(showBest ? [] : playedArrow)]} />
          </div>
        </div>
        <div className="flex w-full max-w-[min(100%,calc(100vh-190px))] items-center justify-between">
          <NavControls onFirst={() => t.dispatch({ type: 'first' })} onPrev={() => t.dispatch({ type: 'prev' })} onNext={() => t.dispatch({ type: 'next' })} onLast={() => t.dispatch({ type: 'last' })} onFlip={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))} />
          <span className="text-sm font-semibold tabular">{formatScore(evalHere)}</span>
        </div>
        <div className="w-full max-w-[min(100%,calc(100vh-190px))]">
          <EvalGraph points={points} current={plyIndex} onSelect={(ply) => t.select(line[ply]!)} height={72} />
        </div>
      </div>
      <div className="flex min-h-[420px] min-w-0 flex-1 flex-col border-rule bg-surface lg:border-l">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule px-3 py-2">
          <div className="min-w-0">
            <div className="truncate font-medium">{game.white} – {game.black} <span className="text-ink-2">{game.result === '1/2-1/2' ? '½-½' : game.result}</span></div>
            <div className="truncate text-xs text-ink-3">{[game.event, game.date.replace(/\.\?\?/g, ''), game.timeControl].filter(Boolean).join(', ')}</div>
          </div>
          <div className="flex gap-1">
            <Button size="sm" icon={<Dumbbell className="h-3.5 w-3.5" />} onClick={async () => { try { const r = await createExercisesForGame(gameId); toast(r.items + r.puzzles ? `Added ${r.items} exercise${r.items === 1 ? '' : 's'} and ${r.puzzles} personal puzzle${r.puzzles === 1 ? '' : 's'} to your training.` : 'These mistakes are already in your training.', 'success'); } catch (e) { toast((e as Error).message, 'error'); } }}>Train these mistakes</Button>
            <Button size="sm" icon={<Microscope className="h-3.5 w-3.5" />} onClick={() => navigate(`/analysis?game=${gameId}&ply=${Math.max(0, plyIndex)}`)}>Analyse</Button>
            <Button size="sm" variant="ghost" icon={<RefreshCw className="h-3.5 w-3.5" />} busy={reviewing} onClick={() => queue.enqueue([gameId])}>Re-run</Button>
          </div>
        </div>
        <MoveDetail mv={mv} next={nextMv} showBest={showBest} onShowBest={() => setShowBest(true)} />
        <Tabs
          className="min-h-0 flex-1"
          tabs={[
            { id: 'moves', label: 'Moves', content: <MoveList tree={t.tree} current={t.cursor} onSelect={t.select} marks={marks} /> },
            { id: 'summary', label: 'Summary', content: summary },
          ]}
        />
      </div>
    </div>
  );
}

function MoveDetail({ mv, next, showBest, onShowBest }: { mv: MoveReview | null; next: MoveReview | null; showBest: boolean; onShowBest: () => void }) {
  if (!mv)
    return (
      <div className="border-b border-rule px-3 py-2 text-sm text-ink-2">
        Starting position. Step through the game with <kbd>→</kbd>, or click a move.
        {next && <HintButton next={next} showBest={showBest} onShowBest={onShowBest} />}
      </div>
    );
  return (
    <div className="border-b border-rule px-3 py-2 text-sm">
      <div className="flex items-baseline justify-between gap-2">
        <p>
          <span className="notation font-semibold">{Math.ceil(mv.ply / 2)}{mv.ply % 2 ? '.' : '…'} {mv.san}</span>{' '}
          <span className={cx('font-medium', CLASS_COLOR[mv.classification])}>{CLASS_LABEL[mv.classification]}</span>
          {mv.classification !== 'book' && mv.classification !== 'forced' && <span className="text-xs text-ink-3"> — {mv.uci === mv.bestUci ? 'the engine’s first choice' : `gave up ${mv.winLoss.toFixed(1)}% expected score`}, accuracy {mv.accuracy.toFixed(0)}</span>}
        </p>
        <span className="text-xs text-ink-3 tabular">{formatScore(mv.before)} → {formatScore(mv.after)}</span>
      </div>
      {mv.explanation && <p className="mt-1 font-serif text-[15px] leading-relaxed text-ink">{mv.explanation}</p>}
      {mv.bestSan && mv.bestUci !== mv.uci && mv.classification !== 'book' && mv.classification !== 'forced' && (
        <p className="mt-1 text-xs text-ink-2">
          Engine preferred <span className="notation font-medium text-ink">{mv.bestSan}</span>: <span className="notation">{pvToSan(mv.fenBefore, mv.bestLine, 8).join(' ')}</span>
        </p>
      )}
      {mv.timeSpent !== null && <p className="mt-1 text-xs text-ink-3">Time used: {Math.round(mv.timeSpent)} s{mv.clock !== null ? `, ${Math.round(mv.clock)} s left` : ''}</p>}
      {next && <HintButton next={next} showBest={showBest} onShowBest={onShowBest} />}
    </div>
  );
}

function HintButton({ next, showBest, onShowBest }: { next: MoveReview; showBest: boolean; onShowBest: () => void }) {
  if (!next.bestSan) return null;
  return showBest ? (
    <p className="mt-1 text-xs text-ink-2">Best move here: <span className="notation font-medium text-ink">{next.bestSan}</span> ({formatScore(next.before)})</p>
  ) : (
    <button type="button" className="mt-1 inline-flex items-center gap-1 text-xs text-accent hover:underline" onClick={onShowBest}>
      <Lightbulb className="h-3.5 w-3.5" /> Show the best move in this position
    </button>
  );
}

function MistakeList({ moves, userColor, onSelect }: { moves: MoveReview[]; userColor: 'w' | 'b' | null; onSelect: (ply: number) => void }) {
  const bad = moves.filter((m) => (m.classification === 'mistake' || m.classification === 'blunder' || m.classification === 'inaccuracy') && (!userColor || m.mover === userColor));
  return (
    <div>
      <div className="mb-1 text-xs text-ink-3">
        {userColor ? 'Your' : 'All'} inaccuracies, mistakes and blunders (thresholds: {CLASS_THRESHOLDS.good}%, {CLASS_THRESHOLDS.inaccuracy}% and {CLASS_THRESHOLDS.mistake}% of expected score)
      </div>
      {bad.length === 0 ? (
        <p className="text-ink-2">None. Clean game.</p>
      ) : (
        <ul className="divide-y divide-rule">
          {bad.map((m) => (
            <li key={m.ply}>
              <button type="button" onClick={() => onSelect(m.ply)} className="flex w-full items-baseline gap-2 py-1.5 text-left hover:bg-surface-2">
                <span className="notation w-20 shrink-0">{Math.ceil(m.ply / 2)}{m.ply % 2 ? '.' : '…'} {m.san}<span className={CLASS_COLOR[m.classification]}>{CLASS_SYMBOL[m.classification]}</span></span>
                <span className="min-w-0 truncate text-xs text-ink-2">{m.explanation}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
