# Changelog

All notable changes are listed here. Versions follow semantic versioning.

## 0.3.1 — 2026-12-21

* New solve moment in the puzzle feed, replacing the SOLVED stamp: a ripple of light across the squares from your last move, XP orbs that fly into the session counter (each one ticks it up, rising in pitch), and a result card with 1–3 stars for speed, the XP breakdown (base, fever, daily, run bonus), progress to the next fever level, a new-best-run banner, and Next with a countdown. Tap the card to stop the countdown or look at the board.
* A miss shows the move you needed, with Try again, Solution and Next.
* Reaching ×2 or ×3 fever gets its own burst.

## 0.3.0 — 2026-12-21

* New default look, Arcade night: deep indigo, neon violet and pink, lime for wins, rounded Nunito type, glowing boards and chunky buttons. New Nebula and Synthwave boards. The original design stays in Settings as Classic light, dark or system. Saved settings that were still on the old defaults move to Arcade once; an explicit light or dark choice is kept.
* Puzzle feed, now the default puzzle mode: one rated puzzle per screen, scroll or swipe (or press ↓) for the next. A HUD with your run, rating and session XP; a SOLVED or MISSED stamp; auto-next after a solve (can be turned off); hint, solution, save, share and next on a side rail.
* Fever: 5 clean solves in a row doubles puzzle XP, 10 triples it, with a pulsing board and a FEVER badge. Breaking a run of 2 or more shows "streak lost".
* A tab left open across a new deployment now reloads into the new version instead of showing an error when it opens a page it hadn't loaded yet.

## 0.2.0 — 2026-12-21

Practice that feels like a game.

* Live move coach while playing the computer and on the analysis board: every move is graded in real time (Brilliant, Great, Best … Blunder) by a separate Stockfish worker, with a badge on the square, a short reason, a combo counter and session accuracy. Rules in docs/METRICS.md.
* Effects that scale with quality: particle bursts, square glows and labels, bigger for better moves and growing with the combo. Errors get a muted reaction.
* Puzzle celebrations: confetti on a solve, a shake on a wrong move, a rating change that pops, and an animated flame for streak and timed runs that changes colour as the run grows.
* XP, levels and titles (Pawn to King), a daily goal ring and a day streak in the sidebar and the phone header, with a level-up celebration.
* Synthesised sound effects (Web Audio, no audio files).
* Settings: effects full, reduced (labels only) or off; sound; live coach. The system's reduce-motion setting turns particles off.

## 0.1.0 — 2026-12-19

First public version.

* Analysis board with Stockfish 19 (WebAssembly), MultiPV, arrows, variation tree, NAGs, comments, FEN/PGN tools, saved analyses and bookmarks.
* Play against the computer (ten levels), local two-player games, clocks, practice takebacks and hints, draw claims, resume after reload.
* Library with PGN import (files, paste, Lichess, Chess.com), deduplication, filters, tags, collections, bulk review and export.
* Game review with ChessLab accuracy, classifications, phase accuracy, turning points and evidence-based explanations; mistakes become exercises and personal puzzles.
* 1,200 Stockfish-verified Lichess puzzles in four rating packs; rated (Glicko-2), daily, themes, streak, timed, personal and review modes.
* Opening repertoires with SM-2 practice, transposition merging and coverage gaps from the book and your own games.
* Twelve-stage personalised training pipeline with traceable recommendations.
* Endgame laboratory with demonstrations, practice against Stockfish and Lichess tablebase integration.
* Studies with chapters, Markdown notes, diagrams and links.
* Performance analytics with sample sizes and intervals.
* Chess Academy: sixteen original lessons with checks.
* Backups (zip, checksummed), merge preview, restore; JSON, PGN and CSV exports.
* Installable PWA that works offline.
