import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { z } from 'zod';
import { db, SCHEMA_VERSION, TABLES, type TableName } from './db';
import { applyEffects, type Effect } from './effects';

export const BACKUP_FORMAT = 'chesslab-backup';
export const MAX_ARCHIVE_BYTES = 200 * 1024 * 1024;
export const MAX_UNCOMPRESSED_BYTES = 800 * 1024 * 1024;

export const TABLE_GROUPS: { id: string; label: string; tables: TableName[] }[] = [
  { id: 'games', label: 'Games, reviews and import history', tables: ['games', 'positions', 'reviews', 'imports'] },
  { id: 'analysis', label: 'Saved analyses and bookmarks', tables: ['sessions', 'bookmarks'] },
  { id: 'repertoire', label: 'Repertoires', tables: ['repertoires', 'chapters'] },
  { id: 'training', label: 'Training history and spaced repetition', tables: ['trainingItems', 'trainingSessions', 'observations', 'activity', 'lessons'] },
  { id: 'puzzles', label: 'Puzzles, attempts and daily challenges', tables: ['puzzles', 'puzzleAttempts', 'daily'] },
  { id: 'studies', label: 'Studies', tables: ['studies', 'studyChapters'] },
  { id: 'settings', label: 'Settings, ratings and progress markers', tables: ['meta', 'ratings'] },
];
// engineCache is deliberately excluded: it is a cache and is rebuilt on demand.

const KEY: Record<TableName, string> = {
  games: 'id', positions: 'id', reviews: 'gameId', sessions: 'id', bookmarks: 'id', repertoires: 'id', chapters: 'id', trainingItems: 'id', puzzles: 'id',
  puzzleAttempts: 'id', trainingSessions: 'id', observations: 'id', studies: 'id', studyChapters: 'id', daily: 'date', activity: 'id', imports: 'id', lessons: 'lessonId',
  ratings: 'id', meta: 'key', engineCache: 'key',
};

const str = z.string().max(2_000_000);
/** Structural checks per table: required keys and types. Extra fields are kept. */
const RECORD_SCHEMA: Record<TableName, z.ZodType> = {
  games: z.object({ id: str, white: str, black: str, result: z.enum(['1-0', '0-1', '1/2-1/2', '*']), pgn: str, mainline: str, plies: z.number(), dateNum: z.number(), tags: z.array(z.string()), collections: z.array(z.string()) }).passthrough(),
  positions: z.object({ id: str, key: str, gameId: str, ply: z.number() }).passthrough(),
  reviews: z.object({ gameId: str, moves: z.array(z.object({ ply: z.number() }).passthrough()), createdAt: z.number() }).passthrough(),
  sessions: z.object({ id: str, name: str, tree: z.object({ nodes: z.record(z.string(), z.unknown()) }).passthrough() }).passthrough(),
  bookmarks: z.object({ id: str, fen: str }).passthrough(),
  repertoires: z.object({ id: str, name: str, color: z.enum(['w', 'b']) }).passthrough(),
  chapters: z.object({ id: str, repertoireId: str, tree: z.object({ nodes: z.record(z.string(), z.unknown()) }).passthrough() }).passthrough(),
  trainingItems: z.object({ id: str, kind: z.enum(['repertoire', 'mistake', 'puzzle', 'endgame']), fen: str, answers: z.array(z.string()), due: z.number(), srs: z.object({ interval: z.number(), ease: z.number() }).passthrough() }).passthrough(),
  puzzles: z.object({ id: str, fen: str, solution: z.array(z.string()), rating: z.number() }).passthrough(),
  puzzleAttempts: z.object({ id: z.number().optional(), puzzleId: str, at: z.number(), success: z.union([z.literal(0), z.literal(1)]) }).passthrough(),
  trainingSessions: z.object({ id: str, startedAt: z.number() }).passthrough(),
  observations: z.object({ id: str, at: z.number(), skill: str, outcome: z.union([z.literal(0), z.literal(1)]) }).passthrough(),
  studies: z.object({ id: str, name: str }).passthrough(),
  studyChapters: z.object({ id: str, studyId: str, notes: str, tree: z.object({ nodes: z.record(z.string(), z.unknown()) }).passthrough() }).passthrough(),
  daily: z.object({ date: str, puzzleId: str }).passthrough(),
  activity: z.object({ id: z.number().optional(), at: z.number(), kind: str }).passthrough(),
  imports: z.object({ id: str, at: z.number() }).passthrough(),
  lessons: z.object({ lessonId: str }).passthrough(),
  ratings: z.object({ id: str, rating: z.number(), date: z.number() }).passthrough(),
  meta: z.object({ key: str, value: z.unknown() }).passthrough(),
  engineCache: z.object({ key: str }).passthrough(),
};

const ManifestSchema = z.object({
  format: z.literal(BACKUP_FORMAT),
  schemaVersion: z.number().int().min(1),
  app: z.string(),
  createdAt: z.string(),
  tables: z.record(z.string(), z.object({ count: z.number().int().min(0), sha256: z.string().regex(/^[0-9a-f]{64}$/) })),
});
export type BackupManifest = z.infer<typeof ManifestSchema>;

async function sha256(bytes: Uint8Array): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', bytes as BufferSource);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Builds a compressed archive of the chosen table groups. */
export async function createBackup(groups: string[] = TABLE_GROUPS.map((g) => g.id)): Promise<{ blob: Blob; manifest: BackupManifest }> {
  const tables = TABLE_GROUPS.filter((g) => groups.includes(g.id)).flatMap((g) => g.tables);
  const files: Record<string, Uint8Array> = {};
  const manifest: BackupManifest = { format: BACKUP_FORMAT, schemaVersion: SCHEMA_VERSION, app: `ChessLab ${__APP_VERSION__}`, createdAt: new Date().toISOString(), tables: {} };
  for (const t of tables) {
    const rows = await db.table(t).toArray();
    const bytes = strToU8(JSON.stringify(rows));
    files[`tables/${t}.json`] = bytes;
    manifest.tables[t] = { count: rows.length, sha256: await sha256(bytes) };
  }
  files['manifest.json'] = strToU8(JSON.stringify(manifest, null, 2));
  const zipped = zipSync(files, { level: 6 });
  return { blob: new Blob([zipped as BlobPart], { type: 'application/zip' }), manifest };
}

export interface ParsedBackup {
  manifest: BackupManifest;
  tables: Partial<Record<TableName, unknown[]>>;
  warnings: string[];
}

/** Reads and validates an archive. Nothing is written. */
export async function readBackup(file: File | Blob): Promise<ParsedBackup> {
  if (file.size > MAX_ARCHIVE_BYTES) throw new Error('This file is larger than 200 MB and was not opened.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  let total = 0;
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(bytes, {
      filter: (f) => {
        total += f.originalSize;
        if (total > MAX_UNCOMPRESSED_BYTES) throw new Error('The archive expands to more than 800 MB and was rejected.');
        return f.name === 'manifest.json' || /^tables\/[a-zA-Z]+\.json$/.test(f.name);
      },
    });
  } catch (e) {
    throw new Error(e instanceof Error && e.message.includes('800 MB') ? e.message : 'This is not a ChessLab backup (the archive could not be read).');
  }
  const m = entries['manifest.json'];
  if (!m) throw new Error('The archive has no manifest.json, so it is not a ChessLab backup.');
  let manifestRaw: unknown;
  try {
    manifestRaw = JSON.parse(strFromU8(m));
  } catch {
    throw new Error('The backup manifest is not valid JSON.');
  }
  const mp = ManifestSchema.safeParse(manifestRaw);
  if (!mp.success) throw new Error('The backup manifest is not in the expected format.');
  const manifest = mp.data;
  if (manifest.schemaVersion > SCHEMA_VERSION) throw new Error(`This backup was made by a newer ChessLab (schema ${manifest.schemaVersion}; this version understands up to ${SCHEMA_VERSION}). Update ChessLab first.`);
  const warnings: string[] = [];
  const tables: ParsedBackup['tables'] = {};
  for (const [name, info] of Object.entries(manifest.tables)) {
    if (!(TABLES as readonly string[]).includes(name)) {
      warnings.push(`Unknown table “${name}” was ignored.`);
      continue;
    }
    const t = name as TableName;
    const data = entries[`tables/${t}.json`];
    if (!data) throw new Error(`The table ${t} is listed in the manifest but missing from the archive.`);
    if ((await sha256(data)) !== info.sha256) throw new Error(`The table ${t} is damaged: its checksum does not match the manifest.`);
    let rows: unknown;
    try {
      rows = JSON.parse(strFromU8(data));
    } catch {
      throw new Error(`The table ${t} is not valid JSON.`);
    }
    if (!Array.isArray(rows) || rows.length !== info.count) throw new Error(`The table ${t} does not contain the ${info.count} records the manifest lists.`);
    const valid: unknown[] = [];
    let bad = 0;
    for (const r of rows) {
      if (RECORD_SCHEMA[t].safeParse(r).success) valid.push(r);
      else bad++;
    }
    if (bad) warnings.push(`${bad} record${bad === 1 ? '' : 's'} in ${t} failed validation and will be skipped.`);
    tables[t] = migrateRows(t, valid, manifest.schemaVersion);
  }
  return { manifest, tables, warnings };
}

/** Applies record-level upgrades for backups from older schema versions (mirrors the Dexie upgrades). */
export function migrateRows(t: TableName, rows: unknown[], from: number): unknown[] {
  if (from < 2 && (t === 'activity' || t === 'puzzleAttempts')) {
    return rows.map((r) => {
      const x = r as { at: number; day?: string };
      if (x.day) return x;
      const d = new Date(x.at);
      return { ...x, day: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` };
    });
  }
  return rows;
}

export interface MergePreview {
  table: TableName;
  incoming: number;
  added: number;
  identical: number;
  conflicting: number;
}

const stable = (v: unknown): string => JSON.stringify(v, (_k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));

export async function previewMerge(p: ParsedBackup): Promise<MergePreview[]> {
  const out: MergePreview[] = [];
  for (const [t, rows] of Object.entries(p.tables) as [TableName, unknown[]][]) {
    const key = KEY[t];
    const keys = rows.map((r) => (r as Record<string, unknown>)[key]).filter((k) => k !== undefined) as (string | number)[];
    const existing = keys.length ? await db.table(t).bulkGet(keys) : [];
    let added = 0;
    let identical = 0;
    let conflicting = 0;
    rows.forEach((r, i) => {
      const k = (r as Record<string, unknown>)[key];
      const e = k === undefined ? undefined : existing[keys.indexOf(k as string)];
      if (!e) added++;
      else if (stable(e) === stable(r)) identical++;
      else conflicting++;
      void i;
    });
    out.push({ table: t, incoming: rows.length, added, identical, conflicting });
  }
  return out;
}

export type RestoreMode = 'merge-keep' | 'merge-incoming' | 'replace';

/**
 * Restores validated records in one transaction. Merge modes never delete
 * existing data. "replace" clears only the tables present in the backup.
 * Auto-increment tables (activity, puzzle attempts) are deduplicated by
 * content rather than by their local numeric id.
 */
export async function restoreBackup(p: ParsedBackup, mode: RestoreMode): Promise<{ written: number }> {
  const effects: Effect[] = [];
  for (const [t, rows] of Object.entries(p.tables) as [TableName, unknown[]][]) {
    const key = KEY[t];
    if (mode === 'replace') effects.push({ kind: 'clear', table: t });
    if (t === 'activity' || t === 'puzzleAttempts') {
      const existing = mode === 'replace' ? [] : await db.table(t).toArray();
      const sig = new Set(existing.map((r) => stable({ ...(r as object), id: undefined })));
      const fresh = rows.filter((r) => !sig.has(stable({ ...(r as object), id: undefined }))).map((r) => ({ ...(r as object), id: undefined }));
      effects.push({ kind: 'put', table: t, records: fresh.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== 'id'))) });
      continue;
    }
    if (mode === 'merge-keep') {
      const keys = rows.map((r) => (r as Record<string, unknown>)[key] as string);
      const existing = await db.table(t).bulkGet(keys);
      effects.push({ kind: 'put', table: t, records: rows.filter((_, i) => !existing[i]) });
    } else effects.push({ kind: 'put', table: t, records: rows });
  }
  const r = await applyEffects(effects);
  if (!r.ok) throw new Error(r.quota ? 'Browser storage is full; nothing was restored.' : `Restore failed and was rolled back: ${r.error}`);
  return { written: r.writes };
}

export function toCsv(rows: Record<string, unknown>[]): string {
  if (!rows.length) return '';
  const cols = Object.keys(rows[0]!);
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? '' : String(v);
    // Prevent spreadsheet formula injection from player names.
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n');
}
