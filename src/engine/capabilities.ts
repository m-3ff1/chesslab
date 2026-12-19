import type { EngineCapabilities, EngineConfig } from './types';

export function detectCapabilities(): EngineCapabilities {
  const g = globalThis as typeof globalThis & { crossOriginIsolated?: boolean };
  const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { deviceMemory?: number }) : null;
  const wasm = typeof WebAssembly === 'object' && typeof WebAssembly.instantiate === 'function';
  const sab = typeof SharedArrayBuffer !== 'undefined';
  const coi = g.crossOriginIsolated === true;
  return {
    wasm,
    sharedArrayBuffer: sab,
    crossOriginIsolated: coi,
    threadsAvailable: wasm && sab && coi,
    hardwareConcurrency: nav?.hardwareConcurrency ?? 1,
    deviceMemoryGb: nav?.deviceMemory ?? null,
  };
}

/**
 * Chooses the engine build. The multi-threaded build needs cross-origin
 * isolation, which GitHub Pages cannot enable (no custom headers), so on the
 * public site the single-threaded build is always used.
 */
export function resolveEngineConfig(caps: EngineCapabilities, wanted: { threads: number; hashMb: number }): EngineConfig {
  const threads = caps.threadsAvailable ? Math.max(1, Math.min(wanted.threads, caps.hardwareConcurrency)) : 1;
  const memCap = caps.deviceMemoryGb !== null && caps.deviceMemoryGb <= 2 ? 16 : 256;
  return { flavor: threads > 1 ? 'lite' : 'lite-single', threads, hashMb: Math.max(1, Math.min(wanted.hashMb, memCap)) };
}

export function engineUrl(flavor: EngineConfig['flavor']): string {
  return `${import.meta.env.BASE_URL}engine/stockfish-19-${flavor}.js`;
}
