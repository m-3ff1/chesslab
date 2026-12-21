# How ChessLab's numbers are calculated

The same text appears in the app on the About page. Constants link to code.

## Evaluation and expected score

Engine output is converted once, at the UCI boundary
(`src/domain/eval/score.ts`), to White's perspective. Centipawn scores and
mate scores stay separate types.

Expected score for White, in percent:

    W(cp) = 50 + 50 · (2 / (1 + e^(−0.00368208 · cp)) − 1)

A mate for White is 100%, for Black 0%. The coefficient is the widely used
logistic fit of game outcomes to centipawn advantage; ChessLab uses it as a
smooth, documented transformation, not as a claim about any particular
rating pool.

## Move classification (`src/domain/eval/accuracy.ts`)

For a move by side S: `loss = max(0, W_S(before) − W_S(after))`, where
`before` is the evaluation of the position before the move and `after` the
evaluation after it (both from the same engine settings).

| Class | Rule |
|---|---|
| Forced | only one legal move |
| Book | the resulting position is part of a named opening line (lichess-org/chess-openings) and the game has not yet left the book |
| Best | engine's top move, or loss ≤ 1% |
| Excellent | loss ≤ 3% |
| Good | loss ≤ 7% |
| Inaccuracy | loss ≤ 12% |
| Mistake | loss ≤ 22% |
| Blunder | loss > 22% |

Game review uses only these classes. The live coach adds two more, defined
below. Neither claims compatibility with any other site's categories.

## Puzzle feed (`src/features/puzzles/PuzzleFeed.tsx`)

The feed is rated puzzles, one per screen. Each new batch is picked near your
rating at the moment it loads, so difficulty follows your results. Attempts
are recorded exactly as in Rated mode; scrolling past a puzzle you haven't
touched records nothing.

## Live coach (`src/domain/coach/coach.ts`)

While you play the computer or try moves on the analysis board, a separate
Stockfish worker grades each of your moves at depth 13. The position before
the move is analysed with two lines while you think; the position after it is
analysed when the move lands. The classes above apply, plus:

| Grade | Rule |
|---|---|
| Great | the played move is the engine's best, the second-best move is at least 10 points of expected score worse, and the second-best move is below 90% (when every move wins, there was nothing to find) |
| Brilliant | loss ≤ 2, the move gives up at least two pawns of material along the engine's main line four plies deep (played move, reply, move, reply), and you still score ≥ 50% afterwards: a sound sacrifice |

Depth 13 is shallower than a full review, so a live grade can differ from the
review of the same game. The **combo** counts consecutive Excellent-or-better
moves: Good, Book and Forced moves hold it, and inaccuracies, mistakes and
blunders reset it to zero. Session accuracy is the mean move accuracy (see
below) of graded moves, not counting book and forced moves.

## XP, levels and streaks (`src/domain/progress/xp.ts`)

XP comes only from practice in ChessLab and is never taken away.

| Event | XP |
|---|---|
| Graded move | Brilliant 30, Great 20, Best 8, Excellent 6, Good 3, Book 1, Inaccuracy/Mistake/Blunder 1, Forced 0 |
| Puzzle solved | 12, or 5 with a hint, multiplied by fever (below); +20 for today's daily puzzle; +2 × streak at every fifth puzzle in a row |
| Puzzle missed | 2 |
| Finished game against the computer (at least one move each) | 25, plus 5 × level for a win |

**Stars** (puzzle feed): 3 for a solve without a hint in under 20 seconds,
2 without a hint in under a minute, otherwise 1. They don't change XP.

**Fever.** In the puzzle feed, streak and timed runs, clean solves in a row
(no hint, no miss) multiply the base puzzle XP: ×2 from the 5th puzzle in a
row, ×3 from the 10th. A miss, a hint or viewing the solution ends the run.

Going from level L to L + 1 costs 100 + 50 × (L − 1) XP. Titles: Pawn (levels
1–4), Knight (5–9), Bishop (10–14), Rook (15–19), Queen (20–29), King (30+).
The daily goal is 100 XP. The day streak counts consecutive local days with
any XP, ending today, or yesterday if nothing has been earned yet today.
Progress is stored in the `meta` table under `progress` and is included in
backups.

## ChessLab accuracy

Per move: `100 · e^(−loss / 18)`. Book and forced moves are excluded.

Per game and side: the mean of the arithmetic mean and the harmonic mean of
the per-move accuracies (each floored at 1 for the harmonic mean). A single
blunder pulls the harmonic mean down sharply; the arithmetic mean keeps the
result from being decided by one move alone.

Phase accuracy uses the same formula on the moves of each phase. Phase rule
(`gamePhase`): endgame when non-pawn material is ≤ 26 points, or both queens
are off and non-pawn material is ≤ 30; otherwise opening for the first 20
plies, then middlegame.

## Average centipawn loss

`max(0, cp_S(before) − cp_S(after))`, mates capped at ±1000, averaged over
non-book, non-forced moves.

## Explanations (`src/domain/review/review.ts`)

Explanations are deterministic templates filled from evidence, in this order:
missed forced mate; allowed mate (with the mating line); material lost along
the opponent's best reply (with the detected motif: fork, pin, skewer,
discovered attack, hanging piece); the better move's concrete point; and,
if none apply, an honest "no immediate tactic" with the engine line. Every
explanation ends with the change in expected score, and a note when the
search depth is low or the loss is near a class boundary.

## Puzzle rating

Glicko-2 (Glickman, 2012) with τ = 0.5. The player starts at 1500 ± 350.
Each rated attempt is one game against the puzzle, whose rating and deviation
come from the source data and are not updated. Hints make an attempt
unrated. Personal puzzles (from your own games) are never rated.

## Spaced repetition (`src/domain/srs/sm2.ts`)

SM-2: repetitions 1 and 2 have intervals of 1 and 6 days; afterwards
`interval × ease`. Ease starts at 2.5 and moves by
`0.1 − (5 − q)(0.08 + (5 − q) · 0.02)`, minimum 1.3. Grades map to q: again 1,
hard 3, good 4, easy 5. Answer time sets the grade: under 4 s easy, under
15 s good, otherwise hard; a hint caps it at hard; a wrong answer is again.
ChessLab adds a 10-minute relearning step after a miss.

Mastery is displayed as `1 − e^(−interval / 30)`.

## Training pipeline (`src/domain/training/pipeline.ts`)

1. **collect** observations from the last 365 days
2. **normalize** with time decay, half-life 60 days
3. **extract** per-skill success/failure counts
4. **classify** skills into areas (tactics, calculation, openings, …)
5. **aggregate** per area, keeping up to eight evidence references
6. **estimate** miss rate = (weighted failures + 1) / (weighted total + 2); areas with fewer than 6 observations are `insufficient`
7. **prioritize** by miss rate × (1 − e^(−n/20)) × 1.5 for areas matching your goals
8. **generate** candidates: due SRS cards, themed puzzles for top weaknesses, endgame practice, lessons, game reviews, rated puzzles as a filler
9. **schedule** within the session length (estimated minutes per item)
10. **record outcomes** from the last seven days of puzzles
11. **mastery** per area = 1 − miss rate (or `insufficient`)
12. **publish** the plan

Observations come from game reviews (only for the side you played), puzzle
attempts, repertoire and mistake drills, and endgame practice.

## Statistics

* Score = (wins + draws/2) / games, shown with a 95% Wilson interval.
* Rows with fewer than 10 games are greyed out.
* "Improving" or "declining" is reported only when the later half of your
  reviewed games differs from the earlier half by more than
  1.96 × the standard error of the difference, with at least 20 games.
* Source ratings (Lichess, Chess.com, PGN headers), the ChessLab puzzle
  rating and mastery estimates are shown separately and never combined.

## Daily challenge

`seed = cyrb53("chesslab-daily-v1:" + YYYY-MM-DD)` using the local date;
the puzzle is `pool[seed mod pool size]`, where the pool is pack b1
(ratings 1200–1599) sorted by id. Same app version and date → same puzzle.
