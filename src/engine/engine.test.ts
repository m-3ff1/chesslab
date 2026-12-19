import { describe, expect, it } from 'vitest';
import { parseUciLine, serialize } from './uci';
import { EngineClient, type EngineTransport } from './client';
import { scoreFromUci, whiteWinPercent } from '@/domain/eval/score';

describe('UCI parser', () => {
  it('parses info lines with multipv, bounds and pv', () => {
    const ev = parseUciLine('info depth 18 seldepth 25 multipv 2 score cp -34 lowerbound nodes 123456 nps 900000 hashfull 12 time 137 pv e7e5 g1f3 b8c6');
    expect(ev.type).toBe('info');
    if (ev.type !== 'info') return;
    expect(ev.info).toMatchObject({ depth: 18, seldepth: 25, multipv: 2, nodes: 123456, nps: 900000, timeMs: 137, hashfull: 12 });
    expect(ev.info.rawScore).toEqual({ kind: 'cp', value: -34, bound: 'lower' });
    expect(ev.info.pv).toEqual(['e7e5', 'g1f3', 'b8c6']);
  });
  it('parses mate scores, bestmove variants and options', () => {
    const m = parseUciLine('info depth 5 score mate -2 pv h7h8 g7h8');
    expect(m.type === 'info' && m.info.rawScore).toEqual({ kind: 'mate', value: -2, bound: 'exact' });
    expect(parseUciLine('bestmove e2e4 ponder e7e5')).toEqual({ type: 'bestmove', move: 'e2e4', ponder: 'e7e5' });
    expect(parseUciLine('bestmove (none)')).toEqual({ type: 'bestmove', move: null, ponder: null });
    expect(parseUciLine('option name Skill Level type spin default 20 min 0 max 20')).toMatchObject({ name: 'Skill Level', min: 0, max: 20 });
    expect(parseUciLine('garbage here').type).toBe('unknown');
  });
  it('serializes commands', () => {
    expect(serialize({ kind: 'go', limits: { depth: 12, movetime: 500 } })).toBe('go depth 12 movetime 500');
    expect(serialize({ kind: 'position', fen: '8/8/8/8/8/8/8/K6k w - - 0 1', moves: [] })).toBe('position fen 8/8/8/8/8/8/8/K6k w - - 0 1');
  });
});

describe('evaluation perspective', () => {
  it('normalizes side-to-move scores to White', () => {
    expect(scoreFromUci('cp', 50, 'b')).toEqual({ kind: 'cp', cp: -50 });
    expect(scoreFromUci('mate', 3, 'b')).toEqual({ kind: 'mate', moves: 3, winner: 'b' });
    expect(scoreFromUci('mate', -1, 'w')).toEqual({ kind: 'mate', moves: 1, winner: 'b' });
    expect(scoreFromUci('mate', 0, 'w')).toEqual({ kind: 'mate', moves: 0, winner: 'b' });
    expect(whiteWinPercent({ kind: 'cp', cp: 0 })).toBe(50);
    expect(whiteWinPercent({ kind: 'mate', moves: 4, winner: 'w' })).toBe(100);
  });
});

/** Fake engine: answers handshake; each `go` emits info and waits for `stop` or a manual finish. */
function fakeEngine() {
  let cb: (l: string) => void = () => {};
  const sent: string[] = [];
  let searching = false;
  const t: EngineTransport = {
    post: (line) => {
      sent.push(line);
      queueMicrotask(() => {
        if (line === 'uci') {
          cb('id name FakeFish 1');
          cb('uciok');
        } else if (line === 'isready') cb('readyok');
        else if (line.startsWith('go')) {
          searching = true;
          cb('info depth 1 score cp 20 pv e2e4');
        } else if (line === 'stop' && searching) {
          searching = false;
          cb('bestmove e2e4');
        }
      });
    },
    onLine: (f) => (cb = f),
    onError: () => {},
    terminate: () => {},
  };
  return {
    t,
    sent,
    finish: (move = 'd2d4', score = 'cp 35') => {
      searching = false;
      cb(`info depth 10 score ${score} pv ${move}`);
      cb(`bestmove ${move}`);
    },
  };
}

const flush = () => new Promise((r) => setTimeout(r, 5));

describe('EngineClient', () => {
  it('completes a request and normalizes scores', async () => {
    const f = fakeEngine();
    const c = new EngineClient(() => f.t, { flavor: 'lite-single', threads: 1, hashMb: 16 });
    const p = c.analyze({ id: 'a', fen: '4k3/8/8/8/8/8/8/4K3 b - - 0 1', limits: { depth: 10 }, multipv: 1, priority: 'batch' });
    await flush();
    f.finish('e8d8', 'cp 35');
    const out = await p;
    expect(out.status).toBe('complete');
    if (out.status !== 'complete') return;
    expect(out.snapshot.engineName).toBe('FakeFish 1');
    expect(out.snapshot.lines[0]!.score).toEqual({ kind: 'cp', cp: -35 });
    expect(out.snapshot.bestMove).toBe('e8d8');
  });

  it('cancels a running search when an interactive request arrives and never leaks stale output', async () => {
    const f = fakeEngine();
    const c = new EngineClient(() => f.t, { flavor: 'lite-single', threads: 1, hashMb: 16 });
    const updatesB: string[] = [];
    const a = c.analyze({ id: 'A', fen: '4k3/8/8/8/8/8/8/4K3 w - - 0 1', limits: { infinite: true }, multipv: 1, priority: 'interactive' });
    await flush();
    const b = c.analyze({ id: 'B', fen: '4k3/8/8/8/8/8/8/3K4 b - - 0 1', limits: { depth: 8 }, multipv: 1, priority: 'interactive' }, (s) => updatesB.push(s.requestId));
    const outA = await a;
    expect(outA.status).toBe('cancelled');
    await flush();
    f.finish('e8e7');
    const outB = await b;
    expect(outB.status === 'complete' && outB.snapshot.requestId).toBe('B');
    expect(updatesB.every((id) => id === 'B')).toBe(true);
    // The stop must precede the second position command.
    const stopIdx = f.sent.indexOf('stop');
    const secondPos = f.sent.lastIndexOf('position fen 4k3/8/8/8/8/8/8/3K4 b - - 0 1');
    expect(stopIdx).toBeGreaterThan(-1);
    expect(secondPos).toBeGreaterThan(stopIdx);
  });

  it('queues batch requests in order', async () => {
    const f = fakeEngine();
    const c = new EngineClient(() => f.t, { flavor: 'lite-single', threads: 1, hashMb: 16 });
    const order: string[] = [];
    const p1 = c.analyze({ id: '1', fen: '4k3/8/8/8/8/8/8/4K3 w - - 0 1', limits: { depth: 5 }, multipv: 1, priority: 'batch' }).then((o) => order.push(o.status === 'complete' ? o.snapshot.requestId : 'x'));
    const p2 = c.analyze({ id: '2', fen: '4k3/8/8/8/8/8/8/3K4 w - - 0 1', limits: { depth: 5 }, multipv: 1, priority: 'batch' }).then((o) => order.push(o.status === 'complete' ? o.snapshot.requestId : 'x'));
    await flush();
    f.finish();
    await flush();
    f.finish();
    await Promise.all([p1, p2]);
    expect(order).toEqual(['1', '2']);
  });

  it('reports worker failure to pending requests', async () => {
    let onErr: (m: string) => void = () => {};
    const t: EngineTransport = { post: () => {}, onLine: () => {}, onError: (f) => (onErr = f), terminate: () => {} };
    const c = new EngineClient(() => t, { flavor: 'lite-single', threads: 1, hashMb: 16 });
    const p = c.analyze({ id: 'x', fen: '4k3/8/8/8/8/8/8/4K3 w - - 0 1', limits: { depth: 5 }, multipv: 1, priority: 'batch' });
    await flush();
    onErr('boom');
    expect(await p).toEqual({ status: 'failed', error: 'boom' });
  });
});
