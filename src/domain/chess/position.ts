import { Chess, type Color, type PieceSymbol, type Square, type Move } from 'chess.js';

export type { Color, PieceSymbol, Square, Move };

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export const PIECE_VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

export const SQUARES: Square[] = (() => {
  const out: Square[] = [];
  for (const r of ['8', '7', '6', '5', '4', '3', '2', '1'])
    for (const f of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']) out.push(`${f}${r}` as Square);
  return out;
})();

/**
 * Position identity used for caching, transpositions and the opening index.
 * The first four FEN fields: placement, side to move, castling, en passant.
 * chess.js only emits an en-passant square when a capture is actually legal,
 * so transpositions that differ only by an unusable ep square compare equal.
 */
export function positionKey(fen: string): string {
  return fen.split(' ').slice(0, 4).join(' ');
}

export function sideToMove(fen: string): Color {
  return fen.split(' ')[1] === 'b' ? 'b' : 'w';
}

export function fullmoveNumber(fen: string): number {
  return Number(fen.split(' ')[5] ?? '1') || 1;
}

export function opposite(c: Color): Color {
  return c === 'w' ? 'b' : 'w';
}

export type FenCheck = { valid: true; fen: string } | { valid: false; error: string };

export function validateFen(input: string): FenCheck {
  const fen = input.trim().replace(/\s+/g, ' ');
  if (fen.length === 0 || fen.length > 120) return { valid: false, error: 'FEN is empty or too long.' };
  const parts = fen.split(' ');
  // Accept 4-field EPD-style input by adding default clocks.
  const full = parts.length === 4 ? `${fen} 0 1` : fen;
  try {
    const c = new Chess(full);
    const board = c.board().flat();
    const kings = { w: 0, b: 0 };
    for (const p of board) if (p?.type === 'k') kings[p.color]++;
    if (kings.w !== 1 || kings.b !== 1) return { valid: false, error: 'Each side needs exactly one king.' };
    return { valid: true, fen: c.fen() };
  } catch (e) {
    return { valid: false, error: e instanceof Error ? e.message : 'Invalid FEN.' };
  }
}

export function uciOf(m: Pick<Move, 'from' | 'to' | 'promotion'>): string {
  return `${m.from}${m.to}${m.promotion ?? ''}`;
}

export function parseUci(uci: string): { from: Square; to: Square; promotion?: PieceSymbol } | null {
  const m = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/.exec(uci);
  if (!m) return null;
  return { from: m[1] as Square, to: m[2] as Square, promotion: m[3] as PieceSymbol | undefined };
}

/** Applies a UCI move to a FEN. Returns null when the move is illegal. */
export function applyUci(fen: string, uci: string): { fen: string; move: Move } | null {
  const parsed = parseUci(uci);
  if (!parsed) return null;
  try {
    const c = new Chess(fen);
    const move = c.move(parsed);
    return { fen: c.fen(), move };
  } catch {
    return null;
  }
}

export function applySan(fen: string, san: string): { fen: string; move: Move } | null {
  try {
    const c = new Chess(fen);
    const move = c.move(san);
    return { fen: c.fen(), move };
  } catch {
    return null;
  }
}

export function uciToSan(fen: string, uci: string): string | null {
  return applyUci(fen, uci)?.move.san ?? null;
}

/** Converts a UCI principal variation into SAN, stopping at the first illegal move. */
export function pvToSan(fen: string, pv: readonly string[], limit = 24): string[] {
  const c = new Chess(fen);
  const out: string[] = [];
  for (const uci of pv.slice(0, limit)) {
    const p = parseUci(uci);
    if (!p) break;
    try {
      out.push(c.move(p).san);
    } catch {
      break;
    }
  }
  return out;
}

export function legalMoves(fen: string): Move[] {
  return new Chess(fen).moves({ verbose: true });
}

/** chessground "dests" map: from-square -> legal to-squares. */
export function legalDests(fen: string): Map<Square, Square[]> {
  const dests = new Map<Square, Square[]>();
  for (const m of legalMoves(fen)) {
    const list = dests.get(m.from);
    if (list) list.push(m.to);
    else dests.set(m.from, [m.to]);
  }
  return dests;
}

export type MaterialCount = Record<Color, Record<PieceSymbol, number>>;

export function materialCount(fen: string): MaterialCount {
  const count: MaterialCount = {
    w: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 },
    b: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 },
  };
  const placement = fen.split(' ')[0] ?? '';
  for (const ch of placement) {
    const lower = ch.toLowerCase();
    if ('pnbrqk'.includes(lower)) count[ch === lower ? 'b' : 'w'][lower as PieceSymbol]++;
  }
  return count;
}

export function materialPoints(fen: string): Record<Color, number> {
  const c = materialCount(fen);
  const sum = (s: Color) =>
    (Object.keys(c[s]) as PieceSymbol[]).reduce((t, p) => t + c[s][p] * PIECE_VALUE[p], 0);
  return { w: sum('w'), b: sum('b') };
}

/** Material balance from White's point of view, in pawns. */
export function materialBalance(fen: string): number {
  const m = materialPoints(fen);
  return m.w - m.b;
}

const START_COUNTS: Record<PieceSymbol, number> = { p: 8, n: 2, b: 2, r: 2, q: 1, k: 1 };

/** Pieces each side has lost relative to the initial army (promotions can make this negative; clamped). */
export function capturedPieces(fen: string): Record<Color, PieceSymbol[]> {
  const c = materialCount(fen);
  const lost = (s: Color) => {
    const out: PieceSymbol[] = [];
    for (const p of ['q', 'r', 'b', 'n', 'p'] as PieceSymbol[]) {
      const n = Math.max(0, START_COUNTS[p] - c[s][p]);
      for (let i = 0; i < n; i++) out.push(p);
    }
    return out;
  };
  return { w: lost('w'), b: lost('b') };
}

/** Non-pawn material, used for game phase detection. */
export function nonPawnMaterial(fen: string): number {
  const c = materialCount(fen);
  let t = 0;
  for (const s of ['w', 'b'] as Color[]) t += c[s].n * 3 + c[s].b * 3 + c[s].r * 5 + c[s].q * 9;
  return t;
}

export type GamePhase = 'opening' | 'middlegame' | 'endgame';

/**
 * Phase rule (documented in docs/METRICS.md):
 *  - endgame when non-pawn material on the board is <= 26 points (e.g. R+B vs R+N+... ),
 *    or when both queens are gone and non-pawn material <= 30;
 *  - opening for the first 20 plies while not yet an endgame;
 *  - middlegame otherwise.
 */
export function gamePhase(fen: string, ply: number): GamePhase {
  const npm = nonPawnMaterial(fen);
  const c = materialCount(fen);
  const queensOff = c.w.q === 0 && c.b.q === 0;
  if (npm <= 26 || (queensOff && npm <= 30)) return 'endgame';
  if (ply <= 20) return 'opening';
  return 'middlegame';
}

export type DrawReason =
  | 'stalemate'
  | 'insufficient-material'
  | 'fivefold-repetition'
  | 'seventy-five-move-rule';
export type ClaimableDraw = 'threefold-repetition' | 'fifty-move-rule';

export type GameStatus =
  | { kind: 'ongoing'; inCheck: boolean; claimable: ClaimableDraw[] }
  | { kind: 'checkmate'; winner: Color }
  | { kind: 'draw'; reason: DrawReason };

/**
 * FIDE Laws of Chess status. Automatic draws (stalemate, dead position by
 * insufficient material, fivefold repetition, 75-move rule) end the game.
 * Threefold repetition and the 50-move rule are claimable and are reported
 * alongside an ongoing status so the UI can offer the claim.
 *
 * @param history position keys of every position reached so far, including the current one.
 */
export function gameStatus(fen: string, history: readonly string[]): GameStatus {
  const c = new Chess(fen);
  if (c.isCheckmate()) return { kind: 'checkmate', winner: opposite(c.turn()) };
  if (c.isStalemate()) return { kind: 'draw', reason: 'stalemate' };
  if (c.isInsufficientMaterial()) return { kind: 'draw', reason: 'insufficient-material' };
  const key = positionKey(fen);
  const reps = history.filter((k) => k === key).length;
  if (reps >= 5) return { kind: 'draw', reason: 'fivefold-repetition' };
  const halfmove = Number(fen.split(' ')[4] ?? '0');
  if (halfmove >= 150) return { kind: 'draw', reason: 'seventy-five-move-rule' };
  const claimable: ClaimableDraw[] = [];
  if (reps >= 3) claimable.push('threefold-repetition');
  if (halfmove >= 100) claimable.push('fifty-move-rule');
  return { kind: 'ongoing', inCheck: c.inCheck(), claimable };
}

export function describeStatus(s: GameStatus): string {
  switch (s.kind) {
    case 'checkmate':
      return `Checkmate — ${s.winner === 'w' ? 'White' : 'Black'} wins`;
    case 'draw':
      return {
        stalemate: 'Draw by stalemate',
        'insufficient-material': 'Draw — insufficient material',
        'fivefold-repetition': 'Draw by fivefold repetition',
        'seventy-five-move-rule': 'Draw by the 75-move rule',
      }[s.reason];
    case 'ongoing':
      return s.inCheck ? 'Check' : 'In progress';
  }
}

export function resultOfStatus(s: GameStatus): '1-0' | '0-1' | '1/2-1/2' | '*' {
  if (s.kind === 'checkmate') return s.winner === 'w' ? '1-0' : '0-1';
  if (s.kind === 'draw') return '1/2-1/2';
  return '*';
}

export function kingSquare(fen: string, color: Color): Square | null {
  const c = new Chess(fen);
  for (const sq of SQUARES) {
    const p = c.get(sq);
    if (p && p.type === 'k' && p.color === color) return sq;
  }
  return null;
}

export function isPromotionMove(fen: string, from: Square, to: Square): boolean {
  const c = new Chess(fen);
  const p = c.get(from);
  if (!p || p.type !== 'p') return false;
  return (p.color === 'w' && to[1] === '8') || (p.color === 'b' && to[1] === '1');
}

export function moveNumberLabel(ply: number): string {
  // ply is the index of the move in the game starting at 1 for White's first move.
  const n = Math.ceil(ply / 2);
  return ply % 2 === 1 ? `${n}.` : `${n}…`;
}
