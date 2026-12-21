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
import type { CoachGrade } from '@/domain/coach/coach';
import { GradeIcon } from '@/fx/GradeIcon';
import { GRADE_TONE } from '@/fx/celebrate';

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
  /** A grade shown on a square (the coach's verdict on the last move). */
  badge?: { square: string; grade: CoachGrade; id: string } | null;
  /** Increment to shake the board, e.g. after a wrong puzzle move. */
  shake?: number;
  /** A ripple of light across the squares from one square, e.g. on a solve. */
  wave?: { square: string; id: string; tone: 'win' | 'lose' } | null;
  /** Called with the board element so effects can be placed on squares. */
  onElement?: (el: HTMLDivElement | null) => void;
}

const BRUSH: Record<Shape['brush'], string> = { green: 'green', red: 'red', blue: 'blue', yellow: 'yellow', paleBlue: 'paleBlue', paleGrey: 'paleGrey' };

function toDraw(s: Shape[]): DrawShape[] {
  return s.map((x) => ({ orig: x.orig as Key, dest: x.dest as Key | undefined, brush: BRUSH[x.brush] }));
}

function fromDraw(s: DrawShape[]): Shape[] {
  return s.filter((x) => x.orig && x.brush).map((x) => ({ orig: x.orig as Square, dest: x.dest as Square | undefined, brush: (x.brush as Shape['brush']) ?? 'green' }));
}

export function Board({ fen, orientation, interactive = 'turn', lastMove, onMove, autoShapes, shapes, onShapesChange, coordinates, className, ariaLabel, badge, shake, onElement, wave }: BoardProps) {
  const el = useRef<HTMLDivElement>(null);
  const api = useRef<Api | null>(null);
  const [promotion, setPromotion] = useState<{ from: Square; to: Square } | null>(null);
  const [shaking, setShaking] = useState(false);
  useEffect(() => {
    if (shake) setShaking(true);
  }, [shake]);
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
  const pos = badge ? squarePos(badge.square, orientation) : null;

  return (
    <div
      ref={onElement}
      className={`cl-board orientation-${orientation} ${shaking ? 'fx-shake' : ''} ${className ?? ''}`}
      onAnimationEnd={(e) => {
        if (e.animationName === 'fx-shake') setShaking(false);
      }}
      style={style}
      role="img"
      aria-label={ariaLabel ?? `Chess board, ${turn} to move`}
    >
      <div ref={el} className="h-full w-full" />
      {wave && <WaveGrid key={wave.id} square={wave.square} tone={wave.tone} orientation={orientation} />}
      {badge && pos && (
        <div key={badge.id} className="pointer-events-none absolute inset-0 z-10" aria-hidden>
          <div className={`fx-square fx-square-${GRADE_TONE[badge.grade]}`} style={{ left: `${pos.col * 12.5}%`, top: `${pos.row * 12.5}%` }} />
          <div className="fx-badge" style={{ left: `${(pos.col + 1) * 12.5}%`, top: `${pos.row * 12.5}%` }}>
            <GradeIcon grade={badge.grade} className="h-full w-full text-[clamp(9px,1.6vw,15px)]" />
          </div>
        </div>
      )}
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

function WaveGrid({ square, tone, orientation }: { square: string; tone: 'win' | 'lose'; orientation: 'white' | 'black' }) {
  const o = squarePos(square, orientation) ?? { col: 3.5, row: 3.5 };
  const cells = [];
  for (let row = 0; row < 8; row++)
    for (let col = 0; col < 8; col++) {
      const d = Math.hypot(col - o.col, row - o.row);
      cells.push(<div key={row * 8 + col} className="wave-cell" style={{ animationDelay: `${Math.round(d * 55)}ms` }} />);
    }
  return (
    <div className={`wave-grid wave-${tone}`} aria-hidden>
      {cells}
    </div>
  );
}

function squarePos(square: string, orientation: 'white' | 'black') {
  const f = square.charCodeAt(0) - 97;
  const r = Number(square[1]);
  if (!(f >= 0 && f < 8 && r >= 1 && r <= 8)) return null;
  return orientation === 'white' ? { col: f, row: 8 - r } : { col: 7 - f, row: r - 1 };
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
