# Notes for Claude and other automated contributors

Read `ARCHITECTURE.md` first. The rules below are the ones most often broken.

1. **Dataflow, not control flow.** Domain variability lives in values, not in
   which code runs. Pipelines run every stage on every call; empty inputs flow
   through as empty collections; unknown values are `Measured`/typed results.
   Persistence goes through `applyEffects`; an empty effect list writes nothing.
2. **Never fabricate.** No invented statistics, sample sizes, ratings, user
   counts, sponsors or donation links. If data is missing, show that it is
   missing.
3. **Domain code is pure.** `src/domain` must not import from `data`,
   `services`, `engine` (except types), React or the DOM.
4. **Scores are White's perspective.** Convert at the UCI boundary only.
   Keep mate and centipawn scores distinct.
5. **Legality belongs to chess.js.** Visual components never decide whether a
   move is legal.
6. **Tests come with changes.** Fix failures; do not weaken assertions.
7. **New network requests** must be user-initiated, documented on the About
   page and in `docs/PRIVACY.md`, and degrade to an explicit unavailable state.
8. **Licences.** Only GPL-3.0-compatible dependencies and assets; record them
   in `THIRD_PARTY_NOTICES.md`.

Commands: `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`,
`pnpm e2e` (needs Chromium; set `CHROME_PATH` to use a system browser).
