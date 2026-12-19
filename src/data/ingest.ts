import { positionKey, sideToMove, type Color } from '@/domain/chess/position';
import type { ParsedGame } from '@/domain/pgn/parse';
import { mainlineUci } from '@/domain/pgn/write';
import { ROOT } from '@/domain/tree/moveTree';
import { cyrb53, hashId } from '@/domain/hash';
import type { GameRecord, GameSource, PositionIndexRecord } from './models';

export const POSITION_INDEX_PLIES = 40;

const norm = (s: string | undefined) => (s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * Deterministic game identity: players, date, round, start position and the
 * full main line. The same game imported from a file and from an API (with
 * different Site or annotation headers) produces the same id.
 */
export function gameIdentity(headers: Record<string, string>, startFen: string, mainline: string): string {
  return hashId('g', [norm(headers.White), norm(headers.Black), norm(headers.Date), norm(headers.Round), startFen, mainline].join('|'));
}

export function speedOf(tc: string | undefined): GameRecord['speed'] {
  if (!tc || tc === '?' || tc === '') return 'unknown';
  if (tc === '-' || tc.includes('/')) return 'correspondence';
  const m = /^(\d+)(?:\+(\d+))?$/.exec(tc);
  if (!m) return 'unknown';
  const est = Number(m[1]) + 40 * Number(m[2] ?? 0);
  if (est < 180) return 'bullet';
  if (est < 480) return 'blitz';
  if (est < 1500) return 'rapid';
  return 'classical';
}

export function dateNum(date: string | undefined): number {
  const m = /^(\d{4})[.\-/](\d{2}|\?\?)[.\-/](\d{2}|\?\?)/.exec(date ?? '');
  if (!m) return 0;
  const mo = m[2] === '??' ? '00' : m[2];
  const d = m[3] === '??' ? '00' : m[3];
  return Number(`${m[1]}${mo}${d}`);
}

export function userColorOf(headers: Record<string, string>, usernames: readonly string[]): Color | null {
  const names = usernames.map(norm).filter(Boolean);
  if (names.length === 0) return null;
  if (names.includes(norm(headers.White))) return 'w';
  if (names.includes(norm(headers.Black))) return 'b';
  return null;
}

export function positionHash(fen: string): string {
  return cyrb53(positionKey(fen)).toString(36);
}

export interface IngestContext {
  source: GameSource;
  importId: string | null;
  usernames: readonly string[];
  now: number;
  sample?: boolean;
}

export function toGameRecord(g: ParsedGame, ctx: IngestContext): { game: GameRecord; positions: PositionIndexRecord[] } {
  const h = g.headers;
  const root = g.tree.nodes[ROOT]!;
  const uci = mainlineUci(g.tree);
  const mainline = uci.join(' ');
  const id = gameIdentity(h, root.fen, mainline);
  const userColor = userColorOf(h, ctx.usernames);
  const elo = (v: string | undefined) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  const game: GameRecord = {
    id,
    white: h.White ?? '?',
    black: h.Black ?? '?',
    whiteElo: elo(h.WhiteElo),
    blackElo: elo(h.BlackElo),
    result: g.result,
    date: h.UTCDate ?? h.Date ?? '????.??.??',
    dateNum: dateNum(h.UTCDate ?? h.Date),
    event: h.Event ?? '',
    site: h.Site ?? '',
    eco: h.ECO ?? '',
    opening: h.Opening ?? '',
    timeControl: h.TimeControl ?? '',
    speed: speedOf(h.TimeControl),
    plies: uci.length,
    startFen: root.fen,
    mainline,
    pgn: g.source,
    headers: h,
    source: ctx.source,
    sourceId: h.Site?.startsWith('https://lichess.org/') ? h.Site : (h.Link ?? null),
    importId: ctx.importId,
    importedAt: ctx.now,
    tags: [],
    collections: [],
    favorite: 0,
    userColor,
    analysis: 'none',
    accuracyWhite: null,
    accuracyBlack: null,
    mistakeCount: null,
    sample: ctx.sample ? 1 : 0,
  };
  const positions: PositionIndexRecord[] = [];
  let n = root;
  let ply = 0;
  while (ply <= POSITION_INDEX_PLIES) {
    const next = n.children[0] ? g.tree.nodes[n.children[0]] : undefined;
    positions.push({ id: `${id}:${ply}`, key: positionHash(n.fen), gameId: id, ply, move: next?.uci ?? '', san: next?.san ?? '', result: g.result, userColor, sideToMove: sideToMove(n.fen) });
    if (!next) break;
    n = next;
    ply++;
  }
  return { game, positions };
}
