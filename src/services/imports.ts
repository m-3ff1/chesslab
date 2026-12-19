import { z } from 'zod';
import { db } from '@/data/db';
import { applyEffects, put } from '@/data/effects';
import type { GameRecord, GameSource, ImportRecord, PositionIndexRecord } from '@/data/models';
import { newId } from '@/domain/hash';
import type { ImportWorkerMessage, ImportWorkerRequest } from '@/workers/import.worker';
import { usePrefs } from '@/state/prefs';
import { usernamesOf } from '@/data/prefs';

export interface ImportProgress {
  phase: 'fetching' | 'parsing' | 'saving' | 'done' | 'failed';
  fraction: number | null;
  parsed: number;
  added: number;
  duplicates: number;
  message?: string;
}

export interface ImportSummary {
  importId: string;
  total: number;
  added: number;
  duplicates: number;
  errors: { index: number; message: string }[];
}

/**
 * Writes a batch of parsed games, skipping ones whose deterministic id is
 * already stored. Games and their position index rows are written in one
 * transaction so the explorer never sees half a game.
 */
export async function saveGameBatch(games: GameRecord[], positions: PositionIndexRecord[]): Promise<{ added: number; duplicates: number }> {
  const uniqueInBatch = new Map(games.map((g) => [g.id, g]));
  const ids = [...uniqueInBatch.keys()];
  const existing = await db.games.bulkGet(ids);
  const fresh = ids.filter((_, i) => !existing[i]);
  const freshSet = new Set(fresh);
  const r = await applyEffects([
    put('games', ...fresh.map((id) => uniqueInBatch.get(id)!)),
    put('positions', ...positions.filter((p) => freshSet.has(p.gameId))),
  ]);
  if (!r.ok) throw new Error(r.quota ? 'Browser storage is full. Free space or export a backup, then try again.' : r.error);
  return { added: fresh.length, duplicates: games.length - fresh.length };
}

export function importPgnText(text: string, source: GameSource, label: string, onProgress: (p: ImportProgress) => void, opts: { sample?: boolean } = {}): Promise<ImportSummary> {
  const importId = newId('imp');
  const usernames = usernamesOf(usePrefs.getState().prefs);
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('../workers/import.worker.ts', import.meta.url), { type: 'module' });
    let parsed = 0;
    let added = 0;
    let duplicates = 0;
    let fraction: number | null = 0;
    let chain = Promise.resolve();
    const fail = (message: string) => {
      worker.terminate();
      onProgress({ phase: 'failed', fraction, parsed, added, duplicates, message });
      reject(new Error(message));
    };
    worker.onerror = (e) => fail(e.message || 'The import worker crashed.');
    worker.onmessage = (e: MessageEvent<ImportWorkerMessage>) => {
      const m = e.data;
      if (m.type === 'progress') {
        fraction = m.total ? m.offset / m.total : null;
        parsed = m.parsed;
        onProgress({ phase: 'parsing', fraction, parsed, added, duplicates });
      } else if (m.type === 'batch') {
        chain = chain.then(async () => {
          const r = await saveGameBatch(m.games, m.positions);
          added += r.added;
          duplicates += r.duplicates;
          onProgress({ phase: 'saving', fraction, parsed, added, duplicates });
        });
      } else if (m.type === 'done') {
        chain
          .then(async () => {
            worker.terminate();
            const rec: ImportRecord = { id: importId, at: Date.now(), source, label, total: m.parsed + m.errors.length, added, duplicates, errors: m.errors.slice(0, 200) };
            await applyEffects([put('imports', rec), put('activity', { at: Date.now(), day: localDay(), kind: 'import', seconds: 0, refId: importId })]);
            onProgress({ phase: 'done', fraction: 1, parsed: m.parsed, added, duplicates });
            resolve({ importId, total: rec.total, added, duplicates, errors: m.errors });
          })
          .catch((err: Error) => fail(err.message));
      } else if (m.type === 'error') fail(m.message);
    };
    const req: ImportWorkerRequest = { text, ctx: { source, importId, usernames, now: Date.now(), sample: opts.sample } };
    worker.postMessage(req);
  });
}

export function localDay(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/* ---------- Public APIs ---------- */

const USERNAME = /^[A-Za-z0-9_-]{2,30}$/;

export class NetworkUnavailable extends Error {}

async function fetchChecked(url: string, accept: string, signal?: AbortSignal): Promise<Response> {
  if (!navigator.onLine) throw new NetworkUnavailable('You are offline. Online imports need a connection; file imports work offline.');
  let res: Response;
  try {
    res = await fetch(url, { headers: { Accept: accept }, signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new NetworkUnavailable('Could not reach the server. Check your connection or try again later.');
  }
  if (res.status === 404) throw new Error('No such user on that site.');
  if (res.status === 429) throw new Error('The site is rate-limiting requests. Wait a minute and try again.');
  if (!res.ok) throw new Error(`The server answered with status ${res.status}.`);
  return res;
}

/**
 * Lichess: GET /api/games/user/{username} (documented at lichess.org/api),
 * streamed as PGN. One request at a time, as the API asks.
 */
export async function fetchLichessGames(username: string, max: number, sinceMs: number | null, signal?: AbortSignal): Promise<string> {
  if (!USERNAME.test(username)) throw new Error('That does not look like a Lichess username.');
  const q = new URLSearchParams({ max: String(Math.min(Math.max(1, max), 5000)), clocks: 'true', opening: 'true', evals: 'false' });
  if (sinceMs) q.set('since', String(sinceMs));
  const res = await fetchChecked(`https://lichess.org/api/games/user/${encodeURIComponent(username)}?${q}`, 'application/x-chess-pgn', signal);
  return res.text();
}

const ArchivesSchema = z.object({ archives: z.array(z.string().url()) });

/**
 * Chess.com Published-Data API: /pub/player/{u}/games/archives lists monthly
 * archives; each /pgn endpoint returns that month's games as PGN.
 */
export async function fetchChessComGames(username: string, months: number, onMonth: (done: number, total: number) => void, signal?: AbortSignal): Promise<string> {
  if (!USERNAME.test(username)) throw new Error('That does not look like a Chess.com username.');
  const u = encodeURIComponent(username.toLowerCase());
  const res = await fetchChecked(`https://api.chess.com/pub/player/${u}/games/archives`, 'application/json', signal);
  const parsed = ArchivesSchema.safeParse(await res.json());
  if (!parsed.success) throw new Error('Chess.com returned an unexpected response.');
  const urls = parsed.data.archives.filter((a) => a.startsWith('https://api.chess.com/pub/player/')).slice(-Math.max(1, Math.min(months, 120)));
  const parts: string[] = [];
  for (let i = 0; i < urls.length; i++) {
    const r = await fetchChecked(`${urls[i]}/pgn`, 'application/x-chess-pgn', signal);
    parts.push(await r.text());
    onMonth(i + 1, urls.length);
  }
  return parts.join('\n\n');
}

const RatingHistorySchema = z.array(z.object({ name: z.string(), points: z.array(z.tuple([z.number(), z.number(), z.number(), z.number()])) }));

export async function fetchLichessRatingHistory(username: string): Promise<{ speed: string; date: number; rating: number }[]> {
  if (!USERNAME.test(username)) throw new Error('That does not look like a Lichess username.');
  const res = await fetchChecked(`https://lichess.org/api/user/${encodeURIComponent(username)}/rating-history`, 'application/json');
  const parsed = RatingHistorySchema.safeParse(await res.json());
  if (!parsed.success) throw new Error('Lichess returned an unexpected response.');
  const out: { speed: string; date: number; rating: number }[] = [];
  for (const perf of parsed.data) for (const [y, m, d, r] of perf.points) out.push({ speed: perf.name, date: Date.UTC(y, m, d), rating: r });
  return out;
}

/** Recomputes which colour the user played after usernames change. */
export async function redetectUserGames(): Promise<number> {
  const names = usernamesOf(usePrefs.getState().prefs).map((n) => n.toLowerCase());
  let changed = 0;
  await db.transaction('rw', db.games, db.positions, async () => {
    await db.games.toCollection().modify((g) => {
      const c = names.includes(g.white.toLowerCase()) ? 'w' : names.includes(g.black.toLowerCase()) ? 'b' : null;
      if (c !== g.userColor) {
        g.userColor = c;
        changed++;
      }
    });
    const byGame = new Map<string, 'w' | 'b' | null>();
    await db.games.each((g) => byGame.set(g.id, g.userColor));
    await db.positions.toCollection().modify((p) => {
      p.userColor = byGame.get(p.gameId) ?? null;
    });
  });
  return changed;
}
