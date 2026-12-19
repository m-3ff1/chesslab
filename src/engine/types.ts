import type { Score } from '@/domain/eval/score';

/** Commands are data. Serialization to UCI text happens in one place. */
export type EngineCommand =
  | { kind: 'uci' }
  | { kind: 'isready' }
  | { kind: 'ucinewgame' }
  | { kind: 'setoption'; name: string; value: string | number | boolean }
  | { kind: 'position'; fen: string; moves: readonly string[] }
  | { kind: 'go'; limits: SearchLimits }
  | { kind: 'stop' }
  | { kind: 'quit' };

export interface SearchLimits {
  depth?: number;
  movetime?: number;
  nodes?: number;
  infinite?: boolean;
}

export type EngineEvent =
  | { type: 'id'; field: 'name' | 'author'; value: string }
  | { type: 'option'; name: string; optionType: string; default: string | null; min: number | null; max: number | null }
  | { type: 'uciok' }
  | { type: 'readyok' }
  | { type: 'info'; info: InfoLine }
  | { type: 'bestmove'; move: string | null; ponder: string | null }
  | { type: 'unknown'; line: string };

export interface InfoLine {
  depth: number | null;
  seldepth: number | null;
  multipv: number;
  /** Raw UCI score from the side to move's perspective. */
  rawScore: { kind: 'cp' | 'mate'; value: number; bound: 'exact' | 'lower' | 'upper' } | null;
  nodes: number | null;
  nps: number | null;
  timeMs: number | null;
  hashfull: number | null;
  pv: string[];
  string: string | null;
}

export interface PvLine {
  multipv: number;
  depth: number;
  /** White's perspective. */
  score: Score;
  pv: string[];
}

export interface AnalysisRequest {
  id: string;
  fen: string;
  limits: SearchLimits;
  multipv: number;
  /** interactive requests pre-empt the running search; batch requests queue. */
  priority: 'interactive' | 'batch';
}

export interface AnalysisSnapshot {
  requestId: string;
  fen: string;
  depth: number;
  lines: PvLine[];
  nodes: number | null;
  nps: number | null;
  timeMs: number | null;
  /** True only after the engine sent bestmove for this request. */
  complete: boolean;
  bestMove: string | null;
  engineName: string;
}

export type EngineStatus =
  | { state: 'idle' }
  | { state: 'loading' }
  | { state: 'ready'; name: string }
  | { state: 'failed'; error: string };

export interface EngineCapabilities {
  wasm: boolean;
  sharedArrayBuffer: boolean;
  crossOriginIsolated: boolean;
  threadsAvailable: boolean;
  hardwareConcurrency: number;
  deviceMemoryGb: number | null;
}

export interface EngineConfig {
  flavor: 'lite-single' | 'lite';
  threads: number;
  hashMb: number;
}
