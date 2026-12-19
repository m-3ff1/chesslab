import { Chess } from 'chess.js';
import { START_FEN, parseUci, uciOf } from '../chess/position';
import { createTree, type MoveTree, type Shape, type Brush, type TreeNode, ROOT } from '../tree/moveTree';
import { playSan } from './fastMove';
import { SUFFIX_TO_NAG } from './nag';

export type GameResult = '1-0' | '0-1' | '1/2-1/2' | '*';

export interface ParsedGame {
  /** Zero-based index of the game inside the source text. */
  index: number;
  headers: Record<string, string>;
  tree: MoveTree;
  result: GameResult;
  /** The exact source text for this game, preserved for provenance. */
  source: string;
}

export interface PgnError {
  index: number;
  message: string;
  excerpt: string;
}

export interface PgnLimits {
  maxGames: number;
  maxPliesPerGame: number;
  maxNodesPerGame: number;
  maxVariationDepth: number;
  maxCommentLength: number;
}

export const DEFAULT_PGN_LIMITS: PgnLimits = {
  maxGames: 50_000,
  maxPliesPerGame: 1_000,
  maxNodesPerGame: 20_000,
  maxVariationDepth: 64,
  maxCommentLength: 20_000,
};

type Token =
  | { t: 'tag'; key: string; value: string }
  | { t: 'comment'; text: string }
  | { t: 'nag'; n: number }
  | { t: 'open' }
  | { t: 'close' }
  | { t: 'result'; r: GameResult }
  | { t: 'move'; san: string; suffix: string }
  | { t: 'gameBreak' };

const RESULT_RE = /^(1-0|0-1|1\/2-1\/2|½-½|\*)$/;

/**
 * Tokenizes PGN text. Handles tag pairs, brace and semicolon comments, `%`
 * escape lines, NAGs, move numbers fused to moves ("12.Nf3"), suffix
 * annotations, nested variations and game termination markers.
 */
function* tokenize(text: string): Generator<Token & { pos: number }> {
  const n = text.length;
  let i = 0;
  let atLineStart = true;
  while (i < n) {
    const ch = text[i]!;
    if (ch === '\n') {
      atLineStart = true;
      i++;
      continue;
    }
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\uFEFF') {
      i++;
      continue;
    }
    if (atLineStart && ch === '%') {
      while (i < n && text[i] !== '\n') i++;
      continue;
    }
    atLineStart = false;
    const pos = i;
    if (ch === '[') {
      const end = text.indexOf(']', i);
      const body = text.slice(i + 1, end < 0 ? n : end);
      i = end < 0 ? n : end + 1;
      const m = /^\s*([A-Za-z0-9_]+)\s+"((?:[^"\\]|\\.)*)"\s*$/.exec(body);
      if (m) yield { t: 'tag', key: m[1]!, value: m[2]!.replace(/\\(.)/g, '$1'), pos };
      continue;
    }
    if (ch === '{') {
      const end = text.indexOf('}', i);
      const body = text.slice(i + 1, end < 0 ? n : end);
      i = end < 0 ? n : end + 1;
      yield { t: 'comment', text: body, pos };
      continue;
    }
    if (ch === ';') {
      const end = text.indexOf('\n', i);
      yield { t: 'comment', text: text.slice(i + 1, end < 0 ? n : end), pos };
      i = end < 0 ? n : end;
      continue;
    }
    if (ch === '(') {
      i++;
      yield { t: 'open', pos };
      continue;
    }
    if (ch === ')') {
      i++;
      yield { t: 'close', pos };
      continue;
    }
    if (ch === '$') {
      let j = i + 1;
      while (j < n && /\d/.test(text[j]!)) j++;
      yield { t: 'nag', n: Number(text.slice(i + 1, j)), pos };
      i = j;
      continue;
    }
    // Read a symbol up to a delimiter.
    let j = i;
    while (j < n && !' \t\r\n(){}[];'.includes(text[j]!)) j++;
    let word = text.slice(i, j);
    i = j;
    if (RESULT_RE.test(word)) {
      yield { t: 'result', r: word === '½-½' ? '1/2-1/2' : (word as GameResult), pos };
      continue;
    }
    // Strip a leading move number: "12.", "12...", "12.Nf3".
    const num = /^\d+\.*(\.\.\.)?/.exec(word);
    if (num) {
      word = word.slice(num[0].length);
      if (word.length === 0) continue;
      if (!num[0].includes('.') && /^\d/.test(num[0])) {
        // Bare number without a dot followed by text, e.g. "1" then "e4" is unusual; keep going.
      }
    }
    if (word === '') continue;
    const sm = /^(.*?)([!?]{1,2})?$/.exec(word)!;
    let san = sm[1]!;
    const suffix = sm[2] ?? '';
    san = san.replace(/^0-0-0/, 'O-O-O').replace(/^0-0/, 'O-O').replace(/e\.p\.$/, '');
    if (san === '') {
      // Lone suffix like "!" separated by space.
      if (suffix) yield { t: 'nag', n: SUFFIX_TO_NAG[suffix] ?? 0, pos };
      continue;
    }
    yield { t: 'move', san, suffix, pos };
  }
}

const BRUSH: Record<string, Brush> = { G: 'green', R: 'red', B: 'blue', Y: 'yellow' };

/** Extracts embedded commands ([%cal], [%csl], [%clk]) from comment text. */
export function parseCommentCommands(raw: string): { text: string; shapes: Shape[]; clock: number | null } {
  const shapes: Shape[] = [];
  let clock: number | null = null;
  const text = raw
    .replace(/\[%(cal|csl)\s+([^\]]*)\]/g, (_m, kind: string, list: string) => {
      for (const item of list.split(',')) {
        const s = item.trim();
        const m = kind === 'cal' ? /^([GRBY])([a-h][1-8])([a-h][1-8])$/.exec(s) : /^([GRBY])([a-h][1-8])$/.exec(s);
        if (!m) continue;
        shapes.push(
          kind === 'cal'
            ? { brush: BRUSH[m[1]!]!, orig: m[2] as Shape['orig'], dest: m[3] as Shape['orig'] }
            : { brush: BRUSH[m[1]!]!, orig: m[2] as Shape['orig'] },
        );
      }
      return '';
    })
    .replace(/\[%clk\s+(\d+):(\d{1,2}):(\d{1,2}(?:\.\d+)?)\]/g, (_m, h: string, mi: string, s: string) => {
      clock = Number(h) * 3600 + Number(mi) * 60 + Number(s);
      return '';
    })
    .replace(/\[%[a-zA-Z]+[^\]]*\]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return { text, shapes, clock };
}

interface Builder {
  headers: Record<string, string>;
  tree: MoveTree | null;
  cur: string;
  last: string | null;
  stack: { cur: string; last: string | null }[];
  pendingComment: string;
  result: GameResult;
  error: string | null;
  plies: number;
  start: number;
  sawMoves: boolean;
}

function newBuilder(start: number): Builder {
  return { headers: {}, tree: null, cur: ROOT, last: null, stack: [], pendingComment: '', result: '*', error: null, plies: 0, start, sawMoves: false };
}

function ensureTree(b: Builder): MoveTree {
  if (b.tree) return b.tree;
  let fen = START_FEN;
  if (b.headers.FEN && (b.headers.SetUp === '1' || b.headers.SetUp === undefined)) fen = b.headers.FEN;
  try {
    fen = new Chess(fen).fen();
  } catch {
    b.error = `Invalid FEN header: ${b.headers.FEN}`;
    fen = START_FEN;
  }
  b.tree = createTree(fen);
  return b.tree;
}

function patchNode(tree: MoveTree, id: string, f: (n: TreeNode) => TreeNode): MoveTree {
  const n = tree.nodes[id];
  if (!n) return tree;
  // In-place mutation is safe here: the tree is private to the parser until finished.
  tree.nodes[id] = f(n);
  return tree;
}

/**
 * Fast mutable add used only during parsing. A single board follows the line
 * being read; it is rebuilt from FEN only when a variation branches off, so
 * main-line moves cost one chess.js move each.
 */
interface Cursor {
  chess: Chess | null;
  at: string | null;
}

function parserAdd(tree: MoveTree, parentId: string, san: string, cur: Cursor): string | null {
  const parent = tree.nodes[parentId]!;
  if (!cur.chess || cur.at !== parentId) {
    cur.chess = new Chess(parent.fen);
    cur.at = parentId;
  }
  const c = cur.chess;
  let played: { san: string; uci: string } | null;
  const p = parseUci(san);
  if (p) {
    try {
      const m = c.move(p);
      played = { san: m.san, uci: uciOf(m) };
    } catch {
      played = null;
    }
  } else played = playSan(c, san);
  if (!played) {
    // The board may be in an unknown state after a failed move; rebuild next time.
    cur.chess = null;
    cur.at = null;
    return null;
  }
  const uci = played.uci;
  const existing = parent.children.find((cid) => tree.nodes[cid]!.uci === uci);
  if (existing) {
    cur.at = existing;
    return existing;
  }
  const id = `n${tree.nextId++}`;
  tree.nodes[id] = { id, parent: parentId, children: [], ply: parent.ply + 1, fen: c.fen(), san: played.san, uci, comment: '', nags: [], shapes: [], clock: null };
  parent.children.push(id);
  cur.at = id;
  return id;
}

/**
 * Parses one or more PGN games. Each game is either returned or reported as
 * an error with its index; a bad game never aborts the rest of the file.
 * `onProgress` receives the character offset reached.
 */
export function parsePgn(
  text: string,
  limits: PgnLimits = DEFAULT_PGN_LIMITS,
  onGame?: (g: ParsedGame) => void,
  onProgress?: (offset: number, total: number) => void,
): { games: ParsedGame[]; errors: PgnError[] } {
  const games: ParsedGame[] = [];
  const errors: PgnError[] = [];
  let index = 0;
  let b = newBuilder(0);
  let lastPos = 0;
  let tokenCount = 0;
  const cursor: Cursor = { chess: null, at: null };

  const finish = (end: number) => {
    // A game needs headers or moves; a stray result token on its own is not a game.
    const hasContent = b.sawMoves || Object.keys(b.headers).length > 0;
    if (!hasContent) {
      b = newBuilder(end);
      return;
    }
    const source = text.slice(b.start, end).trim();
    if (b.error) {
      errors.push({ index, message: b.error, excerpt: source.slice(0, 200) });
    } else if (games.length + errors.length >= limits.maxGames) {
      errors.push({ index, message: `Game limit of ${limits.maxGames} reached; remaining games skipped.`, excerpt: '' });
    } else {
      const tree = ensureTree(b);
      if (b.pendingComment) patchNode(tree, b.last ?? ROOT, (n) => ({ ...n, comment: [n.comment, b.pendingComment].filter(Boolean).join(' ') }));
      const headerResult = b.headers.Result;
      const result: GameResult = b.result !== '*' ? b.result : headerResult && RESULT_RE.test(headerResult) ? (headerResult as GameResult) : '*';
      const g: ParsedGame = { index, headers: b.headers, tree, result, source };
      games.push(g);
      onGame?.(g);
    }
    index++;
    b = newBuilder(end);
    cursor.chess = null;
    cursor.at = null;
  };

  for (const tok of tokenize(text)) {
    tokenCount++;
    if (onProgress && tokenCount % 5000 === 0) onProgress(tok.pos, text.length);
    lastPos = tok.pos;
    if (tok.t === 'tag') {
      if (b.sawMoves) finish(tok.pos);
      if (Object.keys(b.headers).length === 0) b.start = tok.pos;
      if (Object.keys(b.headers).length < 64) b.headers[tok.key] = tok.value.slice(0, 500);
      continue;
    }
    if (tok.t === 'result') {
      b.result = tok.r;
      // Skip to after result token; finishing uses the next token position.
      const after = text.indexOf(tok.r === '1/2-1/2' ? '1/2-1/2' : tok.r, tok.pos) + tok.r.length;
      finish(after > tok.pos ? after : tok.pos + 1);
      continue;
    }
    if (b.error) continue;
    const tree = ensureTree(b);
    if (b.error) continue;
    b.sawMoves = true;
    switch (tok.t) {
      case 'comment': {
        const { text: ctext, shapes, clock } = parseCommentCommands(tok.text.slice(0, limits.maxCommentLength));
        if (b.last) {
          patchNode(tree, b.last, (n) => ({
            ...n,
            comment: [n.comment, ctext].filter(Boolean).join(' '),
            shapes: [...n.shapes, ...shapes],
            clock: clock ?? n.clock,
          }));
        } else if (b.stack.length === 0) {
          patchNode(tree, ROOT, (n) => ({ ...n, comment: [n.comment, ctext].filter(Boolean).join(' '), shapes: [...n.shapes, ...shapes] }));
        } else {
          b.pendingComment = [b.pendingComment, ctext].filter(Boolean).join(' ');
        }
        break;
      }
      case 'nag': {
        if (b.last && tok.n > 0 && tok.n < 256) patchNode(tree, b.last, (n) => (n.nags.includes(tok.n) ? n : { ...n, nags: [...n.nags, tok.n] }));
        break;
      }
      case 'open': {
        if (b.stack.length >= limits.maxVariationDepth) {
          b.error = 'Variations are nested too deeply.';
          break;
        }
        b.stack.push({ cur: b.cur, last: b.last });
        const lastNode = b.last ? tree.nodes[b.last] : null;
        b.cur = lastNode?.parent ?? ROOT;
        b.last = null;
        break;
      }
      case 'close': {
        const frame = b.stack.pop();
        if (!frame) break; // Stray ')' is ignored.
        b.cur = frame.cur;
        b.last = frame.last;
        b.pendingComment = '';
        break;
      }
      case 'move': {
        if (tok.san === '--' || tok.san === 'Z0') {
          b.error = 'Null moves are not supported.';
          break;
        }
        if (b.stack.length === 0) b.plies++;
        if (b.plies > limits.maxPliesPerGame || tree.nextId > limits.maxNodesPerGame) {
          b.error = 'Game exceeds the size limit.';
          break;
        }
        const id = parserAdd(tree, b.cur, tok.san, cursor);
        if (!id) {
          const parent = tree.nodes[b.cur]!;
          const moveNo = parent.fen.split(' ')[5];
          const side = parent.fen.split(' ')[1] === 'w' ? '.' : '...';
          b.error = `Illegal or unreadable move "${tok.san}" at ${moveNo}${side}`;
          break;
        }
        if (b.pendingComment) {
          patchNode(tree, id, (n) => ({ ...n, comment: [b.pendingComment, n.comment].filter(Boolean).join(' ') }));
          b.pendingComment = '';
        }
        if (tok.suffix) {
          const nag = SUFFIX_TO_NAG[tok.suffix];
          if (nag) patchNode(tree, id, (n) => (n.nags.includes(nag) ? n : { ...n, nags: [...n.nags, nag] }));
        }
        b.last = id;
        b.cur = id;
        break;
      }
    }
  }
  finish(text.length);
  void lastPos;
  onProgress?.(text.length, text.length);
  return { games, errors };
}

/** Convenience for a single game; returns the first parse error when none parsed. */
export function parseSinglePgn(text: string): { ok: true; game: ParsedGame } | { ok: false; error: string } {
  const { games, errors } = parsePgn(text);
  if (games[0]) return { ok: true, game: games[0] };
  return { ok: false, error: errors[0]?.message ?? 'No game found in the PGN text.' };
}
