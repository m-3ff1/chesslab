import { db } from '@/data/db';
import { applyEffects, put, del } from '@/data/effects';
import { SAMPLE_PGN } from '@/content/sampleGames';
import { importPgnText } from './imports';
import { createTree, addLine, ROOT } from '@/domain/tree/moveTree';

export const SAMPLE_STUDY_ID = 'st_sample';

const STUDY_NOTES = `## How to use this sample

This study shows the notebook format. Each chapter has a board with its own move tree, notes like these, and links to other records.

Diagrams can be embedded in notes:

\`\`\`fen
r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4
Black has just played 3...Nf6??; what does White play?
\`\`\`

The games in the sample library are classics from 1851–1956. Review one to see how ChessLab explains mistakes.`;

export async function loadSampleWorkspace(): Promise<{ games: number }> {
  const s = await importPgnText(SAMPLE_PGN, 'sample', 'Sample workspace', () => {}, { sample: true });
  const now = Date.now();
  const tree = addLine(createTree(), ROOT, ['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6', 'Qxf7#']).tree;
  await applyEffects([
    put('studies', { id: SAMPLE_STUDY_ID, name: 'Sample study: attacking f7', description: 'Part of the sample workspace. Delete it any time.', kind: 'tactics', tags: ['sample'], bookmarked: 0, createdAt: now, updatedAt: now }),
    put('studyChapters', { id: 'sc_sample1', studyId: SAMPLE_STUDY_ID, name: 'The weak f7 square', order: 0, tree, notes: STUDY_NOTES, orientation: 'w', links: [], updatedAt: now }),
  ]);
  return { games: s.added };
}

export async function removeSampleWorkspace(): Promise<number> {
  const ids = await db.games.where('sample').equals(1).primaryKeys();
  const pos = await db.positions.where('gameId').anyOf(ids).primaryKeys();
  const chapters = await db.studyChapters.where('studyId').equals(SAMPLE_STUDY_ID).primaryKeys();
  await applyEffects([del('games', ...ids), del('reviews', ...ids), del('positions', ...pos), del('studyChapters', ...chapters), del('studies', SAMPLE_STUDY_ID)]);
  return ids.length;
}
