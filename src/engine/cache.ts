import { positionKey } from '@/domain/chess/position';
import type { AnalysisSnapshot, SearchLimits } from './types';

/**
 * Bounded LRU of completed analyses. The key includes everything that
 * changes the result: position identity, engine build, MultiPV and limits.
 */
export function cacheKey(fen: string, engine: string, multipv: number, limits: SearchLimits): string {
  const l = limits.infinite ? 'inf' : `d${limits.depth ?? '-'}t${limits.movetime ?? '-'}n${limits.nodes ?? '-'}`;
  return `${positionKey(fen)}|${engine}|m${multipv}|${l}`;
}

export class LruCache<V> {
  private map = new Map<string, V>();
  private readonly max: number;
  constructor(max: number) {
    this.max = max;
  }
  get(k: string): V | undefined {
    const v = this.map.get(k);
    if (v !== undefined) {
      this.map.delete(k);
      this.map.set(k, v);
    }
    return v;
  }
  set(k: string, v: V) {
    this.map.delete(k);
    this.map.set(k, v);
    while (this.map.size > this.max) this.map.delete(this.map.keys().next().value as string);
  }
  get size() {
    return this.map.size;
  }
  clear() {
    this.map.clear();
  }
}

export const analysisCache = new LruCache<AnalysisSnapshot>(3000);
