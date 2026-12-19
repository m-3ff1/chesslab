import { Chess } from 'chess.js';

/**
 * Fast SAN resolution for bulk PGN import.
 *
 * chess.js's public move() builds a full Move object (SAN for every legal
 * candidate, before/after FEN, check detection), which costs ~65 µs per move
 * and dominates large imports. This path uses chess.js's internal legal move
 * generator (chess.js is pinned in package.json), filters candidates by the
 * parsed SAN fields, and computes SAN only for the chosen move. Any
 * unexpected input falls back to the public API, so results are identical
 * (verified by fastMove.test.ts against the public API).
 */

interface InternalMove {
  color: 'w' | 'b';
  from: number;
  to: number;
  piece: string;
  captured?: string;
  promotion?: string;
  flags: number;
}

interface ChessInternals {
  _moves(opts: { legal?: boolean; piece?: string }): InternalMove[];
  _makeMove(m: InternalMove): void;
  _undoMove(): unknown;
  _isKingAttacked(color: 'w' | 'b'): boolean;
  _moveToSan(m: InternalMove, moves: InternalMove[]): string;
  turn(): 'w' | 'b';
}

const FILES = 'abcdefgh';
const alg = (sq: number) => `${FILES[sq & 0xf]}${8 - (sq >> 4)}`;
const SAN_RE = /^([NBRQK])?([a-h])?([1-8])?x?([a-h][1-8])(?:=?([NBRQnbrq]))?[+#]?$/;

const hasInternals = (() => {
  const c = new Chess() as unknown as Partial<ChessInternals>;
  return ['_moves', '_makeMove', '_undoMove', '_isKingAttacked', '_moveToSan'].every((k) => typeof (c as Record<string, unknown>)[k] === 'function');
})();

export interface Played {
  san: string;
  uci: string;
}

function publicMove(c: Chess, input: string): Played | null {
  try {
    const m = c.move(input, { strict: false });
    return { san: m.san, uci: `${m.from}${m.to}${m.promotion ?? ''}` };
  } catch {
    return null;
  }
}

export function playSan(c: Chess, input: string): Played | null {
  if (!hasInternals) return publicMove(c, input);
  const ci = c as unknown as ChessInternals;
  const s = input.replace(/[!?]+$/, '');
  const us = ci.turn();
  // Pseudo-legal generation is cheap; only the few matching candidates are checked for legality.
  const legal = (m: InternalMove) => {
    ci._makeMove(m);
    const ok = !ci._isKingAttacked(us);
    ci._undoMove();
    return ok;
  };
  let pseudo: InternalMove[];
  let match: (m: InternalMove) => boolean;
  if (/^O-O(-O)?[+#]?$/.test(s)) {
    // Castling legality (path not attacked) is enforced by chess.js's generator.
    const long = s.startsWith('O-O-O');
    pseudo = ci._moves({ legal: true, piece: 'k' });
    match = (m) => Math.abs((m.from & 0xf) - (m.to & 0xf)) === 2 && (m.to & 0xf) === (long ? 2 : 6);
  } else {
    const p = SAN_RE.exec(s);
    if (!p) return publicMove(c, input);
    const piece = (p[1] ?? 'P').toLowerCase();
    const to = p[4]!;
    const fromFile = p[2];
    const fromRank = p[3];
    const promo = p[5]?.toLowerCase();
    pseudo = ci._moves({ legal: false, piece });
    match = (m) => alg(m.to) === to && (!fromFile || alg(m.from)[0] === fromFile) && (!fromRank || alg(m.from)[1] === fromRank) && (promo ? m.promotion === promo : !m.promotion);
  }
  const candidates = pseudo.filter((m) => match(m) && legal(m));
  // Same-piece, same-target legal moves are all that SAN disambiguation looks at.
  const peers = candidates.length === 1 ? pseudo.filter((m) => m.to === candidates[0]!.to && legal(m)) : [];
  if (candidates.length !== 1) return publicMove(c, input);
  const m = candidates[0]!;
  const san = ci._moveToSan(m, peers);
  ci._makeMove(m);
  return { san, uci: `${alg(m.from)}${alg(m.to)}${m.promotion ?? ''}` };
}
