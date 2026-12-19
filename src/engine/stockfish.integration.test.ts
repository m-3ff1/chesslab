import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import { EngineClient, type EngineTransport } from './client';

/** The real Stockfish 19 lite WASM build, driven through the same client the app uses. */
function nodeStockfish(): EngineTransport {
  const require = createRequire(import.meta.url);
  let cb: (l: string) => void = () => {};
  const sf = require('stockfish')('lite-single', (line: string) => cb(line));
  // Deliver commands asynchronously, exactly like Worker.postMessage. The Node build
  // corrupts its output if a command is issued re-entrantly from its own callback.
  return { post: (l) => void setTimeout(() => sf.processCommand(l), 0), onLine: (f) => (cb = f), onError: () => {}, terminate: () => sf.terminate?.() };
}

describe('Stockfish integration', () => {
  const client = new EngineClient(nodeStockfish, { flavor: 'lite-single', threads: 1, hashMb: 16 });

  it('finds a mate and reports it as a mate score from White’s perspective', async () => {
    const out = await client.analyze({ id: 'm1', fen: '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', limits: { depth: 10 }, multipv: 1, priority: 'batch' });
    expect(out.status).toBe('complete');
    if (out.status !== 'complete') return;
    expect(out.snapshot.bestMove).toBe('a1a8');
    expect(out.snapshot.lines[0]!.score).toEqual({ kind: 'mate', moves: 1, winner: 'w' });
    expect(out.snapshot.engineName).toMatch(/Stockfish 19/);
  });

  it('normalises Black-to-move evaluations', async () => {
    const out = await client.analyze({ id: 'b1', fen: '4k3/8/8/8/8/8/q7/4K3 b - - 0 1', limits: { depth: 8 }, multipv: 1, priority: 'batch' });
    expect(out.status === 'complete' && out.snapshot.lines[0]!.score).toMatchObject({ kind: expect.stringMatching(/cp|mate/) });
    if (out.status === 'complete') {
      const s = out.snapshot.lines[0]!.score;
      expect(s.kind === 'cp' ? s.cp < -500 : s.winner === 'b').toBe(true);
    }
  });

  it('cancels a long search and never delivers stale lines to the next request', async () => {
    const seen: string[] = [];
    const slow = client.analyze({ id: 'slow', fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', limits: { infinite: true }, multipv: 3, priority: 'interactive' });
    await new Promise((r) => setTimeout(r, 300));
    const fast = client.analyze({ id: 'fast', fen: '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', limits: { depth: 6 }, multipv: 1, priority: 'interactive' }, (s) => seen.push(`${s.requestId}:${s.fen}`));
    expect((await slow).status).toBe('cancelled');
    const f = await fast;
    expect(f.status === 'complete' && f.snapshot.requestId).toBe('fast');
    expect(f.status === 'complete' && f.snapshot.lines).toHaveLength(1);
    expect(seen.every((s) => s.startsWith('fast:6k1'))).toBe(true);
  });

  it('reports MultiPV lines in order', async () => {
    const out = await client.analyze({ id: 'mpv', fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', limits: { depth: 8 }, multipv: 3, priority: 'batch' });
    expect(out.status === 'complete' && out.snapshot.lines.map((l) => l.multipv)).toEqual([1, 2, 3]);
    client.dispose();
  });
});
