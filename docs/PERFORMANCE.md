# Performance

Measured on 2026-12-19 with `scripts/perf.mjs` against the production build,
headless Chrome, in a 2-vCPU Linux container with no GPU. Fixtures come from
`scripts/gen-perf-data.mjs` (deterministic): 10,000 random legal games of
40–120 plies (6.5 MB of PGN), 100,000 synthetic puzzle records, and one game
with a comment and a variation at each of its 120 plies.

| Scenario | Budget | Measured |
|---|---|---|
| Import 10,000 games: parse in a worker, deduplicate, write games + 420,000 position-index rows | < 60 s | 39.6 s |
| Re-import the same 10,000 games (all detected as duplicates) | < 30 s | 10.5 s |
| Open the library with 10,000 games | < 500 ms | 29 ms |
| Text filter across 10,000 games | < 200 ms | 37 ms |
| Explorer at the start position (10,000 matching rows) | < 1.5 s | 0.81 s |
| Performance page with 10,000 games | < 2 s | 0.81 s |
| Write 100,000 puzzle records (batched transactions) | — | 8.7 s |
| Choose a rated puzzle with 100,000 puzzles stored | < 1.5 s | 0.82 s |
| Open the 240-node annotated game in Analysis | < 2 s | 1.13 s |

Navigation timings include loading the page's lazy-loaded code.

JS heap after the run: 30 MB. Chrome's `navigator.storage.estimate()`
reported 283 MB used right after the bulk writes. That figure includes
IndexedDB write-ahead data that Chrome compacts later, so it overstates
long-term usage.

PGN parsing alone (Node 22, same fixture): 9.6 s for 10,000 games. The
original implementation took over 10 minutes; two changes fixed it: reusing one
board per line instead of rebuilding from FEN, and resolving SAN against
pseudo-legal candidates (`src/domain/pgn/fastMove.ts`, checked move-for-move
against chess.js by `fastMove.test.ts`).

## Bundle

| Asset | Size | gzip |
|---|---|---|
| Main JavaScript chunk | 666 KB | 210 KB |
| Largest route (Performance, includes Recharts) | 475 KB | 133 KB |
| Stockfish 19 lite, single-threaded (JS + WASM) | 1.87 MB | — |
| Opening index | 947 KB | 221 KB |
| Precached by the service worker | 4.7 MB | — |

Routes are lazy-loaded; the engine loads on first use and is then cached.
Puzzle packs (about 33 KB each) are downloaded when first needed.

## Engine

Stockfish 19 lite, single-threaded, searches about 450–480 kN/s in headless
Chrome on this machine. A standard review (depth 14 or 0.6 s per position)
of a 40-move game takes roughly 30–50 seconds there; the fast preset takes
a few seconds.

Re-run with:

```sh
node scripts/gen-perf-data.mjs perf-data
node scripts/serve-subpath.mjs dist 4173 /chesslab/ &
CHROME_PATH=/path/to/chrome node scripts/perf.mjs perf-data
```
