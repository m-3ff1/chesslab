import { memo, useEffect, useRef, type ReactNode } from 'react';
import { type MoveTree, type TreeNode, ROOT } from '@/domain/tree/moveTree';
import { NAG_SYMBOL } from '@/domain/pgn/nag';
import { cx } from '@/ui/primitives';

export type MoveMark = { symbol: string; tone: 'inaccuracy' | 'mistake' | 'blunder' | 'good' | 'book' };

interface Props {
  tree: MoveTree;
  current: string;
  onSelect: (id: string) => void;
  marks?: Record<string, MoveMark>;
  /** Hide moves after this node (used by training to avoid spoilers). */
  className?: string;
  empty?: ReactNode;
}

const TONE: Record<MoveMark['tone'], string> = {
  inaccuracy: 'text-inaccuracy',
  mistake: 'text-mistake',
  blunder: 'text-blunder',
  good: 'text-good',
  book: 'text-book',
};

function moveLabel(tree: MoveTree, n: TreeNode, force: boolean): string {
  const parent = tree.nodes[n.parent!]!;
  const [, side, , , , full] = parent.fen.split(' ');
  if (side === 'w') return `${full}.`;
  return force ? `${full}…` : '';
}

/**
 * Notation in the style of a printed chess book: the main line flows as
 * text, variations sit on their own indented lines in a lighter ink, and
 * comments are set in italic serif.
 */
export const MoveList = memo(function MoveList({ tree, current, onSelect, marks, className, empty }: Props) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current?.querySelector<HTMLElement>('[data-current="true"]');
    el?.scrollIntoView({ block: 'nearest' });
  }, [current]);

  const root = tree.nodes[ROOT]!;
  if (root.children.length === 0)
    return (
      <div className={cx('notation px-3 py-3 text-ink-3', className)}>
        {root.comment && <p className="mb-2 italic text-ink-2">{root.comment}</p>}
        {empty ?? 'No moves yet. Move a piece on the board to start.'}
      </div>
    );

  const renderMove = (n: TreeNode, force: boolean) => {
    const mark = marks?.[n.id];
    const label = moveLabel(tree, n, force);
    return (
      <span key={n.id}>
        <span className="whitespace-nowrap">
        {label && <span className="mr-0.5 text-ink-3 tabular">{label}</span>}
        <button
          type="button"
          data-current={n.id === current}
          onClick={() => onSelect(n.id)}
          className={cx('rounded-[2px] px-0.5 font-medium hover:bg-surface-2', n.id === current && 'bg-accent-soft text-ink outline outline-1 outline-accent/40')}
        >
          {n.san}
          {n.nags.filter((x) => NAG_SYMBOL[x]).map((x) => (
            <span key={x} className="font-normal text-ink-2">{NAG_SYMBOL[x]}</span>
          ))}
          {mark && <span className={cx('ml-px font-semibold', TONE[mark.tone])}>{mark.symbol}</span>}
        </button>
        </span>{' '}
      </span>
    );
  };

  /** Renders a line starting at `first`, recursing into variations. */
  const renderLine = (firstId: string, depth: number): ReactNode[] => {
    const out: ReactNode[] = [];
    let id: string | undefined = firstId;
    let force = true;
    while (id) {
      const n: TreeNode = tree.nodes[id]!;
      out.push(renderMove(n, force));
      force = false;
      if (n.comment) {
        out.push(
          <span key={`${n.id}-c`} className="mx-0.5 italic text-ink-2">
            {n.comment}{' '}
          </span>,
        );
        force = true;
      }
      const parent = tree.nodes[n.parent!]!;
      if (parent.children[0] === id && parent.children.length > 1) {
        const vars = parent.children.slice(1);
        out.push(
          <span key={`${n.id}-v`} className={cx('my-0.5 block border-l border-rule pl-2 text-[0.93em] text-ink-2', depth === 0 ? 'ml-1' : 'ml-2')}>
            {vars.map((v) => (
              <span key={v} className="block">
                {renderLine(v, depth + 1)}
              </span>
            ))}
          </span>,
        );
        force = true;
      }
      id = n.children[0];
    }
    return out;
  };

  return (
    <div ref={box} className={cx('notation overflow-y-auto px-3 py-2', className)}>
      {root.comment && <p className="mb-1 italic text-ink-2">{root.comment}</p>}
      <p>{renderLine(root.children[0]!, 0)}</p>
    </div>
  );
});
