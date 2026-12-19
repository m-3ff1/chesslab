import { z } from 'zod';

/**
 * Lichess tablebase API (tablebase.lichess.ovh, documented in the lila-tablebase
 * README). Exact results for positions with up to 7 pieces. Every failure is
 * reported as `unavailable`; callers fall back to Stockfish estimates.
 */
const MoveSchema = z.object({ uci: z.string(), san: z.string(), category: z.string(), dtz: z.number().nullable().optional(), dtm: z.number().nullable().optional() });
const ResponseSchema = z.object({ category: z.string(), dtz: z.number().nullable().optional(), dtm: z.number().nullable().optional(), checkmate: z.boolean().optional(), stalemate: z.boolean().optional(), moves: z.array(MoveSchema) });

export type TablebaseResult =
  | { status: 'exact'; category: 'win' | 'loss' | 'draw' | 'cursed-win' | 'blessed-loss' | 'unknown'; dtm: number | null; dtz: number | null; best: string | null; moves: z.infer<typeof MoveSchema>[] }
  | { status: 'unavailable'; reason: string };

const cache = new Map<string, TablebaseResult>();

export function pieceCount(fen: string): number {
  return (fen.split(' ')[0]!.match(/[a-zA-Z]/g) ?? []).length;
}

export async function probeTablebase(fen: string, signal?: AbortSignal): Promise<TablebaseResult> {
  if (pieceCount(fen) > 7) return { status: 'unavailable', reason: 'More than seven pieces.' };
  const hit = cache.get(fen);
  if (hit) return hit;
  if (!navigator.onLine) return { status: 'unavailable', reason: 'Offline.' };
  try {
    const res = await fetch(`https://tablebase.lichess.ovh/standard?fen=${encodeURIComponent(fen)}`, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (res.status === 429) return { status: 'unavailable', reason: 'Rate limited by the tablebase server.' };
    if (!res.ok) return { status: 'unavailable', reason: `Tablebase server answered ${res.status}.` };
    const parsed = ResponseSchema.safeParse(await res.json());
    if (!parsed.success) return { status: 'unavailable', reason: 'Unexpected tablebase response.' };
    const d = parsed.data;
    const cat = (['win', 'loss', 'draw', 'cursed-win', 'blessed-loss'].includes(d.category) ? d.category : 'unknown') as 'win';
    const out: TablebaseResult = { status: 'exact', category: cat, dtm: d.dtm ?? null, dtz: d.dtz ?? null, best: d.moves[0]?.uci ?? null, moves: d.moves };
    cache.set(fen, out);
    return out;
  } catch (e) {
    return { status: 'unavailable', reason: (e as Error).name === 'AbortError' ? 'Cancelled.' : 'Tablebase server unreachable.' };
  }
}

export function describeTablebase(r: TablebaseResult, sideToMove: 'w' | 'b'): string {
  if (r.status === 'unavailable') return '';
  const mover = sideToMove === 'w' ? 'White' : 'Black';
  const other = sideToMove === 'w' ? 'Black' : 'White';
  switch (r.category) {
    case 'win':
      return `${mover} wins${r.dtm !== null ? ` (mate in ${Math.ceil(Math.abs(r.dtm) / 2)})` : ''}`;
    case 'loss':
      return `${other} wins${r.dtm !== null ? ` (mate in ${Math.ceil(Math.abs(r.dtm) / 2)})` : ''}`;
    case 'draw':
      return 'Draw';
    case 'cursed-win':
      return `${mover} would win, but not within the 50-move rule`;
    case 'blessed-loss':
      return `${other} would win, but not within the 50-move rule`;
    default:
      return 'Unknown';
  }
}
