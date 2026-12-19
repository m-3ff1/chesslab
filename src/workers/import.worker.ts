/// <reference lib="webworker" />
import { parsePgn, DEFAULT_PGN_LIMITS } from '@/domain/pgn/parse';
import { toGameRecord, type IngestContext } from '@/data/ingest';
import type { GameRecord, PositionIndexRecord } from '@/data/models';

export type ImportWorkerRequest = { text: string; ctx: IngestContext };
export type ImportWorkerMessage =
  | { type: 'batch'; games: GameRecord[]; positions: PositionIndexRecord[] }
  | { type: 'progress'; offset: number; total: number; parsed: number }
  | { type: 'done'; parsed: number; errors: { index: number; message: string }[] }
  | { type: 'error'; message: string };

const MAX_BYTES = 200 * 1024 * 1024;
const BATCH = 250;

self.onmessage = (e: MessageEvent<ImportWorkerRequest>) => {
  const { text, ctx } = e.data;
  const post = (m: ImportWorkerMessage) => (self as unknown as Worker).postMessage(m);
  if (text.length > MAX_BYTES) {
    post({ type: 'error', message: 'This file is larger than 200 MB. Split it into smaller files and import them one by one.' });
    return;
  }
  let games: GameRecord[] = [];
  let positions: PositionIndexRecord[] = [];
  let parsed = 0;
  try {
    const { errors } = parsePgn(
      text,
      DEFAULT_PGN_LIMITS,
      (g) => {
        const r = toGameRecord(g, ctx);
        games.push(r.game);
        positions.push(...r.positions);
        parsed++;
        if (games.length >= BATCH) {
          post({ type: 'batch', games, positions });
          games = [];
          positions = [];
        }
      },
      (offset, total) => post({ type: 'progress', offset, total, parsed }),
    );
    if (games.length) post({ type: 'batch', games, positions });
    post({ type: 'done', parsed, errors: errors.map((x) => ({ index: x.index, message: x.message })) });
  } catch (err) {
    post({ type: 'error', message: err instanceof Error ? err.message : 'Import failed.' });
  }
};
