import { type MoveTree, type TreeNode, type Shape, ROOT } from '../tree/moveTree';
import { START_FEN } from '../chess/position';

const SEVEN_TAG = ['Event', 'Site', 'Date', 'Round', 'White', 'Black', 'Result'];
const BRUSH_CODE: Record<Shape['brush'], string> = { green: 'G', red: 'R', blue: 'B', yellow: 'Y', paleBlue: 'B', paleGrey: 'Y' };

function escapeTag(v: string): string {
  return v.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function formatClock(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function commentOf(n: TreeNode): string | null {
  const parts: string[] = [];
  const arrows = n.shapes.filter((s) => s.dest).map((s) => `${BRUSH_CODE[s.brush]}${s.orig}${s.dest}`);
  const circles = n.shapes.filter((s) => !s.dest).map((s) => `${BRUSH_CODE[s.brush]}${s.orig}`);
  if (circles.length) parts.push(`[%csl ${circles.join(',')}]`);
  if (arrows.length) parts.push(`[%cal ${arrows.join(',')}]`);
  if (n.clock !== null) parts.push(`[%clk ${formatClock(n.clock)}]`);
  // Braces cannot appear inside a PGN comment.
  if (n.comment) parts.push(n.comment.replace(/[{}]/g, ''));
  return parts.length ? `{ ${parts.join(' ')} }` : null;
}

function moveTokens(tree: MoveTree, id: string, forceNumber: boolean): string[] {
  const n = tree.nodes[id]!;
  const parent = tree.nodes[n.parent!]!;
  const [, side, , , , full] = parent.fen.split(' ');
  const out: string[] = [];
  if (side === 'w') out.push(`${full}.`);
  else if (forceNumber) out.push(`${full}...`);
  out.push(n.san!);
  for (const nag of n.nags) out.push(`$${nag}`);
  const c = commentOf(n);
  if (c) out.push(c);
  return out;
}

/** Serializes the line starting with child `firstId`, including nested variations. */
function lineTokens(tree: MoveTree, firstId: string, forceFirstNumber: boolean): string[] {
  const out: string[] = [];
  let id: string | undefined = firstId;
  let force = forceFirstNumber;
  while (id) {
    const n: TreeNode = tree.nodes[id]!;
    out.push(...moveTokens(tree, id, force));
    force = n.comment.length > 0 || n.shapes.length > 0;
    const parent = tree.nodes[n.parent!]!;
    // Variations are siblings of this move (alternatives at the parent position).
    if (parent.children[0] === id && parent.children.length > 1) {
      for (const alt of parent.children.slice(1)) {
        out.push('(', ...lineTokens(tree, alt, true), ')');
      }
      force = true;
    }
    id = n.children[0];
  }
  return out;
}

export function writePgn(headers: Record<string, string>, tree: MoveTree, result: string): string {
  const h: Record<string, string> = { ...headers, Result: result };
  const root = tree.nodes[ROOT]!;
  if (root.fen !== START_FEN) {
    h.SetUp = '1';
    h.FEN = root.fen;
  } else {
    delete h.SetUp;
    delete h.FEN;
  }
  for (const k of SEVEN_TAG) if (!(k in h)) h[k] = k === 'Result' ? result : '?';
  const ordered = [...SEVEN_TAG, ...Object.keys(h).filter((k) => !SEVEN_TAG.includes(k))];
  const tagText = ordered.map((k) => `[${k} "${escapeTag(h[k] ?? '?')}"]`).join('\n');

  const tokens: string[] = [];
  const rc = commentOf(root);
  if (rc) tokens.push(rc);
  if (root.children[0]) tokens.push(...lineTokens(tree, root.children[0], true));
  tokens.push(result);

  // Wrap at 80 columns, never splitting a token; '(' and ')' hug their neighbours.
  const lines: string[] = [];
  let line = '';
  let prev = '';
  for (const t of tokens) {
    const glue = line === '' || prev === '(' || t === ')' ? '' : ' ';
    if (line.length + glue.length + t.length > 80 && line !== '') {
      lines.push(line);
      line = t;
    } else line += glue + t;
    prev = t;
  }
  if (line) lines.push(line);
  return `${tagText}\n\n${lines.join('\n')}\n`;
}

/** Main line as UCI strings, used for identity and the opening index. */
export function mainlineUci(tree: MoveTree): string[] {
  const out: string[] = [];
  let n = tree.nodes[ROOT];
  while (n && n.children[0]) {
    n = tree.nodes[n.children[0]];
    if (n?.uci) out.push(n.uci);
  }
  return out;
}

export function mainlineSan(tree: MoveTree): string[] {
  const out: string[] = [];
  let n = tree.nodes[ROOT];
  while (n && n.children[0]) {
    n = tree.nodes[n.children[0]];
    if (n?.san) out.push(n.san);
  }
  return out;
}
