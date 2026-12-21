import { EngineClient, workerTransport, type AnalysisOutcome } from './client';
import { detectCapabilities, engineUrl, resolveEngineConfig } from './capabilities';
import { analysisCache, cacheKey } from './cache';
import type { AnalysisRequest, AnalysisSnapshot, EngineConfig } from './types';

/**
 * Engines by role. "analysis" serves the interactive board, "batch" runs game
 * reviews and puzzle verification in the background, "play" picks moves for
 * the computer opponent, "coach" grades the user's moves as they are played.
 * Each is a separate worker created on first use.
 */
export type EngineSlot = 'analysis' | 'batch' | 'play' | 'coach';

let wanted = { threads: 1, hashMb: 32 };
const engines = new Map<EngineSlot, EngineClient>();

export function configureEngines(w: { threads: number; hashMb: number }) {
  const changed = w.threads !== wanted.threads || w.hashMb !== wanted.hashMb;
  wanted = w;
  if (changed) for (const slot of [...engines.keys()]) restartEngine(slot);
}

export function currentEngineConfig(): EngineConfig {
  return resolveEngineConfig(detectCapabilities(), wanted);
}

export function getEngine(slot: EngineSlot): EngineClient {
  let e = engines.get(slot);
  if (!e) {
    const cfg = currentEngineConfig();
    e = new EngineClient(() => workerTransport(engineUrl(cfg.flavor)), cfg);
    engines.set(slot, e);
  }
  return e;
}

export function restartEngine(slot: EngineSlot): EngineClient {
  engines.get(slot)?.dispose();
  engines.delete(slot);
  return getEngine(slot);
}

export function disposeEngines() {
  for (const e of engines.values()) e.dispose();
  engines.clear();
}

/** Analysis with LRU caching of completed results. */
export async function analyzeCached(slot: EngineSlot, req: AnalysisRequest, onUpdate?: (s: AnalysisSnapshot) => void): Promise<AnalysisOutcome> {
  const engine = getEngine(slot);
  const key = cacheKey(req.fen, engine.engineName, req.multipv, req.limits);
  const hit = analysisCache.get(key);
  if (hit) {
    const snap = { ...hit, requestId: req.id };
    onUpdate?.(snap);
    return { status: 'complete', snapshot: snap };
  }
  const out = await engine.analyze(req, onUpdate);
  if (out.status === 'complete' && !req.limits.infinite) analysisCache.set(cacheKey(req.fen, out.snapshot.engineName, req.multipv, req.limits), out.snapshot);
  return out;
}
