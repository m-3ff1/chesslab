# Contributing

Thanks for helping. ChessLab is a static, local-first app, so every feature
must work without a server, an account or a paid API.

## Setup

```sh
pnpm install          # also copies the Stockfish files into public/engine
pnpm dev              # http://localhost:5173
pnpm test             # unit and integration tests (includes the real engine)
pnpm e2e              # Playwright, against a production build at /chesslab/
```

Node 22 and pnpm 10 are required. For `pnpm e2e` either run
`pnpm exec playwright install chromium` or point `CHROME_PATH` at a local
Chrome.

## Before you open a pull request

* Run `pnpm typecheck && pnpm lint && pnpm test && pnpm build && pnpm e2e`.
* Read `ARCHITECTURE.md`, in particular the dataflow rule.
* Keep commits focused and describe *why* in the message.
* If you touch content (lessons, endgame drills, puzzles), run
  `node scripts/verify-lessons.mjs` and `node scripts/verify-endgames.mjs`.
  They check every position and stated result with Stockfish.

## Content

Lesson text must be original. Do not copy from books, courses or websites.
Game scores from public games are fine; annotations must be your own.

## Data pipelines

* `pnpm data:openings` rebuilds `public/data/openings.json` from
  `data/raw/*.tsv` (lichess-org/chess-openings, CC0).
* `pnpm data:puzzles -- --verify` rebuilds the puzzle packs from
  `data/raw/seed-puzzles.tsv`, re-verifying each puzzle with Stockfish. To use
  the full Lichess dump, download and decompress `lichess_db_puzzle.csv.zst`
  and run `node scripts/build-puzzle-packs.mjs --format lichess --input lichess_db_puzzle.csv --per-band 2000 --verify`.
