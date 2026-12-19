import { Chess, type Square } from 'chess.js';
import { START_FEN, parseUci, uciOf, sideToMove } from '../chess/position';

/** User brushes are the four PGN colours; the pale ones are only used for engine hints. */
export type Brush = 'green' | 'red' | 'blue' | 'yellow' | 'paleBlue' | 'paleGrey';
export interface Shape {
  orig: Square;
  dest?: Square;
  brush: Brush;
}

export interface TreeNode {
  id: string;
  parent: string | null;
  /** First child is the main continuation; the rest are variations in order. */
  children: string[];
  ply: number;
  /** Position after this node's move (for the root: the starting position). */
  fen: string;
  san: string | null;
  uci: string | null;
  comment: string;
  nags: number[];
  shapes: Shape[];
  /** Clock time remaining after the move, in seconds, when the source recorded it. */
  clock: number | null;
}

export interface MoveTree {
  rootId: 'root';
  nextId: number;
  nodes: Record<string, TreeNode>;
}

export const ROOT = 'root' as const;

export function createTree(fen: string = START_FEN, comment = ''): MoveTree {
  return {
    rootId: ROOT,
    nextId: 1,
    nodes: {
      [ROOT]: { id: ROOT, parent: null, children: [], ply: 0, fen, san: null, uci: null, comment, nags: [], shapes: [], clock: null },
    },
  };
}

export function node(tree: MoveTree, id: string): TreeNode {
  const n = tree.nodes[id];
  if (!n) throw new Error(`Unknown tree node ${id}`);
  return n;
}

export function hasNode(tree: MoveTree, id: string): boolean {
  return id in tree.nodes;
}

export type AddResult = { tree: MoveTree; nodeId: string; created: boolean };

/**
 * Adds a move after `parentId`. Accepts UCI ("e2e4", "e7e8q") or SAN ("Nf3").
 * If an identical continuation already exists it is reused, so exploring a
 * line twice never duplicates nodes. Returns null for illegal moves.
 */
export function addMove(
  tree: MoveTree,
  parentId: string,
  move: string,
  extras: Partial<Pick<TreeNode, 'comment' | 'nags' | 'shapes' | 'clock'>> = {},
): AddResult | null {
  const parent = tree.nodes[parentId];
  if (!parent) return null;
  const chess = new Chess(parent.fen);
  let played;
  try {
    const p = parseUci(move);
    played = p ? chess.move(p) : chess.move(move);
  } catch {
    return null;
  }
  const uci = uciOf(played);
  const existing = parent.children.find((cid) => tree.nodes[cid]?.uci === uci);
  if (existing) return { tree, nodeId: existing, created: false };
  const id = `n${tree.nextId}`;
  const child: TreeNode = {
    id,
    parent: parentId,
    children: [],
    ply: parent.ply + 1,
    fen: chess.fen(),
    san: played.san,
    uci,
    comment: extras.comment ?? '',
    nags: extras.nags ?? [],
    shapes: extras.shapes ?? [],
    clock: extras.clock ?? null,
  };
  return {
    tree: {
      ...tree,
      nextId: tree.nextId + 1,
      nodes: { ...tree.nodes, [parentId]: { ...parent, children: [...parent.children, id] }, [id]: child },
    },
    nodeId: id,
    created: true,
  };
}

/** Adds a sequence of moves; stops (and returns what was added) at the first illegal move. */
export function addLine(tree: MoveTree, parentId: string, moves: readonly string[]): { tree: MoveTree; lastId: string } {
  let t = tree;
  let at = parentId;
  for (const m of moves) {
    const r = addMove(t, at, m);
    if (!r) break;
    t = r.tree;
    at = r.nodeId;
  }
  return { tree: t, lastId: at };
}

/** Node ids from the root to `id`, inclusive. */
export function pathTo(tree: MoveTree, id: string): string[] {
  const path: string[] = [];
  let cur: string | null = id;
  while (cur) {
    path.push(cur);
    cur = tree.nodes[cur]?.parent ?? null;
  }
  return path.reverse();
}

/** Follows first children from `fromId` to the end of the line. */
export function mainlineFrom(tree: MoveTree, fromId: string = ROOT): string[] {
  const out: string[] = [fromId];
  let cur = tree.nodes[fromId];
  while (cur && cur.children.length > 0) {
    const next = cur.children[0]!;
    out.push(next);
    cur = tree.nodes[next];
  }
  return out;
}

/** Path to `id` extended along first children to the end of that line. */
export function lineThrough(tree: MoveTree, id: string): string[] {
  const head = pathTo(tree, id);
  const tail = mainlineFrom(tree, id).slice(1);
  return [...head, ...tail];
}

export function isOnMainline(tree: MoveTree, id: string): boolean {
  const path = pathTo(tree, id);
  for (let i = 1; i < path.length; i++) {
    const parent = tree.nodes[path[i - 1]!]!;
    if (parent.children[0] !== path[i]) return false;
  }
  return true;
}

export function promoteVariation(tree: MoveTree, id: string): MoveTree {
  const n = tree.nodes[id];
  if (!n?.parent) return tree;
  const parent = tree.nodes[n.parent]!;
  const children = [id, ...parent.children.filter((c) => c !== id)];
  return { ...tree, nodes: { ...tree.nodes, [parent.id]: { ...parent, children } } };
}

export function deleteSubtree(tree: MoveTree, id: string): MoveTree {
  const n = tree.nodes[id];
  if (!n?.parent) return tree;
  const doomed = new Set<string>();
  const stack = [id];
  while (stack.length) {
    const cur = stack.pop()!;
    doomed.add(cur);
    stack.push(...(tree.nodes[cur]?.children ?? []));
  }
  const nodes: Record<string, TreeNode> = {};
  for (const [k, v] of Object.entries(tree.nodes)) if (!doomed.has(k)) nodes[k] = v;
  const parent = nodes[n.parent]!;
  nodes[n.parent] = { ...parent, children: parent.children.filter((c) => c !== id) };
  return { ...tree, nodes };
}

export function updateNode(tree: MoveTree, id: string, patch: Partial<Pick<TreeNode, 'comment' | 'nags' | 'shapes'>>): MoveTree {
  const n = tree.nodes[id];
  if (!n) return tree;
  return { ...tree, nodes: { ...tree.nodes, [id]: { ...n, ...patch } } };
}

export function toggleNag(tree: MoveTree, id: string, nag: number): MoveTree {
  const n = tree.nodes[id];
  if (!n) return tree;
  // Move-quality NAGs (1-6) are mutually exclusive; position NAGs (10-19) likewise.
  const group = (x: number) => (x >= 1 && x <= 6 ? 'move' : x >= 10 && x <= 19 ? 'pos' : `n${x}`);
  const has = n.nags.includes(nag);
  const nags = has ? n.nags.filter((x) => x !== nag) : [...n.nags.filter((x) => group(x) !== group(nag)), nag].sort((a, b) => a - b);
  return updateNode(tree, id, { nags });
}

/** Move number text for a node, honouring games that start from arbitrary positions. */
export function moveNumberOf(tree: MoveTree, id: string): { number: number; color: 'w' | 'b' } {
  const n = node(tree, id);
  const parentFen = n.parent ? node(tree, n.parent).fen : n.fen;
  const color = sideToMove(parentFen);
  const number = Number(parentFen.split(' ')[5] ?? '1') || 1;
  return { number, color };
}

export function countNodes(tree: MoveTree): number {
  return Object.keys(tree.nodes).length;
}

/** Depth-first walk yielding every node (root first, main line before variations). */
export function* walk(tree: MoveTree, from: string = ROOT): Generator<TreeNode> {
  const stack = [from];
  while (stack.length) {
    const id = stack.pop()!;
    const n = tree.nodes[id];
    if (!n) continue;
    yield n;
    for (let i = n.children.length - 1; i >= 0; i--) stack.push(n.children[i]!);
  }
}

/** Finds a node whose position matches `fen`'s placement+side+castling+ep, preferring the main line. */
export function findByPosition(tree: MoveTree, key: string, toKey: (fen: string) => string): string | null {
  for (const n of walk(tree)) if (toKey(n.fen) === key) return n.id;
  return null;
}
