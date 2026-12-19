import { Chess } from 'chess.js';
import { positionKey, sideToMove, uciOf, type Color } from '../chess/position';
import { pathTo, walk, type MoveTree } from '../tree/moveTree';
import type { OpeningBook } from '../openings/openings';
import type { RepertoireChapterRecord, RepertoireRecord, TrainingItemRecord } from '@/data/models';
import { hashId, cyrb53 } from '../hash';
import { newSrsState } from '../srs/sm2';

export interface RepPosition {
  key: string;
  fen: string;
  chapterId: string;
  nodeId: string;
  answers: string[];
  context: string[];
  label: string;
}

/** Positions where it is the repertoire side's turn and the repertoire has an answer. Transpositions merge by position key. */
export function repertoirePositions(rep: RepertoireRecord, chapters: readonly RepertoireChapterRecord[]): RepPosition[] {
  const byKey = new Map<string, RepPosition>();
  for (const ch of [...chapters].sort((a, b) => a.order - b.order)) {
    for (const n of walk(ch.tree)) {
      if (sideToMove(n.fen) !== rep.color || n.children.length === 0) continue;
      const key = positionKey(n.fen);
      const answers = n.children.map((c) => ch.tree.nodes[c]!.uci!);
      const existing = byKey.get(key);
      if (existing) {
        for (const a of answers) if (!existing.answers.includes(a)) existing.answers.push(a);
        continue;
      }
      const path = pathTo(ch.tree, n.id).slice(1).map((id) => ch.tree.nodes[id]!);
      const sans = path.map((p) => p.san).join(' ');
      byKey.set(key, { key, fen: n.fen, chapterId: ch.id, nodeId: n.id, answers, context: path.map((p) => p.uci!), label: `${rep.name} — ${ch.name}${sans ? `: ${sans.split(' ').slice(-4).join(' ')}` : ''}` });
    }
  }
  return [...byKey.values()];
}

/**
 * Reconciles training items with the current repertoire: keeps review
 * history for unchanged positions, adds new ones, updates answers, and
 * suspends items whose position was removed.
 */
export function syncRepertoireItems(rep: RepertoireRecord, chapters: readonly RepertoireChapterRecord[], existing: readonly TrainingItemRecord[], now: number): TrainingItemRecord[] {
  const positions = repertoirePositions(rep, chapters);
  const byId = new Map(existing.map((i) => [i.id, i]));
  const out: TrainingItemRecord[] = [];
  const live = new Set<string>();
  for (const p of positions) {
    const id = hashId('ti', `rep:${rep.id}:${p.key}`);
    live.add(id);
    const prev = byId.get(id);
    out.push({
      id,
      kind: 'repertoire',
      refId: p.chapterId,
      nodeId: p.nodeId,
      positionKey: p.key,
      fen: p.fen,
      answers: p.answers,
      context: p.context,
      label: p.label,
      skills: ['repertoire'],
      srs: prev?.srs ?? newSrsState(now),
      due: prev?.due ?? now,
      createdAt: prev?.createdAt ?? now,
      sourceGameId: null,
      sourcePly: null,
      suspended: 0,
    });
  }
  for (const i of existing) if (!live.has(i.id) && !i.suspended) out.push({ ...i, suspended: 1 });
  return out;
}

/** Map position key → book continuations. Uses the build-time table when present. */
export function bookContinuations(book: OpeningBook): { get(key: string): Map<string, number> | undefined } {
  return {
    get: (key: string) => {
      const list = book.next.get(cyrb53(key).toString(36));
      return list ? new Map(list) : undefined;
    },
  };
}

export interface Gap {
  chapterId: string;
  nodeId: string;
  fen: string;
  move: string;
  san: string;
  bookLines: number;
  yourGames: number;
}

/**
 * Opponent replies the repertoire does not answer. Candidates come from the
 * opening book and from opponent moves in the user's own games
 * (`gameReplies`: position key → move → count).
 */
export function findGaps(rep: RepertoireRecord, chapters: readonly RepertoireChapterRecord[], book: OpeningBook | null, gameReplies: Map<string, Map<string, number>>): Gap[] {
  const cont = book ? bookContinuations(book) : { get: (_k: string): Map<string, number> | undefined => undefined };
  const gaps: Gap[] = [];
  const seen = new Set<string>();
  for (const ch of chapters) {
    for (const n of walk(ch.tree)) {
      if (sideToMove(n.fen) === rep.color) continue;
      // Only positions reached by the repertoire side's move (or the start when playing Black).
      const key = positionKey(n.fen);
      if (seen.has(key)) continue;
      seen.add(key);
      const covered = new Set(n.children.map((c) => ch.tree.nodes[c]!.uci));
      const candidates = new Map<string, { book: number; games: number }>();
      for (const [u, k] of cont.get(key) ?? []) candidates.set(u, { book: k, games: 0 });
      for (const [u, k] of gameReplies.get(key) ?? []) candidates.set(u, { book: candidates.get(u)?.book ?? 0, games: k });
      for (const [u, v] of candidates) {
        if (covered.has(u)) continue;
        const c = new Chess(n.fen);
        let san = u;
        try {
          san = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] as never }).san;
        } catch {
          continue;
        }
        gaps.push({ chapterId: ch.id, nodeId: n.id, fen: n.fen, move: u, san, bookLines: v.book, yourGames: v.games });
      }
    }
  }
  return gaps.sort((a, b) => b.yourGames - a.yourGames || b.bookLines - a.bookLines);
}

/** Other places in the repertoire where the same position occurs. */
export function transpositions(chapters: readonly RepertoireChapterRecord[], fen: string, here: { chapterId: string; nodeId: string }): { chapterId: string; nodeId: string; chapterName: string }[] {
  const key = positionKey(fen);
  const out: { chapterId: string; nodeId: string; chapterName: string }[] = [];
  for (const ch of chapters) for (const n of walk(ch.tree)) if (positionKey(n.fen) === key && !(ch.id === here.chapterId && n.id === here.nodeId)) out.push({ chapterId: ch.id, nodeId: n.id, chapterName: ch.name });
  return out;
}

export function coverageStats(rep: RepertoireRecord, chapters: readonly RepertoireChapterRecord[]): { positions: number; maxDepth: number; lines: number } {
  let maxDepth = 0;
  let lines = 0;
  for (const ch of chapters)
    for (const n of walk(ch.tree)) {
      maxDepth = Math.max(maxDepth, n.ply);
      if (n.children.length === 0 && n.parent) lines++;
    }
  return { positions: repertoirePositions(rep, chapters).length, maxDepth, lines };
}

export { uciOf };
export type { MoveTree, Color };
