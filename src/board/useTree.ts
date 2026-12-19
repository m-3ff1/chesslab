import { useCallback, useReducer } from 'react';
import { addMove, createTree, deleteSubtree, node, pathTo, promoteVariation, ROOT, updateNode, toggleNag, type MoveTree, type Shape } from '@/domain/tree/moveTree';

export interface TreeState {
  tree: MoveTree;
  current: string;
}

type Action =
  | { type: 'load'; tree: MoveTree; current?: string }
  | { type: 'select'; id: string }
  | { type: 'play'; uci: string }
  | { type: 'line'; from: string; moves: string[] }
  | { type: 'prev' }
  | { type: 'next' }
  | { type: 'first' }
  | { type: 'last' }
  | { type: 'promote'; id: string }
  | { type: 'delete'; id: string }
  | { type: 'comment'; id: string; text: string }
  | { type: 'nag'; id: string; nag: number }
  | { type: 'shapes'; id: string; shapes: Shape[] };

function reducer(s: TreeState, a: Action): TreeState {
  switch (a.type) {
    case 'load':
      return { tree: a.tree, current: a.current && a.tree.nodes[a.current] ? a.current : ROOT };
    case 'select':
      return s.tree.nodes[a.id] ? { ...s, current: a.id } : s;
    case 'play': {
      const r = addMove(s.tree, s.current, a.uci);
      return r ? { tree: r.tree, current: r.nodeId } : s;
    }
    case 'line': {
      let t = s.tree;
      let at = a.from;
      for (const m of a.moves) {
        const r = addMove(t, at, m);
        if (!r) break;
        t = r.tree;
        at = r.nodeId;
      }
      return { tree: t, current: at };
    }
    case 'prev': {
      const p = s.tree.nodes[s.current]?.parent;
      return p ? { ...s, current: p } : s;
    }
    case 'next': {
      const c = s.tree.nodes[s.current]?.children[0];
      return c ? { ...s, current: c } : s;
    }
    case 'first':
      return { ...s, current: ROOT };
    case 'last': {
      let id = s.current;
      for (;;) {
        const c = s.tree.nodes[id]?.children[0];
        if (!c) break;
        id = c;
      }
      return { ...s, current: id };
    }
    case 'promote':
      return { ...s, tree: promoteVariation(s.tree, a.id) };
    case 'delete': {
      const parent = s.tree.nodes[a.id]?.parent ?? ROOT;
      const inDeleted = pathTo(s.tree, s.current).includes(a.id);
      return { tree: deleteSubtree(s.tree, a.id), current: inDeleted ? parent : s.current };
    }
    case 'comment':
      return { ...s, tree: updateNode(s.tree, a.id, { comment: a.text }) };
    case 'nag':
      return { ...s, tree: toggleNag(s.tree, a.id, a.nag) };
    case 'shapes':
      return { ...s, tree: updateNode(s.tree, a.id, { shapes: a.shapes }) };
  }
}

export function useTree(initial?: MoveTree, initialCurrent?: string) {
  const [state, dispatch] = useReducer(reducer, undefined, () => ({ tree: initial ?? createTree(), current: initialCurrent ?? ROOT }));
  const cur = node(state.tree, state.current);
  return {
    ...state,
    cursor: state.current,
    node: cur,
    dispatch,
    play: useCallback((uci: string) => dispatch({ type: 'play', uci }), []),
    select: useCallback((id: string) => dispatch({ type: 'select', id }), []),
    load: useCallback((tree: MoveTree, current?: string) => dispatch({ type: 'load', tree, current }), []),
  };
}
