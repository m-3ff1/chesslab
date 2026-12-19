import { create } from 'zustand';
import { Chess } from 'chess.js';
import { db } from '@/data/db';
import { applyEffects, put, type Effect } from '@/data/effects';
import { parseSinglePgn } from '@/domain/pgn/parse';
import { mainlineFrom } from '@/domain/tree/moveTree';
import { buildReview, observationsFromReview, type PositionEval } from '@/domain/review/review';
import { loadOpeningBook, identifyOpening, isBookPosition } from '@/domain/openings/openings';
import { analyzeCached, getEngine } from '@/engine/pool';
import { REVIEW_LIMITS } from '@/data/prefs';
import { usePrefs } from '@/state/prefs';
import { localDay } from './imports';
import type { ReviewRecord } from '@/data/models';
import type { Score } from '@/domain/eval/score';

interface QueueState {
  queue: string[];
  current: { gameId: string; done: number; total: number } | null;
  lastError: string | null;
  enqueue: (ids: string[]) => void;
  cancel: () => void;
}

let cancelled = false;
let running = false;

export const useReviewQueue = create<QueueState>((set, get) => ({
  queue: [],
  current: null,
  lastError: null,
  enqueue: (ids) => {
    const q = [...get().queue, ...ids.filter((id) => !get().queue.includes(id) && get().current?.gameId !== id)];
    set({ queue: q });
    void db.games.where('id').anyOf(ids).modify({ analysis: 'queued' });
    void run();
  },
  cancel: () => {
    cancelled = true;
    const q = get().queue;
    set({ queue: [] });
    void db.games.where('id').anyOf(q).modify({ analysis: 'none' });
    getEngine('batch').cancelAll();
  },
}));

function terminalEval(fen: string): PositionEval | null {
  const c = new Chess(fen);
  if (c.isCheckmate()) return { score: { kind: 'mate', moves: 0, winner: c.turn() === 'w' ? 'b' : 'w' }, bestUci: null, pv: [], depth: 99 };
  if (c.isStalemate() || c.isInsufficientMaterial()) return { score: { kind: 'cp', cp: 0 }, bestUci: null, pv: [], depth: 99 };
  return null;
}

function incrementOf(tc: string | undefined): { base: number | null; inc: number } {
  const m = /^(\d+)(?:\+(\d+))?$/.exec(tc ?? '');
  return m ? { base: Number(m[1]), inc: Number(m[2] ?? 0) } : { base: null, inc: 0 };
}

/** Reviews one game. Returns null when cancelled; throws on engine failure. */
export async function reviewGame(gameId: string, onProgress: (done: number, total: number) => void): Promise<ReviewRecord | null> {
  const game = await db.games.get(gameId);
  if (!game) throw new Error('Game not found.');
  const parsed = parseSinglePgn(game.pgn);
  if (!parsed.ok) throw new Error(parsed.error);
  const tree = parsed.game.tree;
  const line = mainlineFrom(tree).map((id) => tree.nodes[id]!);
  const fens = line.map((n) => n.fen);
  const preset = REVIEW_LIMITS[usePrefs.getState().prefs.review.preset];
  const limits = { depth: preset.depth, movetime: preset.movetime };
  const evals: PositionEval[] = [];
  const book = await loadOpeningBook().catch(() => null);
  for (let i = 0; i < fens.length; i++) {
    if (cancelled) return null;
    const term = terminalEval(fens[i]!);
    if (term) evals.push(term);
    else {
      const out = await analyzeCached('batch', { id: `rv-${gameId}-${i}`, fen: fens[i]!, limits, multipv: 1, priority: 'batch' });
      if (out.status === 'cancelled') return null;
      if (out.status === 'failed') throw new Error(out.error);
      const l = out.snapshot.lines[0];
      if (!l) throw new Error(`No evaluation for position ${i}.`);
      evals.push({ score: l.score as Score, bestUci: out.snapshot.bestMove, pv: l.pv, depth: l.depth });
    }
    onProgress(i + 1, fens.length);
  }
  const { base, inc } = incrementOf(game.timeControl);
  const opening = book ? identifyOpening(book, fens) : null;
  const review = buildReview({
    gameId,
    startFen: fens[0]!,
    moves: line.slice(1).map((n) => ({ uci: n.uci!, san: n.san!, clock: n.clock })),
    evals,
    isBook: (fen) => (book ? isBookPosition(book, fen) : false),
    openingName: opening ? `${opening.entry.eco} ${opening.entry.name}` : game.opening || null,
    increment: inc,
    engine: getEngine('batch').engineName,
    limits: `depth ${limits.depth} / ${limits.movetime} ms`,
    now: Date.now(),
  });
  const mistakes = review.moves.filter((m) => (game.userColor ? m.mover === game.userColor : true) && (m.classification === 'mistake' || m.classification === 'blunder')).length;
  const observations = game.userColor ? observationsFromReview(review, game.userColor, base) : [];
  // Replace observations from any earlier review of this game.
  const oldObs = await db.observations.where('refId').equals(gameId).primaryKeys();
  const effects: Effect[] = [
    { kind: 'delete', table: 'observations', keys: oldObs },
    put('reviews', review),
    { kind: 'update', table: 'games', key: gameId, changes: { analysis: 'done', accuracyWhite: review.accuracy.w, accuracyBlack: review.accuracy.b, mistakeCount: mistakes, opening: game.opening || opening?.entry.name || '', eco: game.eco || opening?.entry.eco || '' } },
    put('observations', ...observations),
    put('activity', { at: Date.now(), day: localDay(), kind: 'review', seconds: 0, refId: gameId }),
  ];
  const r = await applyEffects(effects);
  if (!r.ok) throw new Error(r.error);
  return review;
}

async function run() {
  if (running) return;
  running = true;
  cancelled = false;
  const st = useReviewQueue;
  try {
    for (;;) {
      const [next, ...rest] = st.getState().queue;
      if (!next || cancelled) break;
      st.setState({ queue: rest, current: { gameId: next, done: 0, total: 1 } });
      try {
        await reviewGame(next, (done, total) => st.setState({ current: { gameId: next, done, total } }));
      } catch (e) {
        st.setState({ lastError: e instanceof Error ? e.message : String(e) });
        await db.games.update(next, { analysis: 'failed' });
      }
    }
  } finally {
    running = false;
    st.setState({ current: null });
  }
}
