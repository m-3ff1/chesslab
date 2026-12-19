# Architecture

ChessLab is a static single-page application. There is no server: the app,
the Stockfish engine, opening data and puzzle packs are static files, and all
user data lives in the browser's IndexedDB.

```
src/
  domain/      pure logic, no I/O
    chess/       position identity, rules status, material, characteristics
    pgn/         tokenizer + parser (variations, comments, NAGs, [%cal]/[%clk]), writer, fast SAN path
    tree/        immutable move tree
    eval/        Score type, expected score, accuracy, move classification
    review/      game review builder, evidence-based explanations, skill observations
    tactics/     forks, pins, skewers, discovered attacks, loose pieces, mate patterns
    openings/    opening book lookup (lichess-org/chess-openings)
    repertoire/  repertoire positions, transpositions, coverage gaps, SRS sync
    srs/         SM-2 scheduling
    rating/      Glicko-2
    training/    the 12-stage personalised training pipeline
    stats/       aggregation, Wilson intervals, trend tests
    daily/       date-seeded daily challenges, streaks
  engine/      UCI protocol, typed commands/events, worker client, pool, cache
  data/        Dexie schema + migrations, record models, effect interpreter, backup
  services/    orchestration that reads the database, runs domain logic, emits effects
  workers/     PGN import worker
  board/       chessground wrapper, move list, eval bar/graph, position editor
  features/    one folder per section (dashboard, play, analysis, …)
  ui/          design-system primitives
  content/     original lessons, endgame drills, sample games
scripts/       data pipelines and verification (openings, puzzles, endgames, lessons, perf)
```

## The architectural law: dataflow, not control flow

The same operations run in the same order every time. What varies is the
data flowing through them.

* **Pure stages.** Everything under `src/domain` is a pure function of its
  input. Unknown, insufficient and unavailable measurements are explicit values
  (`Measured<T>` in `domain/result.ts`), never `0` or `null` pretending to be data.
* **Fixed pipelines.** The training plan (`domain/training/pipeline.ts`) is an
  array of twelve stages applied with `reduce`. A user with no history goes
  through all twelve; the empty collections simply produce a general plan and
  `insufficient` estimates.
* **Effects are data.** Writes are described as `Effect` records
  (`data/effects.ts`) and interpreted in one place, inside one transaction.
  An empty effect list performs zero writes. Features never call Dexie for
  writes directly except for a few bulk `modify` operations in services.
* **Engine commands are data.** `EngineCommand` and `EngineEvent` are typed
  records; `uci.ts` is the only place that turns them into protocol text.

Control flow is still used inside algorithms (move generation, parsing, the
UCI state machine). It is not used to encode domain variability.

## Engine subsystem

* `EngineClient` owns one Web Worker running `stockfish-19-lite-single.js`.
  Every request has an id. A request owns the engine while active; `info`
  lines are attributed only to it. Cancelling sends `stop` and consumes the
  trailing `bestmove` before the next request starts, so output from an old
  position can never reach a newer one (tested with a fake engine and with the
  real Stockfish build).
* Scores are converted once, at the protocol boundary, from side-to-move to
  White's perspective. Mates stay mates (`{kind:'mate', moves, winner}`).
* Three engine slots run in separate workers: `analysis` (interactive),
  `batch` (reviews), `play` (computer opponent).
* Completed analyses are cached in a bounded LRU keyed by position identity,
  engine name, MultiPV and search limits.
* GitHub Pages cannot send COOP/COEP headers, so `SharedArrayBuffer` is not
  available and the multi-threaded build cannot run there. Capability
  detection (`engine/capabilities.ts`) picks the single-threaded build unless
  the page is cross-origin isolated.

## Persistence

`data/db.ts` defines the IndexedDB schema with Dexie.

| Version | Change |
|---|---|
| 1 | Initial tables |
| 2 | `day` index on `activity` and `puzzleAttempts`, backfilled from `at` in local time |
| 3 | Drops the unused `[key+userColor]` index on `positions` (storage) |

Migrations are tested (`data/data.test.ts`) by creating a real v1 database
and opening it with the current schema. Backups carry their schema version
and old rows are upgraded with the same rules (`migrateRows`).

Canonical data and derived data are separated. The only derived values that
are stored are documented caches:

* `games.accuracyWhite/accuracyBlack/mistakeCount` summarise the stored review
  and are rewritten in the same transaction as the review.
* The position index (`positions`) is derived from each game's PGN at import
  time and deleted with the game.

## Game identity and deduplication

A game's id hashes normalised players, date, round, start position and the
whole main line. The same game imported from Lichess and from a PGN file with
different headers gets the same id and is stored once.

## Deployment

`vite.config.ts` uses `base: './'` and the app uses hash routing, so every
asset, worker, WASM and service-worker URL is relative to `index.html`. The
same build works at `user.github.io/` and at `user.github.io/chesslab/`; both
are covered by the end-to-end suite (`E2E_BASE=/ pnpm e2e`).

The service worker (Workbox via vite-plugin-pwa) precaches the app shell,
fonts, piece images, the opening index and the single-threaded engine
(1.8 MB). Puzzle packs and the multi-threaded engine are cached on first use.

## Security

All imported content is untrusted. PGN parsing has limits on games, plies,
nodes, nesting and comment length. Backups are size- and expansion-limited,
checksummed per table and validated record by record with Zod before a merge
preview is shown. Markdown notes render through react-markdown without raw
HTML, and URLs are restricted to http(s), mailto and in-app links. The
Content-Security-Policy in `index.html` allows scripts only from the site
(plus `wasm-unsafe-eval` for the engine) and lists the four external hosts the
app can contact.
