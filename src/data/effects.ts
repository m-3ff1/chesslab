import Dexie from 'dexie';
import { db as defaultDb, type ChessLabDB, type TableName } from './db';

/**
 * Persistence effects are plain data. Features describe what to write; this
 * interpreter is the single place that touches IndexedDB for writes.
 * An empty effect list performs zero writes and opens no transaction.
 */
export type Effect =
  | { kind: 'put'; table: TableName; records: readonly unknown[] }
  | { kind: 'delete'; table: TableName; keys: readonly (string | number)[] }
  | { kind: 'update'; table: TableName; key: string | number; changes: Record<string, unknown> }
  | { kind: 'clear'; table: TableName };

export type EffectResult = { ok: true; writes: number } | { ok: false; error: string; quota: boolean };

export function isQuotaError(e: unknown): boolean {
  const name = (e as { name?: string; inner?: { name?: string } })?.name ?? '';
  const inner = (e as { inner?: { name?: string } })?.inner?.name ?? '';
  return name === 'QuotaExceededError' || inner === 'QuotaExceededError' || name === Dexie.errnames.QuotaExceeded;
}

export async function applyEffects(effects: readonly Effect[], database: ChessLabDB = defaultDb): Promise<EffectResult> {
  const live = effects.filter((e) => (e.kind === 'put' ? e.records.length > 0 : e.kind === 'delete' ? e.keys.length > 0 : true));
  if (live.length === 0) return { ok: true, writes: 0 };
  const tables = [...new Set(live.map((e) => e.table))].map((t) => database.table(t));
  let writes = 0;
  try {
    await database.transaction('rw', tables, async () => {
      for (const e of live) {
        const t = database.table(e.table);
        switch (e.kind) {
          case 'put':
            await t.bulkPut(e.records as unknown[]);
            writes += e.records.length;
            break;
          case 'delete':
            await t.bulkDelete(e.keys as (string | number)[]);
            writes += e.keys.length;
            break;
          case 'update':
            writes += await t.update(e.key, e.changes);
            break;
          case 'clear':
            await t.clear();
            writes++;
            break;
        }
      }
    });
    return { ok: true, writes };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e), quota: isQuotaError(e) };
  }
}

export const put = (table: TableName, ...records: unknown[]): Effect => ({ kind: 'put', table, records });
export const del = (table: TableName, ...keys: (string | number)[]): Effect => ({ kind: 'delete', table, keys });
