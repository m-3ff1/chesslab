import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { Board } from '@/board/Board';
import { MoveList } from '@/board/MoveList';
import { NavControls } from '@/board/NavControls';
import { useTree } from '@/board/useTree';
import { useBoardKeys, useDocumentTitle, useOnline } from '@/app/hooks';
import { createTree, pathTo } from '@/domain/tree/moveTree';
import { positionKey, sideToMove, validateFen } from '@/domain/chess/position';
import { loadOpeningBook, identifyOpening, type OpeningBook } from '@/domain/openings/openings';
import { bookContinuations } from '@/domain/repertoire/repertoire';
import { localExplorer, remoteExplorer, type ExplorerOutcome, type ExplorerResult, type MoveStat } from '@/services/explorer';
import { db } from '@/data/db';
import { usePrefs } from '@/state/prefs';
import { usernamesOf } from '@/data/prefs';
import { Select, Tabs, Unavailable, Loading, cx } from '@/ui/primitives';

function ResultBar({ m }: { m: Pick<MoveStat, 'white' | 'draws' | 'black' | 'games'> }) {
  const t = m.white + m.draws + m.black;
  if (!t) return <span className="text-xs text-ink-3">no results</span>;
  const w = (m.white / t) * 100;
  const d = (m.draws / t) * 100;
  return (
    <div className="flex h-3.5 w-full overflow-hidden rounded-[2px] border border-rule-strong text-[9px] leading-[14px] font-semibold" aria-label={`White ${Math.round(w)}%, draws ${Math.round(d)}%, Black ${Math.round(100 - w - d)}%`}>
      <div style={{ width: `${w}%`, background: 'var(--eval-white)' }} className="overflow-hidden text-center text-[color:var(--eval-black)]">{w >= 12 ? `${Math.round(w)}%` : ''}</div>
      <div style={{ width: `${d}%` }} className="overflow-hidden bg-surface-3 text-center text-ink-2">{d >= 12 ? `${Math.round(d)}%` : ''}</div>
      <div style={{ width: `${100 - w - d}%`, background: 'var(--eval-black)' }} className="overflow-hidden text-center text-[color:var(--eval-white)]">{100 - w - d >= 12 ? `${Math.round(100 - w - d)}%` : ''}</div>
    </div>
  );
}

function MoveTable({ result, onPlay }: { result: ExplorerResult; onPlay: (uci: string) => void }) {
  if (result.moves.length === 0) return <p className="px-3 py-3 text-sm text-ink-2">No games reach this position in {result.population.replace(/^\d+ positions? from /, '')}.</p>;
  return (
    <div>
      <p className="px-3 py-1.5 text-xs text-ink-3">Source: {result.population}.</p>
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-ink-3"><tr className="border-y border-rule"><th className="px-3 py-1 font-normal">Move</th><th className="py-1 text-right font-normal">Games</th><th className="py-1 pr-3 pl-3 font-normal">White / draw / Black</th></tr></thead>
        <tbody>
          {result.moves.map((m) => (
            <tr key={m.uci} className="cursor-pointer border-b border-rule hover:bg-surface-2" onClick={() => onPlay(m.uci)}>
              <td className="notation px-3 py-1 font-semibold">{m.san}</td>
              <td className="py-1 text-right tabular">{m.games.toLocaleString()}<span className="ml-1 text-xs text-ink-3">{result.total ? `${Math.round((m.games / Math.max(1, result.moves.reduce((s, x) => s + x.games, 0))) * 100)}%` : ''}</span></td>
              <td className="w-1/2 py-1 pr-3 pl-3"><ResultBar m={m} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ExplorerPage() {
  useDocumentTitle('Opening explorer');
  const [params] = useSearchParams();
  const t = useTree();
  const [orientation, setOrientation] = useState<'white' | 'black'>('white');
  const [book, setBook] = useState<OpeningBook | null>(null);
  const hasNames = usePrefs((s) => usernamesOf(s.prefs).length > 0);
  const [perspective, setPerspective] = useState<'all' | 'mine' | 'w' | 'b'>(hasNames ? 'mine' : 'all');
  const [local, setLocal] = useState<ExplorerResult | null>(null);
  const [remote, setRemote] = useState<ExplorerOutcome | null>(null);
  const [remoteDb, setRemoteDb] = useState<'lichess' | 'masters'>('lichess');
  const [tab, setTab] = useState('local');
  const online = useOnline();
  const fen = t.node.fen;

  useEffect(() => {
    loadOpeningBook().then(setBook, () => setBook(null));
    const f = params.get('fen');
    if (f) {
      const v = validateFen(f);
      if (v.valid) t.load(createTree(v.fen));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    void localExplorer(fen, perspective).then(setLocal);
  }, [fen, perspective]);
  useEffect(() => {
    if (tab !== 'remote') return;
    const ac = new AbortController();
    setRemote(null);
    void remoteExplorer(fen, remoteDb, { speeds: ['blitz', 'rapid', 'classical'], ratings: [1600, 1800, 2000, 2200] }, ac.signal).then(setRemote);
    return () => ac.abort();
  }, [fen, tab, remoteDb]);

  useBoardKeys({ prev: () => t.dispatch({ type: 'prev' }), next: () => t.dispatch({ type: 'next' }), first: () => t.dispatch({ type: 'first' }), last: () => t.dispatch({ type: 'last' }), flip: () => setOrientation((o) => (o === 'white' ? 'black' : 'white')) });

  const path = pathTo(t.tree, t.cursor);
  const opening = book ? identifyOpening(book, path.map((id) => t.tree.nodes[id]!.fen)) : null;
  const named = useMemo(() => {
    if (!book) return [];
    const cont = bookContinuations(book).get(positionKey(fen));
    return [...(cont ?? [])].map(([uci, n]) => {
      const child = book.entries.find((e) => e.uci.length > path.length - 1 && e.uci[path.length - 1] === uci && e.uci.slice(0, path.length - 1).join(' ') === path.slice(1).map((id) => t.tree.nodes[id]!.uci).join(' '));
      return { uci, n, name: child?.name ?? null };
    }).sort((a, b) => b.n - a.n);
  }, [book, fen, path, t.tree]);

  const repertoire = useLiveQuery(async () => {
    const key = positionKey(fen);
    const items = await db.trainingItems.where('positionKey').equals(key).filter((i) => i.kind === 'repertoire' && !i.suspended).toArray();
    return items;
  }, [fen]);
  const mineResult = local && perspective !== 'all' ? local.moves.reduce((s, m) => ({ w: s.w + m.white, d: s.d + m.draws, b: s.b + m.black }), { w: 0, d: 0, b: 0 }) : null;

  return (
    <div className="flex h-full min-h-0 flex-col lg:flex-row">
      <div className="flex flex-col items-center p-2 md:p-4 lg:w-[min(52%,calc(100vh-40px))] lg:shrink-0">
        <div className="w-full max-w-[min(100%,calc(100vh-120px))]"><Board fen={fen} orientation={orientation} lastMove={t.node.uci} onMove={t.play} /></div>
        <div className="flex w-full max-w-[min(100%,calc(100vh-120px))] items-center justify-between">
          <NavControls onFirst={() => t.dispatch({ type: 'first' })} onPrev={() => t.dispatch({ type: 'prev' })} onNext={() => t.dispatch({ type: 'next' })} onLast={() => t.dispatch({ type: 'last' })} onFlip={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))} />
          <Link to={`/analysis?fen=${encodeURIComponent(fen)}`} className="text-xs text-accent hover:underline">Analyse</Link>
        </div>
        <MoveList tree={t.tree} current={t.cursor} onSelect={t.select} className="w-full max-w-[min(100%,calc(100vh-120px))]" empty="Click a move in the table or play on the board." />
      </div>
      <div className="flex min-h-[420px] min-w-0 flex-1 flex-col border-rule bg-surface lg:border-l">
        <div className="border-b border-rule px-3 py-2">
          <p className="text-sm font-medium">{opening ? `${opening.entry.eco} ${opening.entry.name}` : t.node.ply === 0 && fen.startsWith('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w') ? 'Starting position' : 'Unnamed position'}</p>
          <p className="text-xs text-ink-3">{sideToMove(fen) === 'w' ? 'White' : 'Black'} to move. Opening names: lichess-org/chess-openings (CC0).</p>
          {repertoire && repertoire.length > 0 && <p className="mt-1 text-xs text-accent">In your repertoire: <span className="notation font-semibold">{repertoire[0]!.answers.map((a) => applySan(fen, a)).join(', ')}</span></p>}
          {mineResult && mineResult.w + mineResult.d + mineResult.b > 0 && <div className="mt-1.5 flex items-center gap-2 text-xs text-ink-2"><span className="shrink-0">Results from here</span><div className="w-48"><ResultBar m={{ white: mineResult.w, draws: mineResult.d, black: mineResult.b, games: 0 }} /></div></div>}
        </div>
        <Tabs
          value={tab}
          onValueChange={setTab}
          className="min-h-0 flex-1"
          tabs={[
            {
              id: 'local',
              label: 'My games',
              content: (
                <div>
                  <div className="flex items-center gap-2 px-3 py-2">
                    <Select value={perspective} onChange={(e) => setPerspective(e.target.value as typeof perspective)} aria-label="Which games">
                      <option value="mine">My games</option>
                      <option value="w">My games as White</option>
                      <option value="b">My games as Black</option>
                      <option value="all">Everything in the library</option>
                    </Select>
                  </div>
                  {local ? <MoveTable result={local} onPlay={t.play} /> : <Loading />}
                  {perspective !== 'all' && local?.total === 0 && <p className="px-3 pb-3 text-xs text-ink-3">Set your usernames in Settings so ChessLab knows which games are yours.</p>}
                </div>
              ),
            },
            {
              id: 'book',
              label: 'Named lines',
              content: (
                <div>
                  <p className="px-3 py-1.5 text-xs text-ink-3">Moves that continue a named opening line. This dataset names openings; it holds no game statistics.</p>
                  <ul className="divide-y divide-rule border-t border-rule">
                    {named.map((m) => (
                      <li key={m.uci}>
                        <button type="button" onClick={() => t.play(m.uci)} className="flex w-full items-baseline gap-3 px-3 py-1.5 text-left text-sm hover:bg-surface-2">
                          <span className="notation w-12 font-semibold">{t.node && applySan(fen, m.uci)}</span>
                          <span className="min-w-0 flex-1 truncate text-ink-2">{m.name ?? ''}</span>
                          <span className="text-xs text-ink-3 tabular">{m.n} line{m.n === 1 ? '' : 's'}</span>
                        </button>
                      </li>
                    ))}
                    {named.length === 0 && <li className="px-3 py-3 text-sm text-ink-2">No named line continues from here.</li>}
                  </ul>
                </div>
              ),
            },
            {
              id: 'remote',
              label: 'Lichess database',
              content: (
                <div>
                  <div className="flex items-center gap-2 px-3 py-2">
                    <Select value={remoteDb} onChange={(e) => setRemoteDb(e.target.value as 'lichess' | 'masters')} aria-label="Database">
                      <option value="lichess">Lichess rated games</option>
                      <option value="masters">Masters</option>
                    </Select>
                    <span className="text-xs text-ink-3">Optional online source. Only the position is sent.</span>
                  </div>
                  {!online ? <div className="px-3"><Unavailable title="Offline" body="The Lichess database needs a connection. Your own games work offline." /></div> : !remote ? <Loading /> : remote.status === 'unavailable' ? <div className="px-3"><Unavailable title="Lichess database unavailable" body={remote.reason} /></div> : <MoveTable result={remote.result} onPlay={t.play} />}
                </div>
              ),
            },
          ]}
        />
        {local?.gameIds && local.gameIds.length > 0 && tab === 'local' && (
          <div className={cx('border-t border-rule px-3 py-2 text-xs')}>
            <span className="text-ink-3">Games reaching this position: </span>
            {local.gameIds.slice(0, 12).map((id, i) => <Link key={id} to={`/analysis?game=${id}&ply=${t.node.ply}`} className="mr-2 text-accent hover:underline">#{i + 1}</Link>)}
          </div>
        )}
      </div>
    </div>
  );
}

import { applyUci } from '@/domain/chess/position';
function applySan(fen: string, uci: string) {
  return applyUci(fen, uci)?.move.san ?? uci;
}
