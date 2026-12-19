import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js';
import { PIECE_VALUE, opposite, parseUci, materialBalance } from '../chess/position';

/**
 * Static tactical feature detection used by game-review explanations and
 * for tagging personal puzzles. These detectors are deliberately simple,
 * deterministic and explainable; they describe what is on the board, and the
 * engine line decides whether it matters.
 */

const FILES = 'abcdefgh';
const sqToXY = (s: Square): [number, number] => [FILES.indexOf(s[0]!), Number(s[1]) - 1];
const xyToSq = (x: number, y: number): Square | null => (x >= 0 && x < 8 && y >= 0 && y < 8 ? (`${FILES[x]}${y + 1}` as Square) : null);

const ORTHO: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const DIAG: [number, number][] = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const KNIGHT: [number, number][] = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];

export const PIECE_NAME: Record<PieceSymbol, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

export interface Placed {
  square: Square;
  type: PieceSymbol;
  color: Color;
}

export function piecesOf(c: Chess, color?: Color): Placed[] {
  const out: Placed[] = [];
  for (const row of c.board()) for (const p of row) if (p && (!color || p.color === color)) out.push({ square: p.square, type: p.type, color: p.color });
  return out;
}

/** Squares a piece attacks (pseudo-legal, ignoring pins), stopping sliders at the first blocker. */
export function attacksFrom(c: Chess, sq: Square): Square[] {
  const p = c.get(sq);
  if (!p) return [];
  const [x, y] = sqToXY(sq);
  const out: Square[] = [];
  const ray = (dirs: [number, number][]) => {
    for (const [dx, dy] of dirs) {
      let cx = x + dx;
      let cy = y + dy;
      for (;;) {
        const s = xyToSq(cx, cy);
        if (!s) break;
        out.push(s);
        if (c.get(s)) break;
        cx += dx;
        cy += dy;
      }
    }
  };
  switch (p.type) {
    case 'p': {
      const dy = p.color === 'w' ? 1 : -1;
      for (const dx of [-1, 1]) {
        const s = xyToSq(x + dx, y + dy);
        if (s) out.push(s);
      }
      break;
    }
    case 'n':
      for (const [dx, dy] of KNIGHT) {
        const s = xyToSq(x + dx, y + dy);
        if (s) out.push(s);
      }
      break;
    case 'k':
      for (const [dx, dy] of [...ORTHO, ...DIAG]) {
        const s = xyToSq(x + dx, y + dy);
        if (s) out.push(s);
      }
      break;
    case 'b':
      ray(DIAG);
      break;
    case 'r':
      ray(ORTHO);
      break;
    case 'q':
      ray([...ORTHO, ...DIAG]);
      break;
  }
  return out;
}

function lowestAttackerValue(c: Chess, sq: Square, by: Color): number | null {
  const att = c.attackers(sq, by);
  if (att.length === 0) return null;
  return Math.min(...att.map((a) => {
    const t = c.get(a)!.type;
    return t === 'k' ? 100 : PIECE_VALUE[t];
  }));
}

/**
 * A piece is "loose" when the opponent attacks it and either nothing defends
 * it or the cheapest attacker is worth less than the piece.
 */
export function loosePieces(fen: string, color: Color): Placed[] {
  const c = new Chess(fen);
  const enemy = opposite(color);
  return piecesOf(c, color).filter((p) => {
    if (p.type === 'k') return false;
    const low = lowestAttackerValue(c, p.square, enemy);
    if (low === null) return false;
    const defended = c.attackers(p.square, color).length > 0;
    return !defended || low < PIECE_VALUE[p.type];
  });
}

export interface ForkInfo {
  square: Square;
  piece: PieceSymbol;
  targets: Placed[];
}

/** Does the piece that just moved to `to` attack two or more worthwhile enemy targets? */
export function forkAfterMove(fenAfter: string, to: Square): ForkInfo | null {
  const c = new Chess(fenAfter);
  const p = c.get(to);
  if (!p) return null;
  const enemy = opposite(p.color);
  const myValue = p.type === 'k' ? 100 : PIECE_VALUE[p.type];
  const targets: Placed[] = [];
  for (const s of attacksFrom(c, to)) {
    const t = c.get(s);
    if (!t || t.color !== enemy) continue;
    const tv = t.type === 'k' ? 100 : PIECE_VALUE[t.type];
    const undefended = c.attackers(s, enemy).length === 0;
    if (t.type === 'k' || tv > myValue || (undefended && tv >= 3)) targets.push({ square: s, type: t.type, color: t.color });
  }
  return targets.length >= 2 ? { square: to, piece: p.type, targets } : null;
}

export interface PinInfo {
  pinner: Placed;
  pinned: Placed;
  behind: Placed;
  absolute: boolean;
}

/** Pins against `color`: a `color` piece that cannot move off a line without exposing the king, queen or rook behind it. */
export function pinsAgainst(fen: string, color: Color): PinInfo[] {
  const c = new Chess(fen);
  const out: PinInfo[] = [];
  const valuable = piecesOf(c, color).filter((p) => p.type === 'k' || p.type === 'q' || p.type === 'r');
  for (const target of valuable) {
    const [x, y] = sqToXY(target.square);
    for (const [dirs, sliders] of [[ORTHO, ['r', 'q']], [DIAG, ['b', 'q']]] as const) {
      for (const [dx, dy] of dirs) {
        let first: Placed | null = null;
        let cx = x + dx;
        let cy = y + dy;
        for (;;) {
          const s = xyToSq(cx, cy);
          if (!s) break;
          const p = c.get(s);
          if (p) {
            if (!first) {
              if (p.color !== color) break;
              first = { square: s, type: p.type, color: p.color };
            } else {
              if (p.color !== color && (sliders as readonly string[]).includes(p.type)) {
                const tv = target.type === 'k' ? 100 : PIECE_VALUE[target.type];
                if (first.type !== 'k' && PIECE_VALUE[first.type] < tv) {
                  out.push({ pinner: { square: s, type: p.type, color: p.color }, pinned: first, behind: target, absolute: target.type === 'k' });
                }
              }
              break;
            }
          }
          cx += dx;
          cy += dy;
        }
      }
    }
  }
  return out;
}

/** Skewer: the slider that just moved attacks a high-value piece with a lesser enemy piece behind it on the same line. */
export function skewerAfterMove(fenAfter: string, to: Square): { front: Placed; back: Placed } | null {
  const c = new Chess(fenAfter);
  const p = c.get(to);
  if (!p || !['b', 'r', 'q'].includes(p.type)) return null;
  const enemy = opposite(p.color);
  const dirs = p.type === 'b' ? DIAG : p.type === 'r' ? ORTHO : [...ORTHO, ...DIAG];
  const [x, y] = sqToXY(to);
  for (const [dx, dy] of dirs) {
    let front: Placed | null = null;
    let cx = x + dx;
    let cy = y + dy;
    for (;;) {
      const s = xyToSq(cx, cy);
      if (!s) break;
      const q = c.get(s);
      if (q) {
        if (!front) {
          if (q.color !== enemy || !['k', 'q', 'r'].includes(q.type)) break;
          front = { square: s, type: q.type, color: q.color };
        } else {
          const fv = front.type === 'k' ? 100 : PIECE_VALUE[front.type];
          if (q.color === enemy && q.type !== 'k' && PIECE_VALUE[q.type] < fv && PIECE_VALUE[q.type] >= 3) return { front, back: { square: s, type: q.type, color: q.color } };
          break;
        }
      }
      cx += dx;
      cy += dy;
    }
  }
  return null;
}

/** Discovered attack: moving a piece opens a line for a friendly slider onto the king or a piece worth 3+. */
export function discoveredAttack(fenBefore: string, uci: string): { slider: Placed; target: Placed; check: boolean } | null {
  const mv = parseUci(uci);
  if (!mv) return null;
  const before = new Chess(fenBefore);
  const mover = before.get(mv.from);
  if (!mover) return null;
  const after = new Chess(fenBefore);
  try {
    after.move(mv);
  } catch {
    return null;
  }
  const enemy = opposite(mover.color);
  for (const s of piecesOf(after, mover.color)) {
    if (s.square === mv.to || !['b', 'r', 'q'].includes(s.type)) continue;
    const prev = new Set(before.get(s.square) ? attacksFrom(before, s.square) : []);
    for (const a of attacksFrom(after, s.square)) {
      if (prev.has(a)) continue;
      const t = after.get(a);
      if (t && t.color === enemy && (t.type === 'k' || PIECE_VALUE[t.type] >= 3)) return { slider: s, target: { square: a, type: t.type, color: t.color }, check: t.type === 'k' };
    }
  }
  return null;
}

export function isBackRankMate(fen: string): boolean {
  const c = new Chess(fen);
  if (!c.isCheckmate()) return false;
  const mated = c.turn();
  const king = piecesOf(c, mated).find((p) => p.type === 'k')!;
  const backRank = mated === 'w' ? '1' : '8';
  if (king.square[1] !== backRank) return false;
  const checkers = c.attackers(king.square, opposite(mated)).map((s) => c.get(s)!.type);
  return checkers.length > 0 && checkers.every((t) => t === 'r' || t === 'q');
}

export function isSmotheredMate(fen: string): boolean {
  const c = new Chess(fen);
  if (!c.isCheckmate()) return false;
  const mated = c.turn();
  const king = piecesOf(c, mated).find((p) => p.type === 'k')!;
  const checkers = c.attackers(king.square, opposite(mated)).map((s) => c.get(s)!.type);
  if (checkers.length !== 1 || checkers[0] !== 'n') return false;
  const [x, y] = sqToXY(king.square);
  for (const [dx, dy] of [...ORTHO, ...DIAG]) {
    const s = xyToSq(x + dx, y + dy);
    if (!s) continue;
    const p = c.get(s);
    if (!p || p.color !== mated) return false;
  }
  return true;
}

export type DetectedTheme =
  | 'fork'
  | 'pin'
  | 'skewer'
  | 'discoveredAttack'
  | 'promotion'
  | 'sacrifice'
  | 'backRankMate'
  | 'smotheredMate'
  | 'mateIn1'
  | 'mateIn2'
  | 'mateIn3'
  | 'mate'
  | 'hangingPiece'
  | 'defensiveMove';

/**
 * Tags a solution line (UCI moves starting with the solver's move).
 * Only motifs that the detectors can verify are returned.
 */
export function detectThemes(startFen: string, line: readonly string[]): DetectedTheme[] {
  const themes = new Set<DetectedTheme>();
  const c = new Chess(startFen);
  const solver = c.turn();
  const startBal = materialBalance(startFen) * (solver === 'w' ? 1 : -1);
  let minBal = startBal;
  const startLoose = loosePieces(startFen, opposite(solver));
  for (let i = 0; i < line.length; i++) {
    const mv = parseUci(line[i]!);
    if (!mv) break;
    const fenBefore = c.fen();
    let played;
    try {
      played = c.move(mv);
    } catch {
      break;
    }
    const fenAfter = c.fen();
    const bal = materialBalance(fenAfter) * (solver === 'w' ? 1 : -1);
    minBal = Math.min(minBal, bal);
    if (played.color !== solver) continue;
    if (played.promotion) themes.add('promotion');
    if (forkAfterMove(fenAfter, played.to)) themes.add('fork');
    if (skewerAfterMove(fenAfter, played.to)) themes.add('skewer');
    if (pinsAgainst(fenAfter, opposite(solver)).some((p) => p.pinner.square === played.to)) themes.add('pin');
    if (discoveredAttack(fenBefore, line[i]!)) themes.add('discoveredAttack');
    if (i === 0 && startLoose.some((p) => p.square === played.to) && played.captured) themes.add('hangingPiece');
  }
  const endBal = materialBalance(c.fen()) * (solver === 'w' ? 1 : -1);
  if (minBal <= startBal - 2 && (endBal >= startBal || c.isCheckmate())) themes.add('sacrifice');
  if (c.isCheckmate()) {
    const solverMoves = Math.ceil(line.length / 2);
    themes.add(solverMoves === 1 ? 'mateIn1' : solverMoves === 2 ? 'mateIn2' : solverMoves === 3 ? 'mateIn3' : 'mate');
    if (isBackRankMate(c.fen())) themes.add('backRankMate');
    if (isSmotheredMate(c.fen())) themes.add('smotheredMate');
  }
  return [...themes];
}
