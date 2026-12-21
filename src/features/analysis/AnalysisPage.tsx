import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router';
import { Bookmark, Copy, Download, Expand, FileUp, Grid3x3, Save, Trash2, ArrowUpToLine, Cpu } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Board } from '@/board/Board';
import { EvalBar } from '@/board/EvalBar';
import { MoveList } from '@/board/MoveList';
import { EngineLines } from '@/board/EngineLines';
import { NavControls } from '@/board/NavControls';
import { CapturedBar } from '@/board/CapturedBar';
import { PositionEditor } from '@/board/PositionEditor';
import { EvalGraph, type EvalPoint } from '@/board/EvalGraph';
import { useTree } from '@/board/useTree';
import { useEngineAnalysis } from '@/board/useEngineAnalysis';
import { useMoveCoach } from '@/features/coach/useMoveCoach';
import { CoachPanel } from '@/features/coach/CoachPanel';
import { celebrateGrade } from '@/fx/celebrate';
import { squareCenter } from '@/fx/bus';
import { useBoardKeys, useDocumentTitle } from '@/app/hooks';
import { createTree, isOnMainline, mainlineFrom, pathTo, ROOT, type MoveTree } from '@/domain/tree/moveTree';
import { START_FEN, validateFen, gameStatus, describeStatus, positionKey, sideToMove, pvToSan } from '@/domain/chess/position';
import { characteristics } from '@/domain/chess/characteristics';
import { parseSinglePgn } from '@/domain/pgn/parse';
import { writePgn } from '@/domain/pgn/write';
import { MOVE_NAGS, POSITION_NAGS, NAG_SYMBOL, NAG_LABEL } from '@/domain/pgn/nag';
import { loadOpeningBook, identifyOpening, type OpeningBook } from '@/domain/openings/openings';
import { formatScore, type Score } from '@/domain/eval/score';
import { db } from '@/data/db';
import { applyEffects, put, del } from '@/data/effects';
import { newId } from '@/domain/hash';
import { usePrefs } from '@/state/prefs';
import { toast } from '@/state/toast';
import { Button, Dialog, IconButton, Input, Select, Tabs, Textarea, Switch, cx } from '@/ui/primitives';
import { downloadText, copyText } from '@/app/files';

export function AnalysisPage() {
  useDocumentTitle('Analysis');
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const prefs = usePrefs((s) => s.prefs);
  const t = useTree();
  const [orientation, setOrientation] = useState<'white' | 'black'>('white');
  const [engineOn, setEngineOn] = useState(true);
  const [multipv, setMultipv] = useState(prefs.engine.multipv);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [sessionName, setSessionName] = useState('Untitled analysis');
  const [headers, setHeaders] = useState<Record<string, string>>({});
  const [gameId, setGameId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [book, setBook] = useState<OpeningBook | null>(null);
  const [evals, setEvals] = useState<Record<string, Score>>({});
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    loadOpeningBook().then(setBook, () => setBook(null));
  }, []);

  // Load initial content from the URL: ?fen=, ?game=, ?session=, ?moves=
  useEffect(() => {
    const fen = params.get('fen');
    const game = params.get('game');
    const session = params.get('session');
    const ply = Number(params.get('ply') ?? 'NaN');
    void (async () => {
      if (session) {
        const s = await db.sessions.get(session);
        if (s) {
          t.load(s.tree, s.currentNode);
          setSessionId(s.id);
          setSessionName(s.name);
          setGameId(s.gameId);
          return;
        }
      }
      if (game) {
        const g = await db.games.get(game);
        if (g) {
          const r = parseSinglePgn(g.pgn);
          if (r.ok) {
            const line = mainlineFrom(r.game.tree);
            t.load(r.game.tree, Number.isFinite(ply) ? (line[ply] ?? ROOT) : ROOT);
            setHeaders(r.game.headers);
            setGameId(g.id);
            setSessionName(`${g.white} – ${g.black}`);
            if (g.userColor === 'b') setOrientation('black');
          }
          return;
        }
      }
      if (fen) {
        const v = validateFen(fen);
        if (v.valid) {
          t.load(createTree(v.fen));
          setOrientation(sideToMove(v.fen) === 'w' ? 'white' : 'black');
        } else toast(`That position is not valid: ${v.error}`, 'error');
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const fen = t.node.fen;
  const view = useEngineAnalysis(fen, { enabled: engineOn, multipv, depth: prefs.engine.analysisDepth });
  const coach = useMoveCoach(prefs.coach);
  const boardEl = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (prefs.coach) coach.prepare(fen);
  }, [fen, prefs.coach, coach]);
  const playAndGrade = (uci: string) => {
    const before = fen;
    const existing = t.node.children.some((c) => t.tree.nodes[c]!.uci === uci);
    t.play(uci);
    // Replaying a move that is already in the tree is navigation, not a new decision.
    if (existing || !prefs.coach) return;
    void coach.grade(before, uci).then((g) => {
      if (g) celebrateGrade(squareCenter(boardEl.current, g.square, orientation), g.grade, g.combo, g.xp);
    });
  };
  const badge = prefs.coach && coach.latest && coach.latest.fenAfter === fen ? { square: coach.latest.square, grade: coach.latest.grade, id: coach.latest.id } : null;
  const top = view.snapshot?.lines[0] ?? null;

  // Record the latest evaluation for each visited node so the history graph fills in as you explore.
  useEffect(() => {
    if (top && view.snapshot?.fen === fen && view.snapshot.depth >= 12) setEvals((e) => (e[t.cursor] && view.snapshot && !view.snapshot.complete ? e : { ...e, [t.cursor]: top.score }));
  }, [top, fen, t.cursor, view.snapshot]);

  const path = useMemo(() => pathTo(t.tree, t.cursor), [t.tree, t.cursor]);
  const history = useMemo(() => path.map((id) => positionKey(t.tree.nodes[id]!.fen)), [path, t.tree]);
  const status = gameStatus(fen, history);
  const terminalScore: Score | null = status.kind === 'checkmate' ? { kind: 'mate', moves: 0, winner: status.winner } : status.kind === 'draw' ? { kind: 'cp', cp: 0 } : null;
  const barScore = terminalScore ?? top?.score ?? null;

  const opening = useMemo(() => (book ? identifyOpening(book, path.map((id) => t.tree.nodes[id]!.fen)) : null), [book, path, t.tree]);
  const chars = useMemo(() => characteristics(fen), [fen]);

  useBoardKeys({
    prev: () => t.dispatch({ type: 'prev' }),
    next: () => t.dispatch({ type: 'next' }),
    first: () => t.dispatch({ type: 'first' }),
    last: () => t.dispatch({ type: 'last' }),
    flip: () => setOrientation((o) => (o === 'white' ? 'black' : 'white')),
    up: () => {
      const p = t.node.parent ? t.tree.nodes[t.node.parent] : null;
      if (!p) return;
      const i = p.children.indexOf(t.cursor);
      if (i > 0) t.select(p.children[i - 1]!);
    },
    down: () => {
      const p = t.node.parent ? t.tree.nodes[t.node.parent] : null;
      if (!p) return;
      const i = p.children.indexOf(t.cursor);
      if (i < p.children.length - 1) t.select(p.children[i + 1]!);
    },
  });

  const bestArrow = prefs.showBestArrow && engineOn && top?.pv[0] ? [{ orig: top.pv[0].slice(0, 2) as never, dest: top.pv[0].slice(2, 4) as never, brush: 'blue' as const }] : [];
  const secondArrows = prefs.showBestArrow && engineOn ? (view.snapshot?.lines.slice(1, 3) ?? []).filter((l) => l.pv[0]).map((l) => ({ orig: l.pv[0]!.slice(0, 2) as never, dest: l.pv[0]!.slice(2, 4) as never, brush: 'paleGrey' as const })) : [];

  const saveSession = useCallback(async () => {
    const id = sessionId ?? newId('s');
    const now = Date.now();
    const existing = sessionId ? await db.sessions.get(sessionId) : undefined;
    const r = await applyEffects([put('sessions', { id, name: sessionName.trim() || 'Untitled analysis', tree: t.tree, currentNode: t.cursor, gameId, createdAt: existing?.createdAt ?? now, updatedAt: now })]);
    if (r.ok) {
      setSessionId(id);
      toast('Analysis saved.', 'success');
    } else toast(r.quota ? 'Browser storage is full. Export a backup and delete old data in Settings.' : `Could not save: ${r.error}`, 'error');
  }, [sessionId, sessionName, t.tree, t.cursor, gameId]);

  const pgn = useMemo(() => writePgn({ Event: sessionName, ...headers }, t.tree, headers.Result ?? '*'), [t.tree, headers, sessionName]);

  const graphPoints: EvalPoint[] = useMemo(() => {
    const line = mainlineFrom(t.tree);
    return line.map((id) => ({ ply: t.tree.nodes[id]!.ply, score: evals[id] ?? null }));
  }, [t.tree, evals]);

  const nodeTools = t.cursor !== ROOT && (
    <div className="border-t border-rule px-3 py-2">
      <div className="flex flex-wrap items-center gap-1">
        {[...MOVE_NAGS, ...POSITION_NAGS].map((n) => (
          <button key={n} type="button" title={NAG_LABEL[n]} aria-pressed={t.node.nags.includes(n)} onClick={() => t.dispatch({ type: 'nag', id: t.cursor, nag: n })} className={cx('h-7 min-w-7 rounded-sm border px-1 font-serif text-sm', t.node.nags.includes(n) ? 'border-accent bg-accent-soft' : 'border-rule hover:bg-surface-2')}>
            {NAG_SYMBOL[n]}
          </button>
        ))}
      </div>
      <Textarea className="mt-2 font-serif" rows={2} placeholder="Comment on this move" value={t.node.comment} onChange={(e) => t.dispatch({ type: 'comment', id: t.cursor, text: e.target.value })} aria-label="Move comment" />
      <div className="mt-2 flex flex-wrap gap-2">
        {!isOnMainline(t.tree, t.cursor) && (
          <Button size="sm" icon={<ArrowUpToLine className="h-3.5 w-3.5" />} onClick={() => t.dispatch({ type: 'promote', id: t.cursor })}>Promote variation</Button>
        )}
        <Button size="sm" variant="danger" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => t.dispatch({ type: 'delete', id: t.cursor })}>Delete from here</Button>
      </div>
    </div>
  );

  return (
    <div ref={box} className="flex h-full min-h-0 flex-col bg-bg lg:flex-row">
      {/* Board column */}
      <div className="flex min-h-0 flex-col items-center gap-1 p-2 md:p-4 lg:w-[min(58%,calc(100vh-40px))] lg:shrink-0">
        <div className="w-full max-w-[min(100%,calc(100vh-150px))]">
          <CapturedBar fen={fen} color={orientation === 'white' ? 'b' : 'w'} name={orientation === 'white' ? headers.Black : headers.White} />
          <div className="flex gap-1.5">
            {prefs.showEvalBar && <EvalBar score={barScore} orientation={orientation} provisional={!view.snapshot?.complete} />}
            <div className="min-w-0 flex-1">
              <Board
                fen={fen}
                orientation={orientation}
                lastMove={t.node.uci}
                onMove={playAndGrade}
                badge={badge}
                onElement={(el) => (boardEl.current = el)}
                autoShapes={[...bestArrow, ...secondArrows]}
                shapes={t.node.shapes}
                onShapesChange={(s) => t.dispatch({ type: 'shapes', id: t.cursor, shapes: s })}
              />
            </div>
          </div>
          <CapturedBar fen={fen} color={orientation === 'white' ? 'w' : 'b'} name={orientation === 'white' ? headers.White : headers.Black} />
        </div>
        <div className="flex w-full max-w-[min(100%,calc(100vh-150px))] flex-wrap items-center justify-between gap-2">
          <NavControls
            onFirst={() => t.dispatch({ type: 'first' })}
            onPrev={() => t.dispatch({ type: 'prev' })}
            onNext={() => t.dispatch({ type: 'next' })}
            onLast={() => t.dispatch({ type: 'last' })}
            onFlip={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}
          >
            <IconButton label="Set up a position" onClick={() => setEditing(true)}><Grid3x3 className="h-4 w-4" /></IconButton>
            <IconButton label="Fullscreen" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : box.current?.requestFullscreen?.())}><Expand className="h-4 w-4" /></IconButton>
          </NavControls>
          <span className={cx('text-xs', status.kind === 'ongoing' ? 'text-ink-3' : 'font-medium text-ink')}>
            {describeStatus(status)}
            {status.kind === 'ongoing' && status.claimable.length > 0 && ` · draw can be claimed (${status.claimable.join(', ').replace(/-/g, ' ')})`}
          </span>
        </div>
      </div>

      {/* Side panel */}
      <div className="flex min-h-[420px] min-w-0 flex-1 flex-col border-rule bg-surface lg:border-l">
        <div className="flex items-center gap-2 border-b border-rule px-3 py-2">
          <Input value={sessionName} onChange={(e) => setSessionName(e.target.value)} aria-label="Analysis name" className="h-7 border-transparent bg-transparent px-1 font-medium hover:border-rule focus:border-accent" />
          <Button size="sm" icon={<Save className="h-3.5 w-3.5" />} onClick={saveSession}>{sessionId ? 'Save' : 'Save analysis'}</Button>
        </div>
        <div className="flex items-center justify-between gap-2 border-b border-rule px-3 py-1.5">
          <label className="flex items-center gap-2 text-sm">
            <Cpu className="h-4 w-4 text-ink-3" aria-hidden />
            <span className="sr-only">Engine</span>
            <Switch checked={engineOn} onChange={setEngineOn} label="Engine" />
          </label>
          <label className="flex items-center gap-1.5 text-xs text-ink-2">
            Lines
            <Select value={multipv} onChange={(e) => setMultipv(Number(e.target.value))} className="h-7">
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </Select>
          </label>
          <span className="text-sm font-semibold tabular">{formatScore(barScore)}</span>
        </div>
        <CoachPanel latest={coach.latest} pending={coach.pending} session={coach.session} waitingFor="Play a move on the board and the coach rates it." />
        {engineOn && <EngineLines view={view} fen={fen} onPlayLine={(pv) => t.dispatch({ type: 'line', from: t.cursor, moves: pv.slice(0, 10) })} />}
        <div className="border-b border-rule px-3 py-1.5 text-xs text-ink-2">
          {opening ? (
            <span>
              <span className="font-medium text-ink">{opening.entry.eco}</span> {opening.entry.name}
            </span>
          ) : (
            <span className="text-ink-3">{t.node.ply === 0 ? (fen === START_FEN ? 'Starting position' : 'Set-up position') : book ? 'No named opening for this line' : 'Opening names loading…'}</span>
          )}
        </div>
        <Tabs
          className="min-h-0 flex-1"
          tabs={[
            {
              id: 'moves',
              label: 'Moves',
              content: (
                <div className="flex h-full flex-col">
                  <MoveList tree={t.tree} current={t.cursor} onSelect={t.select} className="min-h-[120px] flex-1" />
                  {nodeTools}
                </div>
              ),
            },
            {
              id: 'position',
              label: 'Position',
              content: <PositionPanel fen={fen} chars={chars} graph={graphPoints} currentPly={t.node.ply} onSelectPly={(ply) => { const line = mainlineFrom(t.tree); const id = line[ply]; if (id) t.select(id); }} bestLine={top ? pvToSan(fen, top.pv, 8).join(' ') : null} />,
            },
            {
              id: 'tools',
              label: 'FEN & PGN',
              content: (
                <ToolsPanel
                  fen={fen}
                  pgn={pgn}
                  onLoadTree={(tree, h) => {
                    t.load(tree);
                    setHeaders(h);
                    setGameId(null);
                    setSessionId(null);
                  }}
                  onOpenSession={(id) => navigate(`/analysis?session=${id}`)}
                />
              ),
            },
          ]}
        />
      </div>
      <Dialog open={editing} onOpenChange={setEditing} title="Set up a position" wide>
        <PositionEditor
          initialFen={fen}
          onCancel={() => setEditing(false)}
          onDone={(f) => {
            setEditing(false);
            t.load(createTree(f));
            setHeaders({});
            setSessionId(null);
          }}
        />
      </Dialog>
    </div>
  );
}

function PositionPanel({ fen, chars, graph, currentPly, onSelectPly, bestLine }: { fen: string; chars: ReturnType<typeof characteristics>; graph: EvalPoint[]; currentPly: number; onSelectPly: (p: number) => void; bestLine: string | null }) {
  const [note, setNote] = useState('');
  const castle = { 'castled-short': 'castled short', 'castled-long': 'castled long', 'can-castle': 'can still castle', 'cannot-castle': 'cannot castle' };
  const pawnLine = (c: 'w' | 'b') => {
    const p = chars.pawns[c];
    const bits = [
      p.passed.length ? `passed ${p.passed.join(', ')}` : null,
      p.isolated.length ? `isolated on ${p.isolated.join(', ')}` : null,
      p.doubled.length ? `doubled on ${p.doubled.join(', ')}` : null,
      `${p.islands} island${p.islands === 1 ? '' : 's'}`,
    ].filter(Boolean);
    return bits.join('; ');
  };
  return (
    <div className="flex flex-col gap-3 px-3 py-3 text-sm">
      <div>
        <div className="mb-1 text-xs text-ink-3">Evaluation along the main line (filled in as positions are analysed)</div>
        <EvalGraph points={graph} current={currentPly} onSelect={onSelectPly} />
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
        <dt className="text-ink-3">Material</dt>
        <dd className="tabular">
          White {chars.material.w}, Black {chars.material.b}
          {chars.material.imbalance.length > 0 && <span className="text-ink-2"> — {chars.material.imbalance.join(', ')}</span>}
        </dd>
        <dt className="text-ink-3">White pawns</dt>
        <dd>{pawnLine('w')}</dd>
        <dt className="text-ink-3">Black pawns</dt>
        <dd>{pawnLine('b')}</dd>
        <dt className="text-ink-3">Kings</dt>
        <dd>White {castle[chars.castling.w]}; Black {castle[chars.castling.b]}</dd>
        <dt className="text-ink-3">Open files</dt>
        <dd>{chars.openFiles.length ? chars.openFiles.join(', ') : 'none'}</dd>
        <dt className="text-ink-3">Bishop pair</dt>
        <dd>{chars.bishopPair.w && chars.bishopPair.b ? 'both sides' : chars.bishopPair.w ? 'White' : chars.bishopPair.b ? 'Black' : 'neither side'}</dd>
        <dt className="text-ink-3">Legal moves</dt>
        <dd className="tabular">White {chars.mobility.w}, Black {chars.mobility.b}</dd>
        {bestLine && (
          <>
            <dt className="text-ink-3">Engine line</dt>
            <dd className="notation">{bestLine}</dd>
          </>
        )}
      </dl>
      <div className="flex gap-2 border-t border-rule pt-3">
        <Input placeholder="Note for this bookmark (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
        <Button
          icon={<Bookmark className="h-3.5 w-3.5" />}
          onClick={async () => {
            const r = await applyEffects([put('bookmarks', { id: newId('bm'), fen, note: note.trim(), tags: [], createdAt: Date.now() })]);
            if (r.ok) {
              setNote('');
              toast('Position bookmarked.', 'success');
            }
          }}
        >
          Bookmark
        </Button>
      </div>
    </div>
  );
}

function ToolsPanel({ fen, pgn, onLoadTree, onOpenSession }: { fen: string; pgn: string; onLoadTree: (t: MoveTree, h: Record<string, string>) => void; onOpenSession: (id: string) => void }) {
  const [input, setInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const sessions = useLiveQuery(() => db.sessions.orderBy('updatedAt').reverse().limit(30).toArray(), []);
  const bookmarks = useLiveQuery(() => db.bookmarks.orderBy('createdAt').reverse().limit(30).toArray(), []);
  const navigate = useNavigate();
  const load = () => {
    setError(null);
    const text = input.trim();
    if (!text) return;
    const v = validateFen(text);
    if (v.valid) {
      onLoadTree(createTree(v.fen), {});
      setInput('');
      return;
    }
    const r = parseSinglePgn(text);
    if (r.ok) {
      onLoadTree(r.game.tree, r.game.headers);
      setInput('');
    } else setError(`Not a valid FEN or PGN. ${r.error}`);
  };
  return (
    <div className="flex flex-col gap-4 px-3 py-3 text-sm">
      <div>
        <div className="mb-1 flex items-center justify-between">
          <span className="text-xs text-ink-3">FEN</span>
          <IconButton label="Copy FEN" size="sm" onClick={() => copyText(fen)}><Copy className="h-3.5 w-3.5" /></IconButton>
        </div>
        <code className="block rounded-sm bg-surface-2 px-2 py-1.5 text-xs break-all">{fen}</code>
      </div>
      <div>
        <div className="mb-1 flex items-center justify-between">
          <span className="text-xs text-ink-3">PGN of this analysis</span>
          <span className="flex gap-1">
            <IconButton label="Copy PGN" size="sm" onClick={() => copyText(pgn)}><Copy className="h-3.5 w-3.5" /></IconButton>
            <IconButton label="Download PGN" size="sm" onClick={() => downloadText('analysis.pgn', pgn, 'application/x-chess-pgn')}><Download className="h-3.5 w-3.5" /></IconButton>
          </span>
        </div>
        <pre className="max-h-40 overflow-auto rounded-sm bg-surface-2 px-2 py-1.5 text-xs whitespace-pre-wrap">{pgn}</pre>
      </div>
      <div>
        <label className="mb-1 block text-xs text-ink-3" htmlFor="load-input">Load a FEN or PGN (replaces the current board)</label>
        <Textarea id="load-input" rows={4} value={input} onChange={(e) => setInput(e.target.value)} placeholder="Paste here" />
        {error && <p className="mt-1 text-xs text-blunder">{error}</p>}
        <div className="mt-2 flex gap-2">
          <Button icon={<FileUp className="h-3.5 w-3.5" />} onClick={load}>Load</Button>
          <Button variant="ghost" onClick={() => onLoadTree(createTree(START_FEN), {})}>New board</Button>
        </div>
      </div>
      <div>
        <div className="mb-1 text-xs text-ink-3">Saved analyses</div>
        {sessions && sessions.length === 0 && <p className="text-ink-3">None yet. Use “Save analysis” above.</p>}
        <ul className="divide-y divide-rule">
          {sessions?.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-2 py-1">
              <button type="button" className="truncate text-left hover:underline" onClick={() => onOpenSession(s.id)}>{s.name}</button>
              <span className="flex items-center gap-1 text-xs text-ink-3">
                {new Date(s.updatedAt).toLocaleDateString()}
                <IconButton label={`Delete ${s.name}`} size="sm" onClick={() => void applyEffects([del('sessions', s.id)])}><Trash2 className="h-3.5 w-3.5" /></IconButton>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <div className="mb-1 text-xs text-ink-3">Bookmarked positions</div>
        {bookmarks && bookmarks.length === 0 && <p className="text-ink-3">None yet. Bookmark a position from the Position tab.</p>}
        <ul className="divide-y divide-rule">
          {bookmarks?.map((b) => (
            <li key={b.id} className="flex items-center justify-between gap-2 py-1">
              <button type="button" className="min-w-0 truncate text-left hover:underline" onClick={() => navigate(`/analysis?fen=${encodeURIComponent(b.fen)}`)}>{b.note || b.fen}</button>
              <IconButton label="Delete bookmark" size="sm" onClick={() => void applyEffects([del('bookmarks', b.id)])}><Trash2 className="h-3.5 w-3.5" /></IconButton>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
