import { describe, expect, it } from 'vitest';
import { parsePgn } from '@/domain/pgn/parse';
import { mainlineSan } from '@/domain/pgn/write';
import { SAMPLE_PGN } from './sampleGames';

describe('sample games', () => {
  it('all parse legally and end as recorded', () => {
    const { games, errors } = parsePgn(SAMPLE_PGN);
    expect(errors).toEqual([]);
    expect(games).toHaveLength(5);
    for (const g of games) expect(mainlineSan(g.tree).at(-1)).toMatch(/#$/);
  });
});
