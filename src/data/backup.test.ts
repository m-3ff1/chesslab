import { describe, expect, it } from 'vitest';
import { strToU8, zipSync, unzipSync, strFromU8 } from 'fflate';
import { db } from './db';
import { applyEffects, put } from './effects';
import { createBackup, readBackup, previewMerge, restoreBackup } from './backup';

describe('backup and restore', () => {
  it('round-trips, previews merges and never deletes on merge', async () => {
    await applyEffects([put('meta', { key: 'k1', value: 1 }), put('bookmarks', { id: 'b1', fen: '8/8/8/8/8/8/8/K6k w - - 0 1', note: 'x', tags: [], createdAt: 1 })]);
    const { blob, manifest } = await createBackup();
    expect(manifest.tables.bookmarks!.count).toBe(1);
    // Change local state: one record differs, one is new locally.
    await applyEffects([put('bookmarks', { id: 'b1', fen: '8/8/8/8/8/8/8/K6k w - - 0 1', note: 'changed', tags: [], createdAt: 1 }), put('bookmarks', { id: 'b2', fen: '8/8/8/8/8/8/8/K6k w - - 0 1', note: '', tags: [], createdAt: 2 })]);
    const parsed = await readBackup(blob);
    const preview = await previewMerge(parsed);
    expect(preview.find((p) => p.table === 'bookmarks')).toMatchObject({ incoming: 1, conflicting: 1, added: 0 });
    await restoreBackup(parsed, 'merge-keep');
    expect((await db.bookmarks.get('b1'))!.note).toBe('changed');
    expect(await db.bookmarks.count()).toBe(2);
    await restoreBackup(parsed, 'merge-incoming');
    expect((await db.bookmarks.get('b1'))!.note).toBe('x');
    expect(await db.bookmarks.count()).toBe(2);
    await restoreBackup(parsed, 'replace');
    expect(await db.bookmarks.count()).toBe(1);
  });

  it('rejects tampered, foreign and future archives', async () => {
    const { blob } = await createBackup(['settings']);
    const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
    files['tables/meta.json'] = strToU8('[{"key":"evil","value":1}]');
    await expect(readBackup(new Blob([zipSync(files) as BlobPart]))).rejects.toThrow(/checksum/);
    await expect(readBackup(new Blob([zipSync({ 'hello.txt': strToU8('hi') }) as BlobPart]))).rejects.toThrow(/manifest/);
    await expect(readBackup(new Blob([strToU8('not a zip at all') as BlobPart]))).rejects.toThrow(/not a ChessLab backup/);
    const m = JSON.parse(strFromU8(unzipSync(new Uint8Array(await blob.arrayBuffer()))['manifest.json']!));
    m.schemaVersion = 99;
    const f2 = unzipSync(new Uint8Array(await blob.arrayBuffer()));
    f2['manifest.json'] = strToU8(JSON.stringify(m));
    await expect(readBackup(new Blob([zipSync(f2) as BlobPart]))).rejects.toThrow(/newer ChessLab/);
  });

  it('skips records that fail validation', async () => {
    const rows = [{ id: 'ok', fen: 'x', note: '', tags: [], createdAt: 0 }, { id: 5 }];
    const bytes = strToU8(JSON.stringify(rows));
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');
    const zip = zipSync({ 'manifest.json': strToU8(JSON.stringify({ format: 'chesslab-backup', schemaVersion: 2, app: 't', createdAt: '2026-01-01', tables: { bookmarks: { count: 2, sha256: hash } } })), 'tables/bookmarks.json': bytes });
    const p = await readBackup(new Blob([zip as BlobPart]));
    expect(p.tables.bookmarks).toHaveLength(1);
    expect(p.warnings[0]).toMatch(/1 record in bookmarks failed validation/);
  });
});
