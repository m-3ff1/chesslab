# ChessLab

ChessLab is a free, open-source chess training app that runs entirely in your
browser. It analyses your games with Stockfish, explains where they turned,
turns your mistakes into exercises, keeps your opening repertoire under spaced
repetition, and builds a daily training plan from what it finds. There is no
server and no account: your games and notes stay on your device.

**Use it:** https://m-3ff1.github.io/chesslab/

![Game review: per-move classification, explanation and evaluation graph](docs/screenshots/review.png)

## What it does

| Section | What you get |
|---|---|
| **Today** | Daily plan, streak, daily puzzle, weekly comparison, recent games, milestones — all computed from your own activity. New users get an onboarding checklist instead. |
| **Play** | A live coach grades each of your moves as you play, with effects that get bigger for better moves and a combo for strong runs. Ten computer levels (Stockfish skill settings, not Elo claims), clocks, practice mode with takebacks and hints, draw claims, two players on one device, resume after reload. Finished games go to your library. |
| **Analysis** | Stockfish 19 with up to five lines, best-move arrows, a variation tree, comments, NAGs, arrows and circles, position characteristics, opening names, FEN/PGN tools, position set-up, saved analyses and bookmarks. |
| **Library** | Import PGN files (multi-game, drag and drop, up to 200 MB), pasted PGN, or your public games from Lichess and Chess.com by username. Deterministic deduplication, filters (player, result, colour, speed, ECO, dates, rating, accuracy, mistakes, analysis status), tags, collections, bulk review and export. |
| **Game review** | Every position analysed; moves classified by lost expected score; ChessLab accuracy, centipawn loss, accuracy per phase, turning points, the point where you left the opening book, time used per move when clocks exist, and an explanation for each mistake built from the engine line and detected tactics. One click turns mistakes into exercises and personal puzzles. |
| **Opening explorer** | Move statistics from your own games, named-line continuations, and the Lichess database when it is reachable. Shows whether the position is in your repertoire. |
| **Repertoire** | White and Black repertoires in chapters, PGN import/export, notes, preferred moves, transposition detection, coverage gaps from the opening book and from your own games, SM-2 practice with a reason shown for each card. |
| **Puzzles** | A scrolling puzzle feed: one puzzle per screen, swipe for the next, with fever multipliers for clean runs. Confetti when you solve, a streak flame that heats up, XP and levels. 1,200 Lichess puzzles in four rating packs, each re-verified with Stockfish; rated (Glicko-2), daily, by theme, streak, three-minute run, from your games, missed puzzles, bookmarks, history and shareable links. Alternative winning moves are checked with the engine. |
| **Training plan** | A twelve-stage pipeline estimates weaknesses from reviewed games, puzzles and drills, then schedules 5–60 minute sessions. Each recommendation links to the games and puzzles behind it. |
| **Endgames** | Nine drills from basic mates to Lucena and Philidor, with demonstrations, practice against Stockfish and exact results from the Lichess tablebase when online. |
| **Studies** | Chapters with a board and move tree, Markdown notes with embedded diagrams, and links to games, reviews, puzzles and repertoires. |
| **Performance** | Results by colour, speed and opening with 95% intervals, source ratings, puzzle rating, accuracy trend (reported as unclear unless it beats the margin), phase accuracy, themes, recurring mistakes, time management, consistency and records. |
| **Academy** | Sixteen original lessons from the rules to analysing your own games, each with positions and checks; reading and passing are tracked separately. |
| **Settings** | Arcade night (default) or the Classic look; effects (full, reduced or off), sound and the live coach; board and piece themes, light/dark, usernames, engine options, full or partial backups (checksummed zip), restore with a merge preview, PGN/JSON/CSV exports, a removable sample workspace. |

<p>
<img src="docs/screenshots/puzzle-feed.png" width="66%" alt="The puzzle feed in the Arcade theme: a solved puzzle stamped SOLVED with confetti, the run, rating and session XP at the top">
<img src="docs/screenshots/puzzle-feed-mobile.png" width="22%" alt="The puzzle feed on a phone">
<img src="docs/screenshots/coach.png" width="49%" alt="The live coach grading Qxf7# as a great move, with a particle burst on the square">
<img src="docs/screenshots/puzzle-solved.png" width="49%" alt="Confetti and XP after solving the daily puzzle">
<img src="docs/screenshots/analysis.png" width="49%" alt="Analysis board with three engine lines">
<img src="docs/screenshots/training.png" width="49%" alt="Training plan with estimated weaknesses">
<img src="docs/screenshots/puzzles-dark.png" width="49%" alt="Daily puzzle in dark mode">
<img src="docs/screenshots/endgames.png" width="49%" alt="Lucena position demonstration">
</p>
<img src="docs/screenshots/mobile-analysis.png" width="240" alt="Analysis on a phone">

## Privacy and its limits

* Everything is stored in your browser's IndexedDB. Nothing is uploaded.
* No analytics, tracking, ads or telemetry. The Content-Security-Policy only
  allows connections to the four services below.
* Network requests happen only when you use the feature: game and rating
  imports (lichess.org, api.chess.com), the endgame tablebase
  (tablebase.lichess.ovh) and the explorer's Lichess tab
  (explorer.lichess.ovh). Only usernames you type or board positions are sent.
* **Limitation:** browser storage can be cleared by you, by private browsing
  or by the browser under storage pressure. ChessLab requests persistent
  storage and shows whether it was granted. Make backups (Settings → Back up).

Details: [docs/PRIVACY.md](docs/PRIVACY.md).

## How the numbers work

Accuracy, classifications, puzzle rating, spaced repetition, weakness
estimates and trend tests are documented in [docs/METRICS.md](docs/METRICS.md)
and on the in-app About page. ChessLab's accuracy is its own metric and is not
comparable with Chess.com's or Lichess's. The puzzle rating is local to
ChessLab. Computer levels are not Elo ratings.

## Getting started

Requirements: Node 22, pnpm 10.

```sh
pnpm install     # copies the Stockfish WASM files into public/engine
pnpm dev         # http://localhost:5173
pnpm build       # production build in dist/
```

Tests:

```sh
pnpm typecheck && pnpm lint
pnpm test        # 70+ unit and integration tests, including the real Stockfish build
pnpm e2e         # Playwright against the production build under /chesslab/
E2E_BASE=/ pnpm e2e   # the same suite at a site root
```

Set `CHROME_PATH` to use an installed Chrome, or run
`pnpm exec playwright install chromium`.

Content and data checks, all using Stockfish:

```sh
node scripts/verify-lessons.mjs        # every Academy position and accepted answer
node scripts/verify-endgames.mjs       # every endgame drill's stated result
pnpm data:puzzles -- --verify          # rebuild and re-verify the puzzle packs
pnpm data:openings                     # rebuild the opening index
```

## Deploying

Push to `main` with GitHub Pages set to *GitHub Actions*. The build works at a
user-site root and under a project subpath without configuration. See
[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

GitHub Pages cannot send cross-origin-isolation headers, so the public site
uses the single-threaded Stockfish build. The multi-threaded build is
included and is used automatically when you self-host with COOP/COEP headers.

## Architecture

React, TypeScript (strict), Vite, Tailwind CSS, Radix primitives, Zustand,
Dexie/IndexedDB, chess.js, chessground, Stockfish 19 WASM in Web Workers,
Recharts, Zod, Vitest and Playwright.

The code follows one rule: **dataflow, not control flow**. Domain logic is
pure; pipelines run every stage on every call; unknown or insufficient data
are explicit values; writes are effect records applied in one transaction.
See [ARCHITECTURE.md](ARCHITECTURE.md).

Measured performance with 10,000 games and 100,000 puzzles is in
[docs/PERFORMANCE.md](docs/PERFORMANCE.md).

## Support development

All features are and will stay free. If the maintainers configure donation
links in `src/config/project.ts` and `.github/FUNDING.yml`, they appear on
the About page; this copy has none configured.

## Licence

GPL-3.0-or-later, the same licence as Stockfish and chessground. Bundled
engines, piece sets, fonts, opening data and puzzles are listed with their
licences in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
