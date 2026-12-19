import { useEffect, useMemo, useRef, useState } from 'react';
import { Chessground } from 'chessground';
import type { Api } from 'chessground/api';
import type { Config } from 'chessground/config';
import type { DrawShape } from 'chessground/draw';
import type { Key } from 'chessground/types';
import type { PieceSymbol, Square } from 'chess.js';
import { legalDests, sideToMove, isPromotionMove, parseUci } from '@/domain/chess/position';
import { usePrefs } from '@/state/prefs';
import { boardImage, themeById, pieceUrl } from './themes';
import type { Shape } from '@/domain/tree/moveTree';

export interface BoardProps {
  fen: string;
  orientation: 'white' | 'black';
  /** Who may move pieces: the side to move, a fixed colour, or nobody. */
  interactive?: 'turn' | 'white' | 'black' | 'none';
  lastMove?: string | null;
  onMove?: (uci: string) => void;
  /** Engine/computed arrows; not editable by the user. */
  autoShapes?: Shape[];
  /** User-drawn shapes for the current position. */
  shapes?: Shape[];
  onShapesChange?: (shapes: Shape[]) => void;
  coordinates?: boolean;
  className?: string;
  ariaLabel?: string;
}

const BRUSH: Record<Shape['brush'], string> = { green: 'green', red: 'red', blue: 'blue', yellow: 'yellow', paleBlue: 'paleBlue', paleGrey: 'paleGrey' };

function toDraw(s: Shape[]): DrawShape[] {
  return s.map((x) => ({ orig: x.orig as Key, dest: x.dest as Key | undefined, brush: BRUSH[x.brush] }));
}

function fromDraw(s: DrawShape[]): Shape[] {
  return s.filter((x) => x.orig && x.brush).map((x) => ({ orig: x.orig as Square, dest: x.dest as Square | undefined, brush: (x.brush as Shape['brush']) ?? 'green' }));
}

export function Board({ fen, orientation, interactive = 'turn', lastMove, onMove, autoShapes, shapes, onShapesChange, coordinates, className, ariaLabel }: BoardProps) {
  const el = useRef<HTMLDivElement>(null);
  const api = useRef<Api | null>(null);
  const [promotion, setPromotion] = useState<{ from: Square; to: Square } | null>(null);
  const prefs = usePrefs((s) => s.prefs);
  const theme = themeById(prefs.boardTheme);
  const onMoveRef = useRef(onMove);
  const onShapesRef = useRef(onShapesChange);
  onMoveRef.current = onMove;
  onShapesRef.current = onShapesChange;

  const turn = sideToMove(fen) === 'w' ? 'white' : 'black';
  const movableColor = interactive === 'none' ? undefined : interactive === 'turn' ? turn : interactive;
  const dests = useMemo(() => (interactive === 'none' ? new Map() : legalDests(fen)), [fen, interactive]);
  const last = lastMove ? parseUci(lastMove) : null;

  const config = useMemo<Config>(
    () => ({
      fen,
      orientation,
      turnColor: turn,
      check: (() => {
        try {
          // chess.js inCheck is cheap enough per render.
          return isInCheck(fen) ? turn : false;
        } catch {
          return false;
        }
      })(),
      lastMove: last ? [last.from as Key, last.to as Key] : undefined,
      coordinates: coordinates ?? prefs.showCoordinates,
      animation: { enabled: prefs.animationMs > 0, duration: prefs.animationMs },
      highlight: { lastMove: true, check: true },
      movable: {
        free: false,
        color: movableColor,
        dests: movableColor && movableColor === turn ? (dests as Map<Key, Key[]>) : new Map(),
        showDests: prefs.showLegalMoves,
        events: {
          after: (orig: Key, dest: Key) => {
            if (isPromotionMove(fen, orig as Square, dest as Square)) {
              if (prefs.autoQueen) onMoveRef.current?.(`${orig}${dest}q`);
              else setPromotion({ from: orig as Square, to: dest as Square });
              return;
            }
            onMoveRef.current?.(`${orig}${dest}`);
          },
        },
      },
      premovable: { enabled: false },
      draggable: { enabled: true, showGhost: true },
      selectable: { enabled: true },
      drawable: {
        enabled: true,
        visible: true,
        defaultSnapToValidMove: true,
        eraseOnClick: !onShapesChange,
        shapes: toDraw(shapes ?? []),
        autoShapes: toDraw(autoShapes ?? []),
        onChange: (s: DrawShape[]) => onShapesRef.current?.(fromDraw(s)),
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fen, orientation, turn, movableColor, dests, lastMove, coordinates, prefs.showCoordinates, prefs.animationMs, prefs.showLegalMoves, prefs.autoQueen, shapes, autoShapes],
  );

  useEffect(() => {
    if (!el.current) return;
    api.current = Chessground(el.current, config);
    let raf = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => api.current?.redrawAll());
    });
    ro.observe(el.current);
    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf);
      api.current?.destroy();
      api.current = null;
    };
    // Create once; updates go through api.set below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    api.current?.set(config);
    setPromotion(null);
  }, [config]);

  const style = {
    '--board-image': boardImage(theme),
    '--board-last': theme.lastMove,
    '--coord-light': theme.light,
    '--coord-dark': theme.dark,
  } as React.CSSProperties;

  const promoColor = sideToMove(fen);
  return (
    <div className={`cl-board orientation-${orientation} ${className ?? ''}`} style={style} role="img" aria-label={ariaLabel ?? `Chess board, ${turn} to move`}>
      <div ref={el} className="h-full w-full" />
      {promotion && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/30" onClick={() => { setPromotion(null); api.current?.set(config); }}>
          <div className="flex gap-1 rounded-sm bg-surface p-2 shadow-lg" role="dialog" aria-label="Choose promotion piece" onClick={(e) => e.stopPropagation()}>
            {(['q', 'r', 'b', 'n'] as PieceSymbol[]).map((p) => (
              <button
                key={p}
                type="button"
                autoFocus={p === 'q'}
                className="h-16 w-16 rounded-sm hover:bg-surface-2 focus-visible:bg-surface-2"
                aria-label={`Promote to ${{ q: 'queen', r: 'rook', b: 'bishop', n: 'knight' }[p as 'q']}`}
                onClick={() => {
                  const m = promotion;
                  setPromotion(null);
                  onMoveRef.current?.(`${m.from}${m.to}${p}`);
                }}
              >
                <img src={pieceUrl(prefs.pieceSet, promoColor, p)} alt="" className="h-full w-full" />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

import { Chess } from 'chess.js';
const checkCache = new Map<string, boolean>();
function isInCheck(fen: string): boolean {
  const hit = checkCache.get(fen);
  if (hit !== undefined) return hit;
  const v = new Chess(fen).inCheck();
  if (checkCache.size > 500) checkCache.clear();
  checkCache.set(fen, v);
  return v;
}
