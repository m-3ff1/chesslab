import { Chess, type Color } from 'chess.js';
import { materialCount, PIECE_VALUE, opposite } from './position';

export interface PawnFeatures {
  doubled: string[];
  isolated: string[];
  passed: string[];
  islands: number;
}

export interface Characteristics {
  material: { w: number; b: number; balance: number; imbalance: string[] };
  pawns: Record<Color, PawnFeatures>;
  castling: Record<Color, 'castled-short' | 'castled-long' | 'can-castle' | 'cannot-castle'>;
  bishopPair: Record<Color, boolean>;
  openFiles: string[];
  mobility: Record<Color, number>;
}

const FILES = 'abcdefgh';

function pawnFeatures(c: Chess, color: Color): PawnFeatures {
  const mine: [number, number][] = [];
  const theirs: [number, number][] = [];
  for (const row of c.board())
    for (const p of row)
      if (p?.type === 'p') (p.color === color ? mine : theirs).push([FILES.indexOf(p.square[0]!), Number(p.square[1])]);
  const files = new Map<number, number>();
  for (const [f] of mine) files.set(f, (files.get(f) ?? 0) + 1);
  const doubled = [...files.entries()].filter(([, n]) => n > 1).map(([f]) => FILES[f]!);
  const isolated = [...files.keys()].filter((f) => !files.has(f - 1) && !files.has(f + 1)).map((f) => FILES[f]!);
  const dir = color === 'w' ? 1 : -1;
  const passed = mine
    .filter(([f, r]) => !theirs.some(([tf, tr]) => Math.abs(tf - f) <= 1 && (tr - r) * dir > 0))
    .map(([f, r]) => `${FILES[f]}${r}`);
  let islands = 0;
  for (let f = 0; f < 8; f++) if (files.has(f) && !files.has(f - 1)) islands++;
  return { doubled, isolated, passed, islands };
}

export function characteristics(fen: string): Characteristics {
  const c = new Chess(fen);
  const mc = materialCount(fen);
  const pts = (s: Color) => (['p', 'n', 'b', 'r', 'q'] as const).reduce((t, p) => t + mc[s][p] * PIECE_VALUE[p], 0);
  const imbalance: string[] = [];
  const names: Record<string, string> = { q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };
  for (const p of ['q', 'r', 'b', 'n', 'p'] as const) {
    const d = mc.w[p] - mc.b[p];
    if (d !== 0) imbalance.push(`${d > 0 ? 'White' : 'Black'} +${Math.abs(d)} ${names[p]}${Math.abs(d) > 1 ? 's' : ''}`);
  }
  const castle = (s: Color): Characteristics['castling'][Color] => {
    const rights = c.getCastlingRights(s);
    const k = c.board().flat().find((p) => p?.type === 'k' && p.color === s);
    const home = s === 'w' ? '1' : '8';
    if (k && k.square[1] === home && (k.square[0] === 'g' || k.square[0] === 'h') && !rights.k && !rights.q) return 'castled-short';
    if (k && k.square[1] === home && (k.square[0] === 'c' || k.square[0] === 'b') && !rights.k && !rights.q) return 'castled-long';
    return rights.k || rights.q ? 'can-castle' : 'cannot-castle';
  };
  const openFiles: string[] = [];
  for (let f = 0; f < 8; f++) {
    let pawn = false;
    for (let r = 1; r <= 8; r++) if (c.get(`${FILES[f]}${r}` as never)?.type === 'p') pawn = true;
    if (!pawn) openFiles.push(FILES[f]!);
  }
  const mob = (s: Color) => {
    try {
      if (c.turn() === s) return c.moves().length;
      const parts = fen.split(' ');
      parts[1] = s;
      parts[3] = '-';
      return new Chess(parts.join(' ')).moves().length;
    } catch {
      return 0;
    }
  };
  return {
    material: { w: pts('w'), b: pts('b'), balance: pts('w') - pts('b'), imbalance },
    pawns: { w: pawnFeatures(c, 'w'), b: pawnFeatures(c, 'b') },
    castling: { w: castle('w'), b: castle('b') },
    bishopPair: { w: mc.w.b >= 2, b: mc.b.b >= 2 },
    openFiles,
    mobility: { w: mob('w'), b: mob('b') },
  };
}

export { opposite };
