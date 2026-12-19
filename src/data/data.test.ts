import { describe, expect, it, beforeEach } from 'vitest';
import Dexie from 'dexie';
import { ChessLabDB, V1 } from './db';
import { applyEffects, put } from './effects';
import { toGameRecord, gameIdentity, speedOf, dateNum, userColorOf } from './ingest';
import { parsePgn } from '@/domain/pgn/parse';
import { SAMPLE_PGN } from '@/content/sampleGames';
import { toCsv, migrateRows } from './backup';
import { safeUrl } from '@/features/studies/SafeMarkdown';

let n = 0;
const freshName = () => `test-${Date.now()}-${n++}`;

describe('database migrations', () => {
  it('upgrades a v1 database to the current schema and backfills activity days', async () => {
    const name = freshName();
    const v1 = new Dexie(name);
    v1.version(1).stores(V1);
    await v1.open();
    const at = new Date(2026, 4, 3, 22, 30).getTime();
    await v1.table('activity').add({ at, kind: 'puzzle', seconds: 30, refId: null });
    await v1.table('puzzleAttempts').add({ puzzleId: 'p', at, success: 1, mode: 'rated' });
    v1.close();
    const v2 = new ChessLabDB(name);
    await v2.open();
    expect(v2.verno).toBe(3);
    expect(v2.positions.schema.indexes.map((i) => i.name).sort()).toEqual(['gameId', 'key']);
    const a = await v2.activity.toArray();
    expect(a[0]!.day).toBe('2026-05-03');
    expect(await v2.activity.where('day').equals('2026-05-03').count()).toBe(1);
    expect((await v2.puzzleAttempts.toArray())[0]!.day).toBe('2026-05-03');
    v2.close();
  });
});

describe('effect interpreter', () => {
  let db: ChessLabDB;
  beforeEach(async () => {
    db = new ChessLabDB(freshName());
    await db.open();
  });
  it('performs zero writes for an empty effect list', async () => {
    expect(await applyEffects([], db)).toEqual({ ok: true, writes: 0 });
    expect(await applyEffects([put('games')], db)).toEqual({ ok: true, writes: 0 });
  });
  it('rolls back the whole batch when one effect fails', async () => {
    const r = await applyEffects([put('meta', { key: 'a', value: 1 }), put('meta', { value: 'missing key' })], db);
    expect(r.ok).toBe(false);
    expect(await db.meta.count()).toBe(0);
  });
});

describe('ingestion', () => {
  it('builds deterministic ids so re-imports deduplicate', () => {
    const { games } = parsePgn(SAMPLE_PGN);
    const ctx = { source: 'file' as const, importId: 'x', usernames: [], now: 0 };
    const a = games.map((g) => toGameRecord(g, ctx).game.id);
    const b = parsePgn(SAMPLE_PGN).games.map((g) => toGameRecord(g, { ...ctx, importId: 'y' }).game.id);
    expect(a).toEqual(b);
    expect(new Set(a).size).toBe(5);
    // Different Site header, same game: same identity.
    expect(gameIdentity({ White: 'A', Black: 'B', Date: '2020.01.01', Site: 'x' }, 'f', 'e2e4')).toBe(gameIdentity({ White: 'a', Black: 'b ', Date: '2020.01.01', Site: 'y' }, 'f', 'e2e4'));
  });
  it('indexes opening positions and derives metadata', () => {
    const g = parsePgn(SAMPLE_PGN).games[0]!;
    const r = toGameRecord(g, { source: 'file', importId: null, usernames: ['paul morphy'], now: 0 });
    expect(r.game.userColor).toBe('w');
    expect(r.positions[0]!.move).toBe('e2e4');
    expect(r.positions.length).toBe(34);
    expect(speedOf('180+2')).toBe('blitz');
    expect(speedOf('600+0')).toBe('rapid');
    expect(speedOf('-')).toBe('correspondence');
    expect(dateNum('2024.05.??')).toBe(20240500);
    expect(userColorOf({ White: 'x', Black: 'Me' }, ['me'])).toBe('b');
  });
});

describe('import and export safety', () => {
  it('neutralises spreadsheet formulas in CSV', () => {
    const csv = toCsv([{ white: '=HYPERLINK("x")', black: 'Smith, J' }]);
    expect(csv).toBe('white,black\n"\'=HYPERLINK(""x"")","Smith, J"');
  });
  it('allows only safe URLs in notes', () => {
    expect(safeUrl('javascript:alert(1)')).toBe('');
    expect(safeUrl('data:text/html,hi')).toBe('');
    expect(safeUrl('https://lichess.org/abc')).toBe('https://lichess.org/abc');
    expect(safeUrl('#/endgames')).toBe('#/endgames');
  });
  it('migrates old backup rows', () => {
    const rows = migrateRows('activity', [{ at: new Date(2026, 0, 2, 12).getTime(), kind: 'x' }], 1) as { day: string }[];
    expect(rows[0]!.day).toBe('2026-01-02');
  });
});
