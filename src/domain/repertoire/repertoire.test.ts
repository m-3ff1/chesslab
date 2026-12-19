import { describe, expect, it } from 'vitest';
import { addLine, createTree, ROOT } from '../tree/moveTree';
import { repertoirePositions, syncRepertoireItems, transpositions, findGaps } from './repertoire';
import type { RepertoireChapterRecord, RepertoireRecord } from '@/data/models';
import { review } from '../srs/sm2';
import { positionKey } from '../chess/position';

const rep: RepertoireRecord = { id: 'r1', name: 'Queen pawn', color: 'w', createdAt: 0, updatedAt: 0 };
const chapter = (id: string, lines: string[][]): RepertoireChapterRecord => {
  let t = createTree();
  for (const l of lines) t = addLine(t, ROOT, l).tree;
  return { id, repertoireId: 'r1', name: id, order: 0, tree: t, updatedAt: 0 };
};

describe('repertoire', () => {
  it('merges transposed positions into one training item', () => {
    // 1.d4 Nf6 2.c4 e6 3.Nf3 and 1.c4 e6 2.d4 Nf6 3.Nf3 reach the same position after 2...
    const a = chapter('A', [['d4', 'Nf6', 'c4', 'e6', 'Nf3']]);
    const b = chapter('B', [['c4', 'e6', 'd4', 'Nf6', 'Nc3']]);
    const pos = repertoirePositions(rep, [a, b]);
    const merged = pos.find((p) => p.answers.includes('g1f3'));
    expect(merged?.answers.sort()).toEqual(['b1c3', 'g1f3']);
    const loc = Object.values(a.tree.nodes).find((n) => n.san === 'e6')!;
    expect(transpositions([a, b], loc.fen, { chapterId: 'A', nodeId: loc.id })).toHaveLength(1);
  });

  it('keeps review history when syncing and suspends removed positions', () => {
    const a = chapter('A', [['d4', 'd5', 'c4']]);
    const first = syncRepertoireItems(rep, [a], [], 0);
    expect(first).toHaveLength(2);
    const reviewed = first.map((i) => ({ ...i, srs: review(i.srs, 'good', 0) }));
    const second = syncRepertoireItems(rep, [a], reviewed, 10);
    expect(second.every((i) => i.srs.reviews === 1)).toBe(true);
    const third = syncRepertoireItems(rep, [chapter('A', [['d4']])], second, 20);
    expect(third.filter((i) => i.suspended)).toHaveLength(1);
  });

  it('finds opponent replies from the user’s games that the repertoire misses', () => {
    const a = chapter('A', [['d4', 'd5', 'c4']]);
    const afterD4 = Object.values(a.tree.nodes).find((n) => n.san === 'd4')!.fen;
    const replies = new Map([[positionKey(afterD4), new Map([['g8f6', 7], ['d7d5', 3]])]]);
    const gaps = findGaps(rep, [a], null, replies);
    expect(gaps[0]).toMatchObject({ san: 'Nf6', yourGames: 7 });
  });
});
