import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Flag, Handshake, Lightbulb, RotateCcw, Undo2, Swords, ClipboardCheck } from 'lucide-react';
import { Chess } from 'chess.js';
import { Board } from '@/board/Board';
import { MoveList } from '@/board/MoveList';
import { CapturedBar } from '@/board/CapturedBar';
import { useTree } from '@/board/useTree';
import { useDocumentTitle } from '@/app/hooks';
import { createTree, mainlineFrom, ROOT, type MoveTree } from '@/domain/tree/moveTree';
import { START_FEN, gameStatus, positionKey, sideToMove, validateFen, describeStatus, resultOfStatus, type GameStatus } from '@/domain/chess/position';
import { writePgn } from '@/domain/pgn/write';
import { parseSinglePgn } from '@/domain/pgn/parse';
import { getEngine } from '@/engine/pool';
import { LEVELS, TIME_CONTROLS } from './levels';
import { Button, Field, Select, Switch, cx, Input } from '@/ui/primitives';
import { importPgnText, localDay } from '@/services/imports';
import { useReviewQueue } from '@/services/review';
import { db } from '@/data/db';
import { applyEffects, put, del } from '@/data/effects';
import { usePrefs } from '@/state/prefs';
import { toast } from '@/state/toast';
import { loadOpeningBook, type OpeningBook } from '@/domain/openings/openings';
import { useMoveCoach } from '@/features/coach/useMoveCoach';
import { CoachPanel } from '@/features/coach/CoachPanel';
import { celebrateGrade } from '@/fx/celebrate';
import { emitFx, squareCenter, centerOf } from '@/fx/bus';
import { useProgress } from '@/state/progress';

type Opponent = 'computer' | 'human';
interface Setup {
  opponent: Opponent;
  color: 'w' | 'b' | 'random';
  level: number;
  tc: string;
  practice: boolean;
  startFen: string;
  autoFlip: boolean;
  openingId: string;
}
interface Live {
  setup: Setup;
  userColor: 'w' | 'b';
  clocks: { w: number; b: number } | null; // ms
  inc: number;
  ended: null | { result: '1-0' | '0-1' | '1/2-1/2'; reason: string };
  startedAt: number;
  savedGameId: string | null;
}

const DEFAULT_SETUP: Setup = { opponent: 'computer', color: 'w', level: 4, tc: 'none', practice: true, startFen: START_FEN, autoFlip: false, openingId: '' };
const CURRENT_KEY = 'play:current';

let reqSeq = 0;

export function PlayPage() {
  useDocumentTitle('Play');
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const prefs = usePrefs((s) => s.prefs);
  const [setup, setSetup] = useState<Setup>(() => {
    const fen = params.get('fen');
    const v = fen ? validateFen(fen) : null;
    return { ...DEFAULT_SETUP, startFen: v?.valid ? v.fen : START_FEN, color: v?.valid ? sideToMove(v.fen) : 'w' };
  });
  const [live, setLive] = useState<Live | null>(null);
  const [resume, setResume] = useState<{ live: Live; tree: MoveTree } | null>(null);
  const [thinking, setThinking] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [book, setBook] = useState<OpeningBook | null>(null);
  const t = useTree();
  const [, force] = useState(0);
  const turnStart = useRef<number>(Date.now());
  const boardEl = useRef<HTMLDivElement | null>(null);
  const coachOn = usePrefs((s) => s.prefs.coach);
  const coach = useMoveCoach(coachOn);

  useEffect(() => {
    void db.meta.get(CURRENT_KEY).then((r) => {
      const v = r?.value as { live: Live; tree: MoveTree } | undefined;
      if (v?.live && !v.live.ended) setResume(v);
    });
    loadOpeningBook().then(setBook, () => setBook(null));
  }, []);

  const line = useMemo(() => mainlineFrom(t.tree), [t.tree]);
  const lastId = line[line.length - 1]!;
  const fen = t.tree.nodes[lastId]!.fen;
  const viewingFen = t.node.fen;
  const atEnd = t.cursor === lastId;
  const turn = sideToMove(fen);
  const history = useMemo(() => line.map((id) => positionKey(t.tree.nodes[id]!.fen)), [line, t.tree]);
  const status: GameStatus = gameStatus(fen, history);

  const persist = useCallback((l: Live, tree: MoveTree) => {
    void applyEffects([put('meta', { key: CURRENT_KEY, value: { live: l, tree } })]);
  }, []);

  const finish = useCallback(
    async (l: Live, tree: MoveTree, result: '1-0' | '0-1' | '1/2-1/2', reason: string) => {
      const ended = { ...l, ended: { result, reason } };
      setLive(ended);
      setThinking(false);
      getEngine('play').cancelAll();
      if (l.setup.opponent === 'computer' && mainlineFrom(tree).length >= 3) {
        const won = result === (l.userColor === 'w' ? '1-0' : '0-1');
        const xp = useProgress.getState().award({ kind: 'game', won, level: l.setup.level });
        const c = centerOf(boardEl.current);
        if (won) emitFx({ type: 'burst', preset: 'solveBig', x: c.x, y: c.y }, { type: 'sound', name: 'solve' }, { type: 'label', text: 'Victory!', x: c.x, y: c.y - 20, tone: 'gold', size: 'lg' });
        emitFx({ type: 'label', text: `+${xp} XP`, x: c.x, y: c.y + 24, tone: 'accent', size: 'md' });
      }
      const lvl = LEVELS[l.setup.level - 1]!;
      const tcObj = TIME_CONTROLS.find((x) => x.id === l.setup.tc)!;
      const comp = `ChessLab computer (level ${lvl.level})`;
      const you = prefs.usernames.lichess || prefs.usernames.chesscom || prefs.usernames.other[0] || 'You';
      const d = new Date(l.startedAt);
      const headers: Record<string, string> = {
        Event: l.setup.opponent === 'computer' ? 'ChessLab practice game' : 'ChessLab local game',
        Site: 'ChessLab',
        Date: `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`,
        Round: '-',
        White: l.setup.opponent === 'human' ? 'White player' : l.userColor === 'w' ? you : comp,
        Black: l.setup.opponent === 'human' ? 'Black player' : l.userColor === 'b' ? you : comp,
        Termination: reason,
        TimeControl: tcObj.base === null ? '-' : `${tcObj.base}+${tcObj.inc}`,
        UTCTime: d.toISOString().slice(11, 19),
        PlyCount: String(mainlineFrom(tree).length - 1),
      };
      const pgn = writePgn(headers, tree, result);
      await applyEffects([del('meta', CURRENT_KEY)]);
      if (mainlineFrom(tree).length < 3) return;
      try {
        const s = await importPgnText(pgn, 'played', 'Played in ChessLab', () => {});
        const g = await db.games.where('importId').equals(s.importId).first();
        if (g) {
          if (l.setup.opponent === 'computer') await db.games.update(g.id, { userColor: l.userColor });
          setLive((x) => (x ? { ...x, savedGameId: g.id } : x));
        }
        await applyEffects([put('activity', { at: Date.now(), day: localDay(), kind: 'game', seconds: Math.round((Date.now() - l.startedAt) / 1000), refId: g?.id ?? null })]);
      } catch (e) {
        toast(`The game could not be saved: ${(e as Error).message}`, 'error');
      }
    },
    [prefs.usernames],
  );

  // Detect game end after every move.
  useEffect(() => {
    if (!live || live.ended) return;
    if (status.kind !== 'ongoing') void finish(live, t.tree, resultOfStatus(status) as '1-0', describeStatus(status));
  }, [status, live, finish, t.tree]);

  // Clock ticking.
  useEffect(() => {
    if (!live?.clocks || live.ended) return;
    const id = setInterval(() => {
      const elapsed = Date.now() - turnStart.current;
      const left = live.clocks![turn] - elapsed;
      if (left <= 0) {
        const opp = turn === 'w' ? 'b' : 'w';
        const insufficient = new Chess(fen).board().flat().filter((p) => p && p.color === opp && p.type !== 'k').every((p) => p!.type === 'n' || p!.type === 'b') && new Chess(fen).board().flat().filter((p) => p && p.color === opp && p.type !== 'k').length <= 1;
        void finish({ ...live, clocks: { ...live.clocks!, [turn]: 0 } }, t.tree, insufficient ? '1/2-1/2' : turn === 'w' ? '0-1' : '1-0', insufficient ? 'Time forfeit, but the opponent cannot mate' : `${turn === 'w' ? 'White' : 'Black'} lost on time`);
      } else force((n) => n + 1);
    }, 200);
    return () => clearInterval(id);
  }, [live, turn, fen, finish, t.tree]);

  const onMoveMade = useCallback(
    (uci: string, l: Live) => {
      const mover = sideToMove(fen);
      let clocks = l.clocks;
      if (clocks) {
        const used = Date.now() - turnStart.current;
        clocks = { ...clocks, [mover]: Math.max(0, clocks[mover] - used) + l.inc * 1000 };
      }
      turnStart.current = Date.now();
      const nl = { ...l, clocks };
      setLive(nl);
      t.dispatch({ type: 'select', id: lastId });
      t.dispatch({ type: 'play', uci });
      setHint(null);
      if (l.setup.opponent === 'computer' && mover === l.userColor) {
        const orient = l.userColor === 'w' ? 'white' : 'black';
        void coach.grade(fen, uci).then((g) => {
          if (g) celebrateGrade(squareCenter(boardEl.current, g.square, orient), g.grade, g.combo, g.xp);
        });
      } else emitFx({ type: 'sound', name: uci.length === 5 || isCapture(fen, uci) ? 'capture' : 'move' });
      return nl;
    },
    [fen, lastId, t, coach],
  );

  // Computer reply.
  useEffect(() => {
    if (!live || live.ended || live.setup.opponent !== 'computer' || turn === live.userColor || status.kind !== 'ongoing') return;
    const lvl = LEVELS[live.setup.level - 1]!;
    const id = `play${++reqSeq}`;
    let movetime = lvl.limits.movetime;
    if (live.clocks && movetime) movetime = Math.max(50, Math.min(movetime, live.clocks[turn] / 30));
    setThinking(true);
    let cancelled = false;
    const startedAt = Date.now();
    void getEngine('play')
      .bestMove(fen, movetime ? { movetime } : { depth: lvl.limits.depth }, id, lvl.skill)
      .then((out) => {
        if (cancelled) return;
        setThinking(false);
        if (out.status === 'complete' && out.snapshot.bestMove) {
          // Short, readable pause for very fast levels so moves don't appear instantly.
          const wait = Math.max(0, 350 - (Date.now() - startedAt));
          setTimeout(() => {
            if (cancelled) return;
            const nl = onMoveMade(out.snapshot.bestMove!, live);
            void nl;
          }, wait);
        } else if (out.status === 'failed') toast(`The engine failed: ${out.error}`, 'error');
      });
    return () => {
      cancelled = true;
      getEngine('play').cancel(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fen, live?.ended, live?.setup.opponent, live?.userColor]);

  // Let the coach analyse the position while the user thinks.
  useEffect(() => {
    if (live && !live.ended && live.setup.opponent === 'computer' && turn === live.userColor && status.kind === 'ongoing') coach.prepare(fen);
  }, [fen, live, turn, status.kind, coach]);

  // Persist after each move so a reload can resume.
  useEffect(() => {
    if (live && !live.ended) persist(live, t.tree);
  }, [t.tree, live, persist]);

  const start = () => {
    const userColor = setup.color === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : setup.color;
    const tc = TIME_CONTROLS.find((x) => x.id === setup.tc)!;
    let tree = createTree(setup.startFen);
    if (setup.openingId && book) {
      const entry = book.entries[Number(setup.openingId)];
      if (entry) {
        let at = ROOT as string;
        for (const u of entry.uci) {
          const c = new Chess(tree.nodes[at]!.fen);
          const mv = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] as never });
          const id = `n${tree.nextId}`;
          tree = { ...tree, nextId: tree.nextId + 1, nodes: { ...tree.nodes, [at]: { ...tree.nodes[at]!, children: [id] }, [id]: { id, parent: at, children: [], ply: tree.nodes[at]!.ply + 1, fen: c.fen(), san: mv.san, uci: u, comment: '', nags: [], shapes: [], clock: null } } };
          at = id;
        }
      }
    }
    t.load(tree);
    const last = mainlineFrom(tree).at(-1)!;
    t.select(last);
    turnStart.current = Date.now();
    getEngine('play').newGame();
    coach.reset();
    const l: Live = { setup, userColor, clocks: tc.base === null ? null : { w: tc.base * 1000, b: tc.base * 1000 }, inc: tc.inc, ended: null, startedAt: Date.now(), savedGameId: null };
    setLive(l);
    setResume(null);
  };

  const orientation: 'white' | 'black' = live ? (live.setup.opponent === 'human' && live.setup.autoFlip ? (turn === 'w' ? 'white' : 'black') : live.userColor === 'w' ? 'white' : 'black') : setup.color === 'b' ? 'black' : 'white';
  const canMove = live && !live.ended && atEnd && (live.setup.opponent === 'human' || turn === live.userColor) && !thinking;

  const takeback = () => {
    if (!live) return;
    // Undo the computer's reply and the user's move, or just one ply in local play.
    const plies = live.setup.opponent === 'computer' ? (turn === live.userColor ? 2 : 1) : 1;
    let id = lastId;
    for (let i = 0; i < plies && t.tree.nodes[id]!.parent; i++) id = t.tree.nodes[id]!.parent!;
    if (id === lastId) return;
    const firstRemoved = mainlineFrom(t.tree, id)[1];
    if (firstRemoved) t.dispatch({ type: 'delete', id: firstRemoved });
    getEngine('play').cancelAll();
    setThinking(false);
    coach.clearLatest();
    turnStart.current = Date.now();
  };

  const askHint = async () => {
    const out = await getEngine('analysis').analyze({ id: `hint${++reqSeq}`, fen, limits: { depth: 14 }, multipv: 1, priority: 'interactive' });
    if (out.status === 'complete') setHint(out.snapshot.bestMove);
  };

  const offerDraw = async () => {
    if (!live) return;
    if (live.setup.opponent === 'human') {
      void finish(live, t.tree, '1/2-1/2', 'Draw agreed');
      return;
    }
    const plyCount = line.length - 1;
    const out = await getEngine('analysis').analyze({ id: `draw${++reqSeq}`, fen, limits: { depth: 12 }, multipv: 1, priority: 'interactive' });
    const s = out.status === 'complete' ? out.snapshot.lines[0]?.score : null;
    const compColor = live.userColor === 'w' ? 'b' : 'w';
    const compCp = s?.kind === 'cp' ? (compColor === 'w' ? s.cp : -s.cp) : null;
    if (plyCount >= 60 && compCp !== null && compCp <= 30) void finish(live, t.tree, '1/2-1/2', 'Draw agreed');
    else toast('The computer declines the draw. It accepts after move 30 when it does not think it is better.');
  };

  const fmt = (ms: number) => {
    const s = Math.max(0, Math.ceil(ms / 1000));
    return s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };
  const clockFor = (c: 'w' | 'b') => {
    if (!live?.clocks) return null;
    const base = live.clocks[c];
    return live.ended || c !== turn ? base : base - (Date.now() - turnStart.current);
  };
  const Clock = ({ c }: { c: 'w' | 'b' }) => {
    const v = clockFor(c);
    if (v === null) return null;
    return <span className={cx('rounded-sm px-2 py-0.5 font-semibold tabular', c === turn && !live?.ended ? 'bg-ink text-bg' : 'bg-surface-2 text-ink-2', v < 20000 && c === turn && 'bg-blunder text-white')}>{fmt(v)}</span>;
  };
  // Keep the coach's badge on the user's move until the reply lands on that square.
  const badge = useMemo(() => {
    const g = coach.latest;
    if (!g || !coachOn) return null;
    if (viewingFen === g.fenAfter) return { square: g.square, grade: g.grade, id: g.id };
    const at = line.find((id) => t.tree.nodes[id]!.fen === g.fenAfter);
    const child = at ? t.tree.nodes[at]!.children[0] : undefined;
    if (child && t.cursor === child && t.tree.nodes[child]!.uci?.slice(2, 4) !== g.square) return { square: g.square, grade: g.grade, id: g.id };
    return null;
  }, [coach.latest, coachOn, viewingFen, line, t.tree, t.cursor]);
  const top = orientation === 'white' ? 'b' : 'w';
  const bottom = top === 'w' ? 'b' : 'w';
  const nameOf = (c: 'w' | 'b') => (!live ? '' : live.setup.opponent === 'human' ? (c === 'w' ? 'White' : 'Black') : c === live.userColor ? 'You' : `Computer, level ${live.setup.level}`);

  return (
    <div className="flex h-full min-h-0 flex-col lg:flex-row">
      <div className="flex flex-col items-center gap-1 p-2 md:p-4 lg:w-[min(58%,calc(100vh-40px))] lg:shrink-0">
        <div className="w-full max-w-[min(100%,calc(100vh-130px))]">
          <div className="flex items-center justify-between"><CapturedBar fen={viewingFen} color={top} name={nameOf(top)} /><Clock c={top} /></div>
          <Board
            fen={viewingFen}
            orientation={orientation}
            lastMove={t.node.uci}
            interactive={canMove ? (live!.setup.opponent === 'human' ? 'turn' : live!.userColor === 'w' ? 'white' : 'black') : 'none'}
            onMove={(uci) => live && onMoveMade(uci, live)}
            autoShapes={hint ? [{ orig: hint.slice(0, 2) as never, dest: hint.slice(2, 4) as never, brush: 'green' }] : []}
            badge={badge}
            onElement={(el) => (boardEl.current = el)}
          />
          <div className="flex items-center justify-between"><CapturedBar fen={viewingFen} color={bottom} name={nameOf(bottom)} /><Clock c={bottom} /></div>
        </div>
      </div>
      <div className="flex min-h-[380px] min-w-0 flex-1 flex-col border-rule bg-surface lg:border-l">
        {!live || live.ended ? (
          <div className="flex flex-col gap-4 overflow-y-auto px-4 py-4">
            {live?.ended && live.setup.opponent === 'computer' && (coach.latest || coach.pending) && (
              <div className="-mx-4 -mt-4">
                <CoachPanel latest={coach.latest} pending={coach.pending} session={coach.session} />
              </div>
            )}
            {live?.ended && (
              <div className="border-b border-rule pb-4">
                <p className="text-md font-semibold">{live.ended.result === '1/2-1/2' ? 'Draw' : live.ended.result === (live.userColor === 'w' ? '1-0' : '0-1') && live.setup.opponent === 'computer' ? 'You won' : live.setup.opponent === 'computer' ? 'You lost' : `${live.ended.result === '1-0' ? 'White' : 'Black'} won`} <span className="font-normal text-ink-2">— {live.ended.reason}</span></p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {live.savedGameId && <Button variant="primary" icon={<ClipboardCheck className="h-4 w-4" />} onClick={() => { useReviewQueue.getState().enqueue([live.savedGameId!]); navigate(`/review/${live.savedGameId}`); }}>Review this game</Button>}
                  {live.savedGameId && <Button onClick={() => navigate(`/analysis?game=${live.savedGameId}`)}>Analyse</Button>}
                </div>
                {live.savedGameId && <p className="mt-2 text-xs text-ink-3">Saved to your library.</p>}
              </div>
            )}
            {resume && !live && (
              <div className="flex items-center justify-between gap-2 border-b border-rule pb-4 text-sm">
                <span>You have an unfinished game from {new Date(resume.live.startedAt).toLocaleString()}.</span>
                <span className="flex gap-2">
                  <Button
                    variant="primary"
                    onClick={() => {
                      coach.reset();
                      t.load(resume.tree);
                      t.select(mainlineFrom(resume.tree).at(-1)!);
                      turnStart.current = Date.now();
                      setLive(resume.live);
                      setSetup(resume.live.setup);
                      setResume(null);
                    }}
                  >
                    Resume
                  </Button>
                  <Button variant="ghost" onClick={() => { setResume(null); void applyEffects([del('meta', CURRENT_KEY)]); }}>Discard</Button>
                </span>
              </div>
            )}
            <h2 className="text-sm font-semibold">New game</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Opponent">
                <Select value={setup.opponent} onChange={(e) => setSetup({ ...setup, opponent: e.target.value as Opponent })}>
                  <option value="computer">Computer</option>
                  <option value="human">Two players on this device</option>
                </Select>
              </Field>
              {setup.opponent === 'computer' && (
                <Field label="You play">
                  <Select value={setup.color} onChange={(e) => setSetup({ ...setup, color: e.target.value as Setup['color'] })}>
                    <option value="w">White</option>
                    <option value="b">Black</option>
                    <option value="random">Random</option>
                  </Select>
                </Field>
              )}
              {setup.opponent === 'computer' && (
                <Field label={`Computer level ${setup.level}`} hint={LEVELS[setup.level - 1]!.description}>
                  <input type="range" min={1} max={10} value={setup.level} onChange={(e) => setSetup({ ...setup, level: Number(e.target.value) })} aria-label="Computer level" className="accent-[color:var(--accent)]" />
                </Field>
              )}
              <Field label="Clock">
                <Select value={setup.tc} onChange={(e) => setSetup({ ...setup, tc: e.target.value })}>
                  {TIME_CONTROLS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
                </Select>
              </Field>
              <Field label="Start from an opening" hint="Both sides' first moves are played for you.">
                <OpeningPicker book={book} value={setup.openingId} onChange={(v) => setSetup({ ...setup, openingId: v, startFen: START_FEN })} />
              </Field>
              <Field label="Start from a position (FEN)">
                <Input value={setup.startFen === START_FEN ? '' : setup.startFen} placeholder="Standard starting position" onChange={(e) => { const v = validateFen(e.target.value); setSetup({ ...setup, startFen: v.valid ? v.fen : START_FEN, openingId: '' }); }} />
              </Field>
            </div>
            {setup.opponent === 'computer' ? (
              <Switch checked={setup.practice} onChange={(v) => setSetup({ ...setup, practice: v })} label="Practice mode (takebacks and hints allowed)" />
            ) : (
              <Switch checked={setup.autoFlip} onChange={(v) => setSetup({ ...setup, autoFlip: v })} label="Turn the board after each move" />
            )}
            <div><Button variant="primary" icon={<Swords className="h-4 w-4" />} onClick={start}>Start game</Button></div>
            <p className="text-xs text-ink-3">Levels change Stockfish's skill setting and thinking time. They are not rating estimates.</p>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between border-b border-rule px-3 py-2 text-sm">
              <span>{thinking ? 'Computer is thinking…' : status.kind === 'ongoing' ? `${turn === 'w' ? 'White' : 'Black'} to move${status.inCheck ? ' — check' : ''}` : describeStatus(status)}</span>
              <span className="text-xs text-ink-3">{live.setup.opponent === 'computer' ? `Level ${live.setup.level}${live.setup.practice ? ', practice' : ''}` : 'Local game'}</span>
            </div>
            {live.setup.opponent === 'computer' && <CoachPanel latest={coach.latest} pending={coach.pending} session={coach.session} />}
            <MoveList tree={t.tree} current={t.cursor} onSelect={t.select} className="min-h-[120px] flex-1" empty="Make your first move." />
            {!atEnd && <button type="button" className="border-t border-rule px-3 py-1.5 text-left text-xs text-accent hover:underline" onClick={() => t.select(lastId)}>You are looking at an earlier position. Return to the current one.</button>}
            <div className="flex flex-wrap gap-2 border-t border-rule px-3 py-2">
              {(live.setup.practice || live.setup.opponent === 'human') && <Button size="sm" icon={<Undo2 className="h-3.5 w-3.5" />} onClick={takeback} disabled={line.length <= 1}>Take back</Button>}
              {live.setup.practice && live.setup.opponent === 'computer' && <Button size="sm" icon={<Lightbulb className="h-3.5 w-3.5" />} onClick={askHint} disabled={!canMove}>Hint</Button>}
              {status.kind === 'ongoing' && status.claimable.length > 0 && <Button size="sm" onClick={() => void finish(live, t.tree, '1/2-1/2', status.claimable.includes('threefold-repetition') ? 'Draw claimed by threefold repetition' : 'Draw claimed under the 50-move rule')}>Claim draw</Button>}
              <Button size="sm" icon={<Handshake className="h-3.5 w-3.5" />} onClick={offerDraw}>{live.setup.opponent === 'human' ? 'Agree draw' : 'Offer draw'}</Button>
              <Button size="sm" variant="danger" icon={<Flag className="h-3.5 w-3.5" />} onClick={() => void finish(live, t.tree, live.setup.opponent === 'human' ? (turn === 'w' ? '0-1' : '1-0') : live.userColor === 'w' ? '0-1' : '1-0', `${live.setup.opponent === 'human' ? (turn === 'w' ? 'White' : 'Black') : 'You'} resigned`)}>Resign</Button>
              <Button size="sm" variant="ghost" icon={<RotateCcw className="h-3.5 w-3.5" />} onClick={() => { setLive(null); void applyEffects([del('meta', CURRENT_KEY)]); }}>Abandon</Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function OpeningPicker({ book, value, onChange }: { book: OpeningBook | null; value: string; onChange: (v: string) => void }) {
  const [q, setQ] = useState('');
  const options = useMemo(() => {
    if (!book) return [];
    const needle = q.toLowerCase();
    return book.entries
      .map((e, i) => ({ e, i }))
      .filter(({ e }) => !needle || e.name.toLowerCase().includes(needle) || e.eco.toLowerCase() === needle)
      .slice(0, 60);
  }, [book, q]);
  if (!book) return <Select disabled><option>Opening names unavailable</option></Select>;
  return (
    <div className="flex flex-col gap-1">
      <Input placeholder="Filter, e.g. Najdorf or B90" value={q} onChange={(e) => setQ(e.target.value)} />
      <Select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Normal start</option>
        {options.map(({ e, i }) => <option key={i} value={String(i)}>{e.eco} {e.name}</option>)}
      </Select>
    </div>
  );
}

function isCapture(fen: string, uci: string): boolean {
  try {
    return Boolean(new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] as never }).captured);
  } catch {
    return false;
  }
}

export { parseSinglePgn };
