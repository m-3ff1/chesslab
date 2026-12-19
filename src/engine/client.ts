import { sideToMove } from '@/domain/chess/position';
import { scoreFromUci } from '@/domain/eval/score';
import { parseUciLine, serialize } from './uci';
import type { AnalysisRequest, AnalysisSnapshot, EngineCommand, EngineStatus, PvLine, EngineConfig } from './types';

/** Minimal message channel to an engine; a Worker in the browser, a fake in tests. */
export interface EngineTransport {
  post(line: string): void;
  onLine(cb: (line: string) => void): void;
  onError(cb: (message: string) => void): void;
  terminate(): void;
}

export function workerTransport(url: string): EngineTransport {
  const worker = new Worker(url);
  return {
    post: (line) => worker.postMessage(line),
    onLine: (cb) => {
      worker.onmessage = (e: MessageEvent) => cb(typeof e.data === 'string' ? e.data : String(e.data));
    },
    onError: (cb) => {
      worker.onerror = (e) => cb(e.message || 'Engine worker failed to start.');
      worker.onmessageerror = () => cb('Engine sent an unreadable message.');
    },
    terminate: () => worker.terminate(),
  };
}

export type AnalysisOutcome =
  | { status: 'complete'; snapshot: AnalysisSnapshot }
  | { status: 'cancelled'; snapshot: AnalysisSnapshot | null }
  | { status: 'failed'; error: string };

interface Job {
  req: AnalysisRequest;
  onUpdate: ((s: AnalysisSnapshot) => void) | undefined;
  resolve: (o: AnalysisOutcome) => void;
  lines: Map<number, PvLine>;
  nodes: number | null;
  nps: number | null;
  timeMs: number | null;
  lastEmit: number;
}

const UPDATE_INTERVAL_MS = 120;

/**
 * One UCI engine behind a strict request/response discipline:
 *  - every analysis has an id and owns the engine exclusively while active;
 *  - `info` lines are attributed only to the active, non-cancelled request;
 *  - a cancelled search is stopped and its trailing `bestmove` is consumed
 *    before the next request starts, so stale output can never leak into a
 *    newer position.
 */
export class EngineClient {
  status: EngineStatus = { state: 'idle' };
  engineName = 'Stockfish';
  private transport: EngineTransport | null = null;
  private queue: Job[] = [];
  private active: Job | null = null;
  private phase: 'idle' | 'searching' | 'stopping' = 'idle';
  private multipv = 1;
  private initPromise: Promise<void> | null = null;
  private handshake: { want: 'uciok' | 'readyok'; resolve: () => void } | null = null;
  private statusListeners = new Set<(s: EngineStatus) => void>();
  private readonly factory: () => EngineTransport;
  private readonly config: EngineConfig;

  constructor(factory: () => EngineTransport, config: EngineConfig) {
    this.factory = factory;
    this.config = config;
  }

  subscribe(cb: (s: EngineStatus) => void): () => void {
    this.statusListeners.add(cb);
    cb(this.status);
    return () => this.statusListeners.delete(cb);
  }

  private setStatus(s: EngineStatus) {
    this.status = s;
    for (const l of this.statusListeners) l(s);
  }

  private send(cmd: EngineCommand) {
    this.transport?.post(serialize(cmd));
  }

  init(): Promise<void> {
    if (this.initPromise) return this.initPromise;
    this.setStatus({ state: 'loading' });
    this.initPromise = new Promise<void>((resolve, reject) => {
      let t: EngineTransport;
      try {
        t = this.factory();
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Could not create the engine worker.';
        this.setStatus({ state: 'failed', error: msg });
        reject(new Error(msg));
        return;
      }
      this.transport = t;
      t.onError((message) => this.fail(message, reject));
      t.onLine((line) => this.handleLine(line));
      const timer = setTimeout(() => this.fail('The engine did not respond within 20 seconds.', reject), 20_000);
      this.handshake = {
        want: 'uciok',
        resolve: () => {
          this.send({ kind: 'setoption', name: 'Hash', value: this.config.hashMb });
          if (this.config.threads > 1) this.send({ kind: 'setoption', name: 'Threads', value: this.config.threads });
          this.send({ kind: 'setoption', name: 'MultiPV', value: 1 });
          this.handshake = {
            want: 'readyok',
            resolve: () => {
              clearTimeout(timer);
              this.handshake = null;
              this.setStatus({ state: 'ready', name: this.engineName });
              resolve();
              this.pump();
            },
          };
          this.send({ kind: 'isready' });
        },
      };
      this.send({ kind: 'uci' });
    });
    return this.initPromise;
  }

  private fail(message: string, reject?: (e: Error) => void) {
    if (this.status.state === 'failed') return;
    this.setStatus({ state: 'failed', error: message });
    reject?.(new Error(message));
    const all = [...(this.active ? [this.active] : []), ...this.queue];
    this.active = null;
    this.queue = [];
    this.phase = 'idle';
    for (const j of all) j.resolve({ status: 'failed', error: message });
  }

  private handleLine(line: string) {
    const ev = parseUciLine(line);
    switch (ev.type) {
      case 'id':
        if (ev.field === 'name') this.engineName = ev.value;
        return;
      case 'uciok':
      case 'readyok':
        if (this.handshake?.want === ev.type) this.handshake.resolve();
        return;
      case 'info': {
        const job = this.active;
        if (!job || this.phase !== 'searching') return;
        const i = ev.info;
        if (i.nodes !== null) job.nodes = i.nodes;
        if (i.nps !== null) job.nps = i.nps;
        if (i.timeMs !== null) job.timeMs = i.timeMs;
        if (i.rawScore && i.depth !== null && (i.pv.length > 0 || i.depth === 0)) {
          const existing = job.lines.get(i.multipv);
          if (i.rawScore.bound !== 'exact' && existing) return;
          job.lines.set(i.multipv, {
            multipv: i.multipv,
            depth: i.depth,
            score: scoreFromUci(i.rawScore.kind, i.rawScore.value, sideToMove(job.req.fen)),
            pv: i.pv,
          });
          const now = Date.now();
          if (job.onUpdate && now - job.lastEmit >= UPDATE_INTERVAL_MS) {
            job.lastEmit = now;
            job.onUpdate(this.snapshot(job, false, null));
          }
        }
        return;
      }
      case 'bestmove': {
        const job = this.active;
        const wasStopping = this.phase === 'stopping';
        this.active = null;
        this.phase = 'idle';
        if (job) {
          if (wasStopping) job.resolve({ status: 'cancelled', snapshot: job.lines.size ? this.snapshot(job, false, null) : null });
          else {
            const snap = this.snapshot(job, true, ev.move);
            job.onUpdate?.(snap);
            job.resolve({ status: 'complete', snapshot: snap });
          }
        }
        this.pump();
        return;
      }
      default:
        return;
    }
  }

  private snapshot(job: Job, complete: boolean, bestMove: string | null): AnalysisSnapshot {
    const lines = [...job.lines.values()].filter((l) => l.multipv <= job.req.multipv).sort((a, b) => a.multipv - b.multipv);
    return {
      requestId: job.req.id,
      fen: job.req.fen,
      depth: lines[0]?.depth ?? 0,
      lines,
      nodes: job.nodes,
      nps: job.nps,
      timeMs: job.timeMs,
      complete,
      bestMove: bestMove ?? lines[0]?.pv[0] ?? null,
      engineName: this.engineName,
    };
  }

  private pump() {
    if (this.phase !== 'idle' || this.status.state !== 'ready') return;
    const job = this.queue.shift();
    if (!job) return;
    this.active = job;
    this.phase = 'searching';
    if (job.req.multipv !== this.multipv) {
      this.multipv = job.req.multipv;
      this.send({ kind: 'setoption', name: 'MultiPV', value: job.req.multipv });
    }
    this.send({ kind: 'position', fen: job.req.fen, moves: [] });
    this.send({ kind: 'go', limits: job.req.limits });
  }

  analyze(req: AnalysisRequest, onUpdate?: (s: AnalysisSnapshot) => void): Promise<AnalysisOutcome> {
    return new Promise<AnalysisOutcome>((resolve) => {
      if (this.status.state === 'failed') {
        resolve({ status: 'failed', error: this.status.error });
        return;
      }
      const job: Job = { req, onUpdate, resolve, lines: new Map(), nodes: null, nps: null, timeMs: null, lastEmit: 0 };
      if (req.priority === 'interactive') this.cancelAll();
      this.queue.push(job);
      this.init().then(
        () => this.pump(),
        (e: Error) => resolve({ status: 'failed', error: e.message }),
      );
    });
  }

  /** Engine-move helper for play mode; uses an explicit option set then restores defaults. */
  async bestMove(fen: string, limits: { movetime?: number; depth?: number; nodes?: number }, id: string, skillLevel: number | null): Promise<AnalysisOutcome> {
    await this.init().catch(() => undefined);
    if (this.status.state !== 'ready') return { status: 'failed', error: this.status.state === 'failed' ? this.status.error : 'Engine unavailable.' };
    this.send({ kind: 'setoption', name: 'Skill Level', value: skillLevel ?? 20 });
    const r = await this.analyze({ id, fen, limits, multipv: 1, priority: 'interactive' });
    this.send({ kind: 'setoption', name: 'Skill Level', value: 20 });
    return r;
  }

  cancel(requestId: string) {
    const qi = this.queue.findIndex((j) => j.req.id === requestId);
    if (qi >= 0) {
      const [j] = this.queue.splice(qi, 1);
      j!.resolve({ status: 'cancelled', snapshot: null });
      return;
    }
    if (this.active?.req.id === requestId && this.phase === 'searching') {
      this.phase = 'stopping';
      this.send({ kind: 'stop' });
    }
  }

  cancelAll() {
    const queued = this.queue;
    this.queue = [];
    for (const j of queued) j.resolve({ status: 'cancelled', snapshot: null });
    if (this.active && this.phase === 'searching') {
      this.phase = 'stopping';
      this.send({ kind: 'stop' });
    }
  }

  newGame() {
    if (this.status.state === 'ready') this.send({ kind: 'ucinewgame' });
  }

  get busy(): boolean {
    return this.phase !== 'idle' || this.queue.length > 0;
  }

  get pending(): number {
    return this.queue.length + (this.active ? 1 : 0);
  }

  dispose() {
    this.cancelAll();
    try {
      this.send({ kind: 'quit' });
    } catch {
      /* worker may already be gone */
    }
    this.transport?.terminate();
    this.transport = null;
    this.initPromise = null;
    this.phase = 'idle';
    this.active = null;
    this.setStatus({ state: 'idle' });
  }
}
