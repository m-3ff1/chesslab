import { z } from 'zod';
import { db } from '@/data/db';
import { positionHash } from '@/data/ingest';
import { applyUci } from '@/domain/chess/position';

export interface MoveStat {
  uci: string;
  san: string;
  games: number;
  white: number;
  draws: number;
  black: number;
  /** Average opponent... not stored; local stats only count results. */
}

export interface ExplorerResult {
  source: 'local' | 'lichess' | 'masters';
  total: number;
  moves: MoveStat[];
  population: string;
  gameIds?: string[];
}

export type ExplorerOutcome = { status: 'ok'; result: ExplorerResult } | { status: 'unavailable'; reason: string };

/**
 * Local explorer over the user's own imported games (first 40 plies of each
 * game are indexed). `perspective` restricts to games where the user had
 * that colour.
 */
export async function localExplorer(fen: string, perspective: 'all' | 'mine' | 'w' | 'b'): Promise<ExplorerResult> {
  const key = positionHash(fen);
  let rows = await db.positions.where('key').equals(key).toArray();
  if (perspective === 'mine') rows = rows.filter((r) => r.userColor !== null);
  if (perspective === 'w' || perspective === 'b') rows = rows.filter((r) => r.userColor === perspective);
  const by = new Map<string, MoveStat>();
  for (const r of rows) {
    if (!r.move) continue;
    const s = by.get(r.move) ?? { uci: r.move, san: r.san || applyUci(fen, r.move)?.move.san || r.move, games: 0, white: 0, draws: 0, black: 0 };
    s.games++;
    if (r.result === '1-0') s.white++;
    else if (r.result === '0-1') s.black++;
    else if (r.result === '1/2-1/2') s.draws++;
    by.set(r.move, s);
  }
  const label = { all: 'all games in your library', mine: 'your games', w: 'your games as White', b: 'your games as Black' }[perspective];
  return { source: 'local', total: rows.length, moves: [...by.values()].sort((a, b) => b.games - a.games), population: `${rows.length} position${rows.length === 1 ? '' : 's'} from ${label}`, gameIds: [...new Set(rows.map((r) => r.gameId))].slice(0, 50) };
}

const LichessSchema = z.object({
  white: z.number(),
  draws: z.number(),
  black: z.number(),
  moves: z.array(z.object({ uci: z.string(), san: z.string(), white: z.number(), draws: z.number(), black: z.number() })),
});

const remoteCache = new Map<string, ExplorerOutcome>();

/**
 * Lichess opening explorer (explorer.lichess.ovh). This is an optional public
 * service: when it refuses (for example if it requires a login token) or is
 * unreachable, the reason is shown and nothing else changes.
 */
export async function remoteExplorer(fen: string, db_: 'lichess' | 'masters', opts: { speeds: string[]; ratings: number[] }, signal?: AbortSignal): Promise<ExplorerOutcome> {
  const q = new URLSearchParams({ fen, moves: '12', topGames: '0', recentGames: '0' });
  if (db_ === 'lichess') {
    q.set('speeds', opts.speeds.join(','));
    q.set('ratings', opts.ratings.join(','));
  }
  const url = `https://explorer.lichess.ovh/${db_}?${q}`;
  const hit = remoteCache.get(url);
  if (hit) return hit;
  if (!navigator.onLine) return { status: 'unavailable', reason: 'You are offline.' };
  try {
    const res = await fetch(url, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (res.status === 401 || res.status === 403) return { status: 'unavailable', reason: 'The Lichess explorer refused the request without a login token. ChessLab does not ask for Lichess credentials, so this source is unavailable.' };
    if (res.status === 429) return { status: 'unavailable', reason: 'The Lichess explorer is rate-limiting requests. Wait a minute.' };
    if (!res.ok) return { status: 'unavailable', reason: `The Lichess explorer answered with status ${res.status}.` };
    const p = LichessSchema.safeParse(await res.json());
    if (!p.success) return { status: 'unavailable', reason: 'The Lichess explorer returned an unexpected response.' };
    const total = p.data.white + p.data.draws + p.data.black;
    const out: ExplorerOutcome = {
      status: 'ok',
      result: {
        source: db_,
        total,
        moves: p.data.moves.map((m) => ({ uci: m.uci, san: m.san, games: m.white + m.draws + m.black, white: m.white, draws: m.draws, black: m.black })),
        population: db_ === 'masters' ? `${total.toLocaleString()} over-the-board master games (Lichess masters database)` : `${total.toLocaleString()} rated Lichess games, ${opts.speeds.join('/')} at ratings ${opts.ratings.join(', ')}`,
      },
    };
    remoteCache.set(url, out);
    return out;
  } catch (e) {
    return { status: 'unavailable', reason: (e as Error).name === 'AbortError' ? 'Cancelled.' : 'The Lichess explorer could not be reached.' };
  }
}
