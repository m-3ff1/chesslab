import { cyrb53 } from '../hash';
import { positionKey } from '../chess/position';

export interface OpeningEntry {
  eco: string;
  name: string;
  uci: string[];
  key: string;
}

export interface OpeningBook {
  byKey: Map<string, OpeningEntry>;
  bookHashes: Set<string>;
  /** Precomputed at build time: position hash -> continuations with line counts. */
  next: Map<string, [string, number][]>;
  entries: OpeningEntry[];
  source: string;
  license: string;
}

export interface RawOpenings {
  version: number;
  source: string;
  license: string;
  entries: [string, string, string, string][];
  book: string[];
  next?: Record<string, [string, number][]>;
}

export function buildBook(raw: RawOpenings): OpeningBook {
  const entries: OpeningEntry[] = raw.entries.map(([eco, name, uci, key]) => ({ eco, name, uci: uci ? uci.split(' ') : [], key }));
  const byKey = new Map<string, OpeningEntry>();
  // Prefer the shortest line naming a position (the canonical move order).
  for (const e of entries) {
    const prev = byKey.get(e.key);
    if (!prev || e.uci.length < prev.uci.length) byKey.set(e.key, e);
  }
  return { byKey, bookHashes: new Set(raw.book), next: new Map(Object.entries(raw.next ?? {})), entries, source: raw.source, license: raw.license };
}

export function isBookPosition(book: OpeningBook, fen: string): boolean {
  return book.bookHashes.has(cyrb53(positionKey(fen)).toString(36)) || book.byKey.has(positionKey(fen));
}

/** Deepest named opening reached along a sequence of positions (transpositions included). */
export function identifyOpening(book: OpeningBook, fens: readonly string[]): { entry: OpeningEntry; ply: number } | null {
  let found: { entry: OpeningEntry; ply: number } | null = null;
  fens.forEach((fen, ply) => {
    const e = book.byKey.get(positionKey(fen));
    if (e) found = { entry: e, ply };
  });
  return found;
}

/** Ply index of the first position that has left the book, or null if the whole sequence is book. */
export function bookExitPly(book: OpeningBook, fens: readonly string[]): number | null {
  for (let i = 1; i < fens.length; i++) if (!isBookPosition(book, fens[i]!)) return i;
  return null;
}

let loading: Promise<OpeningBook> | null = null;
let loaded: OpeningBook | null = null;

export function loadOpeningBook(): Promise<OpeningBook> {
  if (loaded) return Promise.resolve(loaded);
  if (!loading) {
    loading = fetch(`${import.meta.env.BASE_URL}data/openings.json`)
      .then((r) => {
        if (!r.ok) throw new Error(`Opening data unavailable (${r.status})`);
        return r.json() as Promise<RawOpenings>;
      })
      .then((raw) => (loaded = buildBook(raw)))
      .catch((e) => {
        loading = null;
        throw e;
      });
  }
  return loading;
}

export function getLoadedBook(): OpeningBook | null {
  return loaded;
}

export function bookHash(fen: string): string {
  return cyrb53(positionKey(fen)).toString(36);
}

/** Named-line continuations from a position (no move replay needed). */
export function continuationsOf(book: OpeningBook, fen: string): [string, number][] {
  return book.next.get(bookHash(fen)) ?? [];
}
