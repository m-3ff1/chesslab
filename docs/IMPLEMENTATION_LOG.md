# Implementation tracker

Status of every requirement in the original brief, with evidence. "Done"
means implemented and exercised by a test, a verification script or a
recorded manual check. Last updated 2026-12-19 (v0.1.0).

## Constraints

| Requirement | Status | Evidence |
|---|---|---|
| GitHub Pages only, no backend, no paid APIs, no accounts | Done | static build; `deploy.yml` |
| No telemetry/ads | Done | no third-party scripts; CSP in `index.html` |
| Local analysis | Done | Stockfish 19 WASM in workers; `engine/stockfish.integration.test.ts` |
| Offline after install | Done | e2e "works offline after the service worker installs" |
| PWA installable | Done | manifest + Workbox service worker, update prompt |
| Desktop/tablet/mobile, keyboard/mouse/touch | Done | e2e mobile project; arrow keys on every board; chessground touch |
| Light and dark | Done | tokens in `styles/index.css`; dark screenshots |
| Import/export/backup/restore | Done | `data/backup.test.ts`, e2e backup → wipe → restore |
| Root and subpath deployment | Done | e2e at `/chesslab/` and `/` |

## Sections

| Section | Status | Notes |
|---|---|---|
| Dashboard | Done | real activity only; onboarding for new users; sample workspace |
| Chessboard | Done | chessground; promotion picker; arrows/circles; themes; 5 piece sets; coordinates inside squares |
| Engine | Done | typed UCI, request ids, stale-result protection, MultiPV, cache, restart, capability detection |
| Analysis | Done | eval bar, lines, tree, NAGs, comments, characteristics, opening name, FEN/PGN, set-up, sessions, bookmarks, fullscreen |
| Game review | Done | classifications, accuracy, ACPL, phases, turning points, deviations, clock use, explanations, exercises |
| Library | Done | file/paste/Lichess/Chess.com import in a worker, dedup, filters, tags, collections, bulk review/export |
| Opening explorer | Done, partial remote | local stats + named lines work offline; Lichess explorer shown as unavailable if it refuses anonymous requests |
| Repertoire | Done | chapters, import/export, gaps, transpositions, SM-2 practice with reasons |
| Puzzles | Done with a small dataset | 1,200 verified puzzles (see blockers); all modes |
| Training engine | Done | 12-stage pipeline, tests, traceable evidence |
| Play | Done | 10 levels, clocks, practice, two players, resume |
| Endgames | Done | 9 drills, Stockfish-verified, tablebase with offline fallback |
| Studies | Done | chapters, safe Markdown, diagrams, links, PGN export |
| Performance | Done | sample sizes and intervals everywhere; trend test |
| Academy | Done | 16 original lessons, verified checks |
| Settings | Done | appearance, accounts, engine, data |
| Donations | Done | centralised config; nothing shown when unconfigured |

## Decisions made without explicit guidance

* **Board library:** chessground (GPL-3.0) rather than a new board, for proven touch/drag handling.
* **Engine build:** Stockfish 19 *lite* (1.8 MB). The full network is 99 MB per file, too large for a good first load.
* **Routing:** hash routing, so deep links work on GitHub Pages without a 404 redirect trick.
* **Accuracy formula:** `100·e^(−loss/18)` with an arithmetic/harmonic blend — original, documented.
* **SRS algorithm:** SM-2 with a relearning step (simple, well understood). FSRS is on the roadmap.
* **Lichess explorer:** optional; no login tokens are ever requested.
* **Draw offers vs the computer:** accepted after move 30 when the engine is not better (documented in the UI).
* **Daily seed:** local calendar date, so the challenge changes at the user's midnight.

## Genuine blockers

* **Full Lichess puzzle database:** `database.lichess.org` was not reachable from the build environment, so the shipped packs use a 1,200-puzzle CC0 subset (from the Chess37 project), re-verified with Stockfish. The pipeline (`scripts/build-puzzle-packs.mjs --format lichess`) accepts the official dump; run it with network access to ship larger packs.
* **Multi-threaded engine on GitHub Pages:** impossible without COOP/COEP headers; single-threaded is used there.

## Known limitations

* Import of 10,000 games takes about 40 s on a 2-core machine (docs/PERFORMANCE.md).
* Explanations cover the motifs the detectors know (forks, pins, skewers, discovered attacks, loose pieces, mates); subtler ideas are reported as "no immediate tactic" with the engine line.
* Tactical-theme tags on bundled puzzles come from the source; personal puzzles get detected tags only.
* There are no board sounds.
* The interface is English only.
