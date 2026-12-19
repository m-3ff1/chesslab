import { db } from '@/data/db';
import { applyEffects, put } from '@/data/effects';
import type { GameRecord, PuzzleRecord, ReviewRecord, TrainingItemRecord } from '@/data/models';
import { hashId } from '@/domain/hash';
import { positionKey, applyUci } from '@/domain/chess/position';
import { newSrsState } from '@/domain/srs/sm2';
import { detectThemes } from '@/domain/tactics/features';
import { winPercentFor } from '@/domain/eval/score';
import { materialSwing } from '@/domain/review/review';

/**
 * Turns a reviewed game's mistakes into training material:
 *  - every mistake or blunder by the user becomes a "find the better move" item
 *    scheduled with spaced repetition;
 *  - those with a concrete tactical refutation or a missed win also become a
 *    personal puzzle whose solution is the engine line, cut after the
 *    solver's last forcing move.
 * Ids are deterministic, so running this twice creates nothing new.
 */
export function exercisesFromReview(review: ReviewRecord, game: GameRecord, now: number): { items: TrainingItemRecord[]; puzzles: PuzzleRecord[] } {
  const color = game.userColor;
  const items: TrainingItemRecord[] = [];
  const puzzles: PuzzleRecord[] = [];
  for (const mv of review.moves) {
    if (color && mv.mover !== color) continue;
    if (mv.classification !== 'mistake' && mv.classification !== 'blunder') continue;
    if (!mv.bestUci) continue;
    const skills = [...new Set(mv.motifs.map((m) => m.replace(/^(missed|allowed)-/, '')).filter((m) => !['tactic', 'material', 'forcing', 'loss'].includes(m)))];
    items.push({
      id: hashId('ti', `mistake:${game.id}:${mv.ply}`),
      kind: 'mistake',
      refId: game.id,
      nodeId: null,
      positionKey: positionKey(mv.fenBefore),
      fen: mv.fenBefore,
      answers: [mv.bestUci],
      context: [],
      label: `Move ${Math.ceil(mv.ply / 2)} vs ${mv.mover === 'w' ? game.black : game.white}: you played ${mv.san}`,
      skills: skills.length ? skills : [mv.phase],
      srs: newSrsState(now),
      due: now,
      createdAt: now,
      sourceGameId: game.id,
      sourcePly: mv.ply,
      suspended: 0,
    });
    const gain = materialSwing(mv.fenBefore, mv.bestLine, mv.mover, 6);
    const winning = winPercentFor(mv.before, mv.mover) >= 70;
    const tactical = mv.motifs.includes('missed-mate') || mv.motifs.includes('missed-tactic') || gain >= 2;
    if (tactical && winning && mv.bestLine.length > 0) {
      // Keep the solver's moves up to the last one that still changes material or gives mate.
      let len = Math.min(mv.bestLine.length, mv.before.kind === 'mate' ? mv.before.moves * 2 - 1 : 5);
      if (len % 2 === 0) len--;
      const solution = mv.bestLine.slice(0, Math.max(1, len));
      let ok = true;
      let f = mv.fenBefore;
      for (const u of solution) {
        const r = applyUci(f, u);
        if (!r) {
          ok = false;
          break;
        }
        f = r.fen;
      }
      if (!ok) continue;
      puzzles.push({
        id: hashId('pp', `${game.id}:${mv.ply}`),
        fen: mv.fenBefore,
        lastMove: review.moves[mv.ply - 2]?.uci ?? null,
        solution,
        rating: 0,
        rd: 0,
        themes: [...new Set([...detectThemes(mv.fenBefore, solution), 'personal'])],
        opening: [],
        source: 'personal',
        packId: null,
        gameId: game.id,
        ply: mv.ply,
        createdAt: now,
        bookmarked: 0,
      });
    }
  }
  return { items, puzzles };
}

export async function createExercisesForGame(gameId: string): Promise<{ items: number; puzzles: number }> {
  const [game, review] = await Promise.all([db.games.get(gameId), db.reviews.get(gameId)]);
  if (!game || !review) throw new Error('Review this game first.');
  const { items, puzzles } = exercisesFromReview(review, game, Date.now());
  const existingItems = new Set((await db.trainingItems.bulkGet(items.map((i) => i.id))).filter(Boolean).map((x) => x!.id));
  const existingPuzzles = new Set((await db.puzzles.bulkGet(puzzles.map((p) => p.id))).filter(Boolean).map((x) => x!.id));
  const newItems = items.filter((i) => !existingItems.has(i.id));
  const newPuzzles = puzzles.filter((p) => !existingPuzzles.has(p.id));
  const r = await applyEffects([put('trainingItems', ...newItems), put('puzzles', ...newPuzzles)]);
  if (!r.ok) throw new Error(r.error);
  return { items: newItems.length, puzzles: newPuzzles.length };
}
