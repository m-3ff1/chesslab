import { describe, expect, it } from 'vitest';
import { parsePgn, parseSinglePgn, parseCommentCommands } from './parse';
import { writePgn, mainlineSan } from './write';
import { node, ROOT } from '../tree/moveTree';

const OPERA = `[Event "Paris"]
[Site "Paris FRA"]
[Date "1858.??.??"]
[Round "?"]
[White "Paul Morphy"]
[Black "Duke Karl / Count Isouard"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7
8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7
14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`;

describe('PGN parser', () => {
  it('parses a complete game and ends in checkmate', () => {
    const r = parseSinglePgn(OPERA);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.game.headers.White).toBe('Paul Morphy');
    expect(r.game.result).toBe('1-0');
    const sans = mainlineSan(r.game.tree);
    expect(sans).toHaveLength(33);
    expect(sans.at(-1)).toBe('Rd8#');
  });

  it('parses variations, comments, NAGs, suffixes and shapes', () => {
    const pgn = `[Event "t"]\n\n{Start} 1. e4!? (1. d4 d5 (1... Nf6 2. c4) 2. c4) 1... e5 $1 {Solid [%cal Ge1g1,Rd8h4] [%csl Gd4] [%clk 0:02:59]} 2. Nf3 *`;
    const r = parseSinglePgn(pgn);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const t = r.game.tree;
    const root = node(t, ROOT);
    expect(root.comment).toBe('Start');
    expect(root.children).toHaveLength(2);
    const e4 = node(t, root.children[0]!);
    expect(e4.san).toBe('e4');
    expect(e4.nags).toEqual([5]);
    const d4 = node(t, root.children[1]!);
    const d5 = node(t, d4.children[0]!);
    expect(d4.children.map((c) => node(t, c).san)).toEqual(['d5', 'Nf6']);
    expect(node(t, d5.children[0]!).san).toBe('c4');
    const e5 = node(t, e4.children[0]!);
    expect(e5.comment).toBe('Solid');
    expect(e5.nags).toEqual([1]);
    expect(e5.clock).toBe(179);
    expect(e5.shapes).toHaveLength(3);
  });

  it('round-trips through the writer', () => {
    const pgn = `[Event "t"]\n[Result "*"]\n\n1. e4 (1. d4 d5 2. c4) 1... e5 {note} 2. Nf3 Nc6 (2... d6 3. d4) 3. Bb5 *`;
    const a = parseSinglePgn(pgn);
    if (!a.ok) throw new Error(a.error);
    const out = writePgn(a.game.headers, a.game.tree, a.game.result);
    const b = parseSinglePgn(out);
    if (!b.ok) throw new Error(b.error);
    expect(Object.keys(b.game.tree.nodes).length).toBe(Object.keys(a.game.tree.nodes).length);
    expect(mainlineSan(b.game.tree)).toEqual(mainlineSan(a.game.tree));
    expect(out).toContain('(1. d4 d5 2. c4)');
    expect(out).toContain('(2... d6 3. d4)');
  });

  it('splits multi-game files and reports bad games without aborting', () => {
    const text = `${OPERA}\n\n[Event "Bad"]\n\n1. e4 e5 2. Ke3 Ke6 *\n\n[Event "Good"]\n\n1. d4 d5 *\n`;
    const { games, errors } = parsePgn(text);
    expect(games.map((g) => g.headers.Event)).toEqual(['Paris', 'Good']);
    expect(errors).toHaveLength(1);
    expect(errors[0]!.message).toContain('Ke3');
    expect(errors[0]!.index).toBe(1);
  });

  it('honours FEN/SetUp headers', () => {
    const pgn = `[SetUp "1"]\n[FEN "4k3/8/4K3/4P3/8/8/8/8 w - - 0 1"]\n\n1. Kd6 Kd8 2. e6 *`;
    const r = parseSinglePgn(pgn);
    expect(r.ok && mainlineSan(r.game.tree)).toEqual(['Kd6', 'Kd8', 'e6']);
  });

  it('accepts fused move numbers and zero castling', () => {
    const r = parseSinglePgn('1.e4 e5 2.Nf3 Nc6 3.Bc4 Bc5 4.0-0 *');
    expect(r.ok && mainlineSan(r.game.tree).at(-1)).toBe('O-O');
  });

  it('extracts comment commands', () => {
    const c = parseCommentCommands('[%clk 1:00:00] Good idea [%eval 0.3]');
    expect(c).toEqual({ text: 'Good idea', shapes: [], clock: 3600 });
  });

  it('enforces resource limits', () => {
    const { errors } = parsePgn('1. e4 e5 2. Nf3 Nc6 *', { maxGames: 10, maxPliesPerGame: 2, maxNodesPerGame: 100, maxVariationDepth: 4, maxCommentLength: 10 });
    expect(errors[0]?.message).toContain('size limit');
  });
});

describe('game boundaries', () => {
  it('does not count a duplicated result token as another game', () => {
    const { games, errors } = parsePgn('[Event "a"]\n\n1. e4 e5 1-0 1-0\n\n[Event "b"]\n\n1. d4 *\n');
    expect(errors).toEqual([]);
    expect(games.map((g) => g.headers.Event)).toEqual(['a', 'b']);
  });
});
