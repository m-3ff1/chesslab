import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useSearchParams } from 'react-router';
import { Chess } from 'chess.js';
import { Board } from '@/board/Board';
import { MoveList } from '@/board/MoveList';
import { NavControls } from '@/board/NavControls';
import { useTree } from '@/board/useTree';
import { useBoardKeys, useDocumentTitle } from '@/app/hooks';
import { ENDGAMES, type EndgameDrill } from '@/content/endgames';
import { createTree, mainlineFrom, ROOT, addLine } from '@/domain/tree/moveTree';
import { gameStatus, positionKey, sideToMove, describeStatus } from '@/domain/chess/position';
import { formatScore } from '@/domain/eval/score';
import { getEngine } from '@/engine/pool';
import { probeTablebase, describeTablebase, type TablebaseResult } from '@/services/tablebase';
import { db } from '@/data/db';
import { applyEffects, put } from '@/data/effects';
import { hashId } from '@/domain/hash';
import { localDay } from '@/services/imports';
import { Button, Tabs, cx, Unavailable } from '@/ui/primitives';
import { useOnline } from '@/app/hooks';

interface Progress {
  attempts: number;
  successes: number;
  bestMoves: number | null;
}

let seq = 0;

export function EndgamesPage() {
  useDocumentTitle('Endgames');
  const [params, setParams] = useSearchParams();
  const selected = ENDGAMES.find((d) => d.id === params.get('id')) ?? null;
  const progress = useLiveQuery(async () => {
    const rows = await db.meta.where('key').startsWith('endgame:').toArray();
    return Object.fromEntries(rows.map((r) => [r.key.slice(8), r.value as Progress]));
  }, []);
  const groups = [...new Set(ENDGAMES.map((d) => d.group))];
  return (
    <div className="flex h-full min-h-0 flex-col md:flex-row">
      <nav aria-label="Endgame drills" className="shrink-0 overflow-y-auto border-b border-rule md:w-64 md:border-r md:border-b-0">
        {groups.map((g) => (
          <div key={g} className="px-2 py-2">
            <div className="px-2 pb-1 text-2xs font-medium text-ink-3">{g}</div>
            {ENDGAMES.filter((d) => d.group === g).map((d) => {
              const p = progress?.[d.id];
              return (
                <button key={d.id} type="button" onClick={() => setParams({ id: d.id })} className={cx('flex w-full items-baseline justify-between gap-2 rounded-sm px-2 py-1.5 text-left text-sm', selected?.id === d.id ? 'bg-surface-3 font-medium' : 'hover:bg-surface-2')}>
                  <span>{d.title}</span>
                  {p && <span className={cx('shrink-0 text-xs tabular', p.successes ? 'text-good' : 'text-ink-3')}>{p.successes}/{p.attempts}</span>}
                </button>
              );
            })}
          </div>
        ))}
      </nav>
      <div className="min-h-0 min-w-0 flex-1 overflow-y-auto">
        {selected ? <Drill key={selected.id} drill={selected} progress={progress?.[selected.id] ?? null} /> : (
          <div className="max-w-2xl px-6 py-6">
            <h1 className="text-lg font-semibold">Endgame laboratory</h1>
            <p className="mt-2 text-sm text-ink-2">Each position has a short explanation, a demonstration where one helps, and a practice mode against Stockfish. When you are online, the defending side plays exact tablebase moves for positions with seven pieces or fewer; offline, Stockfish plays instead and results are labelled as estimates.</p>
            <p className="mt-2 text-sm text-ink-2">Every stated result has been checked with Stockfish (script: <code>scripts/verify-endgames.mjs</code>).</p>
          </div>
        )}
      </div>
    </div>
  );
}

function Drill({ drill, progress }: { drill: EndgameDrill; progress: Progress | null }) {
  return (
    <Tabs
      className="h-full"
      tabs={[
        { id: 'learn', label: 'Learn', content: <Learn drill={drill} /> },
        { id: 'practice', label: 'Practise against Stockfish', content: <Practice drill={drill} progress={progress} /> },
      ]}
    />
  );
}

function Learn({ drill }: { drill: EndgameDrill }) {
  const tree = useMemo(() => (drill.demo ? addLine(createTree(drill.fen), ROOT, drill.demo.map((d) => d.uci)).tree : createTree(drill.fen)), [drill]);
  const t = useTree(tree);
  useEffect(() => t.load(tree), [tree]); // eslint-disable-line react-hooks/exhaustive-deps
  useBoardKeys({ prev: () => t.dispatch({ type: 'prev' }), next: () => t.dispatch({ type: 'next' }), first: () => t.dispatch({ type: 'first' }), last: () => t.dispatch({ type: 'last' }) });
  const line = mainlineFrom(t.tree);
  const i = line.indexOf(t.cursor);
  const note = i > 0 ? drill.demo?.[i - 1]?.note : null;
  return (
    <div className="flex flex-col lg:flex-row">
      <div className="flex flex-col items-center p-2 md:p-4 lg:w-[min(55%,calc(100vh-80px))] lg:shrink-0">
        <div className="w-full max-w-[min(100%,calc(100vh-170px))]"><Board fen={t.node.fen} orientation={drill.side === 'w' ? 'white' : 'black'} lastMove={t.node.uci} interactive="none" /></div>
        {drill.demo && <NavControls onFirst={() => t.dispatch({ type: 'first' })} onPrev={() => t.dispatch({ type: 'prev' })} onNext={() => t.dispatch({ type: 'next' })} onLast={() => t.dispatch({ type: 'last' })} />}
      </div>
      <div className="flex-1 px-4 py-4">
        <h2 className="text-md font-semibold">{drill.title}</h2>
        <p className="mt-1 text-sm">{drill.side === 'w' ? 'White' : 'Black'} to {drill.goal === 'win' ? 'win' : 'draw'}.</p>
        <p className="prose-note mt-3">{drill.summary}</p>
        <ul className="prose-note">{drill.ideas.map((x) => <li key={x}>{x}</li>)}</ul>
        {drill.demo && (
          <div className="mt-4 border-t border-rule pt-3">
            <p className="mb-1 text-xs text-ink-3">Demonstration — step through with the arrows</p>
            <MoveList tree={t.tree} current={t.cursor} onSelect={t.select} />
            {note && <p className="mt-2 font-serif text-[15px] text-ink-2">{note}</p>}
          </div>
        )}
      </div>
    </div>
  );
}

function Practice({ drill, progress }: { drill: EndgameDrill; progress: Progress | null }) {
  const online = useOnline();
  const t = useTree(createTree(drill.fen));
  const [outcome, setOutcome] = useState<null | { success: boolean; text: string }>(null);
  const [tb, setTb] = useState<TablebaseResult | null>(null);
  const [est, setEst] = useState<string | null>(null);
  const [thinking, setThinking] = useState(false);
  const recorded = useRef(false);
  const line = useMemo(() => mainlineFrom(t.tree), [t.tree]);
  const last = line[line.length - 1]!;
  const fen = t.tree.nodes[last]!.fen;
  const turn = sideToMove(fen);
  const userMoves = Math.floor((line.length - 1 + (sideToMove(drill.fen) === drill.side ? 1 : 0)) / 2);
  const history = useMemo(() => line.map((id) => positionKey(t.tree.nodes[id]!.fen)), [line, t.tree]);
  const status = gameStatus(fen, history);

  const record = useCallback(async (success: boolean, text: string) => {
    if (recorded.current) return;
    recorded.current = true;
    setOutcome({ success, text });
    const p = progress ?? { attempts: 0, successes: 0, bestMoves: null };
    const moves = userMoves;
    const now = Date.now();
    await applyEffects([
      put('meta', { key: `endgame:${drill.id}`, value: { attempts: p.attempts + 1, successes: p.successes + (success ? 1 : 0), bestMoves: success ? Math.min(p.bestMoves ?? Infinity, moves) : p.bestMoves } satisfies Progress }),
      put('observations', { id: hashId('ob', `eg:${drill.id}:${now}`), at: now, skill: 'endgame', outcome: success ? 1 : 0, weight: 1, source: 'endgame', refId: drill.id, ply: null, detail: drill.title }),
      put('activity', { at: now, day: localDay(), kind: 'endgame', seconds: 0, refId: drill.id }),
    ]);
  }, [drill, progress, userMoves]);

  // Judge the position after each move.
  useEffect(() => {
    if (outcome) return;
    if (status.kind === 'checkmate') {
      const won = status.winner === drill.side;
      void record(drill.goal === 'win' ? won : false, won ? `Checkmate in ${userMoves} moves.` : 'You were checkmated.');
    } else if (status.kind === 'draw' || (status.kind === 'ongoing' && status.claimable.length)) {
      const text = status.kind === 'draw' ? describeStatus(status) : `Draw can be claimed (${status.claimable.join(', ').replace(/-/g, ' ')})`;
      void record(drill.goal === 'draw', drill.goal === 'draw' ? `${text}. Held.` : `${text}. The win slipped away.`);
    } else if (drill.goal === 'win' && userMoves > drill.moveLimit) {
      void record(false, `No mate or promotion within ${drill.moveLimit} moves.`);
    } else if (drill.goal === 'draw' && userMoves >= drill.moveLimit) {
      void record(true, `You held for ${drill.moveLimit} moves.`);
    } else if (drill.goal === 'win') {
      const c = new Chess(fen);
      const hasQueen = c.board().flat().some((p) => p?.type === 'q' && p.color === drill.side);
      const startQueen = new Chess(drill.fen).board().flat().some((p) => p?.type === 'q' && p.color === drill.side);
      if (hasQueen && !startQueen && drill.id !== 'kqk') void record(true, 'Promoted. With a new queen the rest is technique.');
    }
  }, [status, fen, drill, userMoves, outcome, record]);

  // Evaluation of the current position: tablebase first, Stockfish as fallback.
  useEffect(() => {
    const ac = new AbortController();
    setTb(null);
    setEst(null);
    void probeTablebase(fen, ac.signal).then((r) => setTb(r));
    return () => ac.abort();
  }, [fen]);

  // Opponent reply.
  useEffect(() => {
    if (outcome || turn === drill.side || status.kind !== 'ongoing') return;
    let cancelled = false;
    setThinking(true);
    void (async () => {
      const r = await probeTablebase(fen);
      let move: string | null = r.status === 'exact' ? r.best : null;
      if (!move) {
        const out = await getEngine('play').bestMove(fen, { movetime: 700 }, `eg${++seq}`, 20);
        if (out.status === 'complete') {
          move = out.snapshot.bestMove;
          const s = out.snapshot.lines[0]?.score;
          if (s) setEst(formatScore(s));
        }
      }
      if (cancelled || !move) return;
      setTimeout(() => {
        if (cancelled) return;
        t.select(last);
        t.play(move!);
        setThinking(false);
      }, 300);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fen, outcome]);

  const reset = () => {
    t.load(createTree(drill.fen));
    setOutcome(null);
    recorded.current = false;
  };

  return (
    <div className="flex flex-col lg:flex-row">
      <div className="flex flex-col items-center p-2 md:p-4 lg:w-[min(55%,calc(100vh-80px))] lg:shrink-0">
        <div className="w-full max-w-[min(100%,calc(100vh-170px))]">
          <Board fen={t.node.fen} orientation={drill.side === 'w' ? 'white' : 'black'} lastMove={t.node.uci} interactive={!outcome && t.cursor === last && turn === drill.side && !thinking ? (drill.side === 'w' ? 'white' : 'black') : 'none'} onMove={(u) => { t.select(last); t.play(u); }} />
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-3 px-4 py-4">
        <p className="font-medium">{drill.side === 'w' ? 'White' : 'Black'} to {drill.goal}{drill.goal === 'win' ? ` within ${drill.moveLimit} moves` : ` for ${drill.moveLimit} moves`}</p>
        <div className="text-sm">
          {tb?.status === 'exact' ? (
            <p><span className="text-ink-3">Exact (tablebase):</span> {describeTablebase(tb, turn)}</p>
          ) : (
            <p><span className="text-ink-3">Estimate (Stockfish):</span> {est ?? '—'}{tb?.status === 'unavailable' && <span className="text-xs text-ink-3"> — tablebase {tb.reason.toLowerCase()}</span>}</p>
          )}
          {!online && <div className="mt-2"><Unavailable title="Offline" body="The opponent uses Stockfish instead of tablebase moves. Practice still works." /></div>}
        </div>
        <p className="text-sm text-ink-2">{thinking ? 'Opponent is thinking…' : outcome ? '' : turn === drill.side ? 'Your move.' : ''} Moves played: {userMoves}</p>
        {outcome && <p className={cx('font-serif text-[15px]', outcome.success ? 'text-good' : 'text-blunder')}>{outcome.text}</p>}
        <MoveList tree={t.tree} current={t.cursor} onSelect={t.select} empty="Make your first move." />
        <div className="flex gap-2"><Button onClick={reset}>{outcome ? 'Try again' : 'Restart'}</Button></div>
        {progress && <p className="text-xs text-ink-3">Your record: {progress.successes} of {progress.attempts} attempts{progress.bestMoves !== null && Number.isFinite(progress.bestMoves) ? `, best ${progress.bestMoves} moves` : ''}.</p>}
      </div>
    </div>
  );
}
