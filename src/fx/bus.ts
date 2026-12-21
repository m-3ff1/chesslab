import type { FxPreset } from './presets';
import type { SoundName } from './sound';

/**
 * Effects are values. Components emit what happened and where; the single
 * FxLayer decides how to show it given the user's settings. Nothing here
 * changes application state.
 */
export type FxEvent =
  | { type: 'burst'; preset: FxPreset; x: number; y: number; scale?: number }
  | { type: 'label'; text: string; x: number; y: number; tone: 'gold' | 'good' | 'accent' | 'warn' | 'bad' | 'ember'; size?: 'sm' | 'md' | 'lg' }
  | { type: 'sound'; name: SoundName; level?: number }
  | { type: 'flash'; tone: 'gold' | 'good' | 'bad' }
  /** Glowing orbs fly from a point into a target (e.g. the XP counter); onArrive runs as each lands. */
  | { type: 'orbs'; from: { x: number; y: number }; to: () => { x: number; y: number }; count: number; onArrive: (i: number) => void; onDone?: () => void };

type Listener = (e: FxEvent) => void;
const listeners = new Set<Listener>();

export function emitFx(...events: FxEvent[]) {
  for (const e of events) for (const l of listeners) l(e);
}

export function onFx(l: Listener): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** Centre of an element in viewport coordinates. */
export function centerOf(el: Element | null): { x: number; y: number } {
  if (!el) return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

/** Centre of a square on a board element. */
export function squareCenter(boardEl: Element | null, square: string, orientation: 'white' | 'black'): { x: number; y: number } {
  if (!boardEl) return centerOf(null);
  const r = boardEl.getBoundingClientRect();
  const f = square.charCodeAt(0) - 97;
  const rank = Number(square[1]);
  const col = orientation === 'white' ? f : 7 - f;
  const row = orientation === 'white' ? 8 - rank : rank - 1;
  return { x: r.left + (col + 0.5) * (r.width / 8), y: r.top + (row + 0.5) * (r.height / 8) };
}
