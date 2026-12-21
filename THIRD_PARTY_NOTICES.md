# Third-party notices

ChessLab is licensed under the GNU General Public License, version 3 or later
(see `LICENSE`). It bundles and distributes the components below. All are
compatible with GPL-3.0-or-later.

## Distributed assets

| Component | Author | Licence | Where | Source |
|---|---|---|---|---|
| Stockfish 19 (engine) | The Stockfish developers | GPL-3.0 | `public/engine/*.wasm` | https://github.com/official-stockfish/Stockfish |
| stockfish.js 19.0.2 (WebAssembly build) | Chess.com, LLC, Nathan Rugg and contributors | GPL-3.0 | `public/engine/*.js`, licence in `public/engine/COPYING.txt` | https://github.com/nmrugg/stockfish.js |
| Stockfish lite network nn-61e7af4bb97d | Chris Bao (sscg13) | GPL-3.0 (with the engine) | embedded in the lite WASM | https://tests.stockfishchess.org/nns |
| chessground 9.2.1 | lichess.org | GPL-3.0-or-later | bundled JavaScript | https://github.com/lichess-org/chessground |
| Cburnett pieces | Colin M.L. Burnett | GPL-2.0-or-later | `public/pieces/cburnett` | https://github.com/lichess-org/lila |
| Merida pieces | Armando Hernández Marroquín | GPL-2.0-or-later | `public/pieces/merida` | https://github.com/lichess-org/lila |
| MPChess pieces | Maxime Chupin | GPL-3.0-or-later | `public/pieces/mpchess` | https://github.com/lichess-org/lila |
| Chessnut pieces | Alexis Luengas | Apache-2.0 | `public/pieces/chessnut` | https://github.com/LexLuengas/chessnut-pieces |
| Fantasy pieces | Maurizio Monge | MIT | `public/pieces/fantasy` | https://github.com/maurimo/chess-art |
| Opening names (chess-openings) | Lichess contributors | CC0-1.0 | `public/data/openings.json` (built from `data/raw/*.tsv`) | https://github.com/lichess-org/chess-openings |
| Puzzles | Lichess puzzle database | CC0 | `public/puzzles/` (built from `data/raw/seed-puzzles.tsv`) | https://database.lichess.org/#puzzles |
| Puzzle subset extraction | Chess37 project contributors | MIT | `data/raw/seed-puzzles.tsv` | https://github.com/Kourosh37/chess-in-c |
| Instrument Sans, Source Serif 4 | Rodrigo Fuenzalida; Adobe (Frank Grießhammer) | OFL-1.1 | bundled via @fontsource | https://fontsource.org |
| Nunito (Arcade theme) | Vernon Adams, Cyreal, Jacques Le Bailly | OFL-1.1 | bundled via @fontsource-variable/nunito | https://fontsource.org/fonts/nunito |

The GPL requires that the corresponding source of the distributed Stockfish
binaries be available. The exact sources are the tagged releases linked above
(stockfish.js v19.0.2). The source of ChessLab itself is this repository.

Sample games in `src/content/sampleGames.ts` are historical game records
(1851–1956); move records of games are facts and not subject to copyright.

## npm packages bundled into the production build

Generated with `pnpm licenses list --prod`.

| Package | Version | Licence |
|---|---|---|
| @floating-ui/core | 1.8.1 | MIT |
| @floating-ui/dom | 1.8.1 | MIT |
| @floating-ui/react-dom | 2.1.10 | MIT |
| @floating-ui/utils | 0.2.13 | MIT |
| @fontsource-variable/instrument-sans | 5.3.1 | OFL-1.1 |
| @fontsource-variable/source-serif-4 | 5.3.2 | OFL-1.1 |
| @radix-ui/react-arrow | 1.1.21 | MIT |
| @radix-ui/react-collection | 1.2.4 | MIT |
| @radix-ui/react-compose-refs | 1.1.7 | MIT |
| @radix-ui/react-context | 1.3.2 | MIT |
| @radix-ui/react-dialog | 1.3.6 | MIT |
| @radix-ui/react-direction | 1.2.2 | MIT |
| @radix-ui/react-dismissable-layer | 1.2.5 | MIT |
| @radix-ui/react-dropdown-menu | 2.3.1 | MIT |
| @radix-ui/react-focus-guards | 1.2.2 | MIT |
| @radix-ui/react-focus-scope | 1.3.5 | MIT |
| @radix-ui/react-id | 1.1.7 | MIT |
| @radix-ui/react-menu | 2.3.1 | MIT |
| @radix-ui/react-popover | 1.4.1 | MIT |
| @radix-ui/react-popper | 1.5.1 | MIT |
| @radix-ui/react-portal | 1.3.1 | MIT |
| @radix-ui/react-presence | 1.1.15 | MIT |
| @radix-ui/react-primitive | 2.2.4 | MIT |
| @radix-ui/react-roving-focus | 1.2.6 | MIT |
| @radix-ui/react-slot | 1.5.4 | MIT |
| @radix-ui/react-switch | 1.4.6 | MIT |
| @radix-ui/react-tabs | 1.2.6 | MIT |
| @radix-ui/react-tooltip | 1.5.1 | MIT |
| @radix-ui/react-use-callback-ref | 1.1.7 | MIT |
| @radix-ui/react-use-controllable-state | 1.3.4 | MIT |
| @radix-ui/react-use-effect-event | 0.0.7 | MIT |
| @radix-ui/react-use-is-hydrated | 0.1.5 | MIT |
| @radix-ui/react-use-layout-effect | 1.1.6 | MIT |
| @radix-ui/react-use-size | 1.1.8 | MIT |
| @radix-ui/react-visually-hidden | 1.2.17 | MIT |
| @radix-ui/utils | 0.0.6 | MIT |
| @reduxjs/toolkit | 2.16.0 | MIT |
| @remix-run/route-pattern | 0.22.1 | MIT |
| @standard-schema/spec | 1.1.0 | MIT |
| @standard-schema/utils | 0.3.0 | MIT |
| @tanstack/react-virtual | 3.15.4 | MIT |
| @tanstack/virtual-core | 3.22.2 | MIT |
| @types/d3-array | 3.2.2 | MIT |
| @types/d3-color | 3.1.3 | MIT |
| @types/d3-ease | 3.0.2 | MIT |
| @types/d3-interpolate | 3.0.4 | MIT |
| @types/d3-path | 3.1.1 | MIT |
| @types/d3-scale | 4.0.9 | MIT |
| @types/d3-shape | 3.2.0 | MIT |
| @types/d3-time | 3.0.4 | MIT |
| @types/d3-timer | 3.0.2 | MIT |
| @types/debug | 4.1.13 | MIT |
| @types/estree | 1.0.11 | MIT |
| @types/estree-jsx | 1.0.5 | MIT |
| @types/hast | 3.0.5 | MIT |
| @types/mdast | 4.0.4 | MIT |
| @types/ms | 2.1.0 | MIT |
| @types/react | 19.3.4 | MIT |
| @types/react-dom | 19.3.0 | MIT |
| @types/trusted-types | 2.0.7 | MIT |
| @types/unist | 2.0.11 | MIT |
| @types/unist | 3.0.3 | MIT |
| @types/use-sync-external-store | 0.0.6 | MIT |
| @ungap/structured-clone | 1.4.0 | ISC |
| bail | 2.0.2 | MIT |
| ccount | 2.0.1 | MIT |
| character-entities | 2.0.2 | MIT |
| character-entities-html4 | 2.1.0 | MIT |
| character-entities-legacy | 3.0.0 | MIT |
| character-reference-invalid | 2.0.1 | MIT |
| chess.js | 1.4.0 | BSD-2-Clause |
| chessground | 9.2.1 | GPL-3.0-or-later |
| comma-separated-tokens | 2.0.3 | MIT |
| cookie-es | 3.1.1 | MIT |
| csstype | 3.2.4 | MIT |
| d3-array | 3.2.5 | ISC |
| d3-color | 3.1.1 | ISC |
| d3-ease | 3.0.2 | BSD-3-Clause |
| d3-format | 3.1.3 | ISC |
| d3-interpolate | 3.0.2 | ISC |
| d3-path | 3.1.1 | ISC |
| d3-scale | 4.0.3 | ISC |
| d3-shape | 3.2.1 | ISC |
| d3-time | 3.1.1 | ISC |
| d3-time-format | 4.1.1 | ISC |
| d3-timer | 3.0.2 | ISC |
| debug | 4.4.3 | MIT |
| decimal.js-light | 2.5.1 | MIT |
| decode-named-character-reference | 1.3.0 | MIT |
| dequal | 2.0.3 | MIT |
| detect-node-es | 1.1.0 | MIT |
| devlop | 1.1.0 | MIT |
| dexie | 4.4.7 | Apache-2.0 |
| dexie-react-hooks | 4.4.0 | Apache-2.0 |
| es-toolkit | 1.54.0 | MIT |
| escape-string-regexp | 5.0.0 | MIT |
| estree-util-is-identifier-name | 3.0.0 | MIT |
| eventemitter3 | 5.0.4 | MIT |
| extend | 3.0.2 | MIT |
| fflate | 0.8.4 | MIT |
| get-nonce | 1.0.1 | MIT |
| hast-util-to-jsx-runtime | 2.3.7 | MIT |
| hast-util-whitespace | 3.0.0 | MIT |
| html-url-attributes | 3.0.1 | MIT |
| immer | 11.2.15 | MIT |
| inline-style-parser | 0.2.9 | MIT |
| internmap | 2.0.3 | ISC |
| is-alphabetical | 2.0.1 | MIT |
| is-alphanumerical | 2.0.1 | MIT |
| is-decimal | 2.0.1 | MIT |
| is-hexadecimal | 2.0.1 | MIT |
| is-plain-obj | 4.1.0 | MIT |
| longest-streak | 3.1.0 | MIT |
| lucide-react | 1.94.0 | ISC |
| markdown-table | 3.1.0 | MIT |
| mdast-util-find-and-replace | 3.0.5 | MIT |
| mdast-util-from-markdown | 2.1.0 | MIT |
| mdast-util-gfm | 3.1.0 | MIT |
| mdast-util-gfm-autolink-literal | 2.1.2 | MIT |
| mdast-util-gfm-footnote | 2.1.0 | MIT |
| mdast-util-gfm-strikethrough | 2.0.1 | MIT |
| mdast-util-gfm-table | 2.0.1 | MIT |
| mdast-util-gfm-task-list-item | 2.0.1 | MIT |
| mdast-util-mdx-expression | 2.0.1 | MIT |
| mdast-util-mdx-jsx | 3.2.2 | MIT |
| mdast-util-mdxjs-esm | 2.0.1 | MIT |
| mdast-util-phrasing | 4.1.0 | MIT |
| mdast-util-to-hast | 13.2.2 | MIT |
| mdast-util-to-markdown | 2.2.6 | MIT |
| mdast-util-to-string | 4.0.0 | MIT |
| micromark | 4.0.3 | MIT |
| micromark-core-commonmark | 2.0.4 | MIT |
| micromark-extension-gfm | 3.0.0 | MIT |
| micromark-extension-gfm-autolink-literal | 2.1.0 | MIT |
| micromark-extension-gfm-footnote | 2.1.0 | MIT |
| micromark-extension-gfm-strikethrough | 2.1.0 | MIT |
| micromark-extension-gfm-table | 2.1.2 | MIT |
| micromark-extension-gfm-tagfilter | 2.0.0 | MIT |
| micromark-extension-gfm-task-list-item | 2.1.0 | MIT |
| micromark-factory-destination | 2.0.1 | MIT |
| micromark-factory-label | 2.0.1 | MIT |
| micromark-factory-space | 2.1.0 | MIT |
| micromark-factory-title | 2.0.1 | MIT |
| micromark-factory-whitespace | 2.0.1 | MIT |
| micromark-util-character | 2.1.1 | MIT |
| micromark-util-chunked | 2.0.1 | MIT |
| micromark-util-classify-character | 2.0.1 | MIT |
| micromark-util-combine-extensions | 2.0.1 | MIT |
| micromark-util-decode-numeric-character-reference | 2.0.2 | MIT |
| micromark-util-decode-string | 2.0.1 | MIT |
| micromark-util-edit-map | 1.0.0 | MIT |
| micromark-util-encode | 2.0.1 | MIT |
| micromark-util-html-tag-name | 2.0.1 | MIT |
| micromark-util-normalize-identifier | 2.0.1 | MIT |
| micromark-util-resolve-all | 2.0.1 | MIT |
| micromark-util-sanitize-uri | 2.0.1 | MIT |
| micromark-util-subtokenize | 2.1.0 | MIT |
| micromark-util-symbol | 2.0.1 | MIT |
| micromark-util-types | 2.0.3 | MIT |
| ms | 2.1.3 | MIT |
| parse-entities | 4.0.2 | MIT |
| property-information | 7.2.0 | MIT |
| react | 19.3.1 | MIT |
| react-dom | 19.3.1 | MIT |
| react-is | 19.3.1 | MIT |
| react-markdown | 10.1.0 | MIT |
| react-redux | 9.3.1 | MIT |
| react-remove-scroll | 2.7.2 | MIT |
| react-remove-scroll-bar | 2.3.9 | MIT |
| react-router | 8.5.5 | MIT |
| react-style-singleton | 2.2.3 | MIT |
| recharts | 3.11.3 | MIT |
| redux | 5.0.1 | MIT |
| redux-thunk | 3.1.0 | MIT |
| remark-gfm | 4.0.1 | MIT |
| remark-parse | 11.0.0 | MIT |
| remark-rehype | 11.1.2 | MIT |
| remark-stringify | 11.0.0 | MIT |
| reselect | 5.2.0 | MIT |
| scheduler | 0.28.0 | MIT |
| space-separated-tokens | 2.0.2 | MIT |
| stringify-entities | 4.0.5 | MIT |
| style-to-object | 2.0.2 | MIT |
| tiny-invariant | 1.3.3 | MIT |
| trim-lines | 3.0.1 | MIT |
| trough | 2.2.0 | MIT |
| tslib | 2.9.1 | 0BSD |
| unified | 11.0.5 | MIT |
| unist-util-is | 6.0.1 | MIT |
| unist-util-position | 5.0.0 | MIT |
| unist-util-stringify-position | 4.0.0 | MIT |
| unist-util-visit | 5.2.0 | MIT |
| unist-util-visit-parents | 6.1.0 | MIT |
| use-callback-ref | 1.3.3 | MIT |
| use-sidecar | 1.1.3 | MIT |
| use-sync-external-store | 1.7.0 | MIT |
| vfile | 6.0.3 | MIT |
| vfile-message | 4.0.4 | MIT |
| victory-vendor | 38.2.1 | MIT AND ISC AND BSD-3-Clause |
| workbox-core | 7.4.1 | MIT |
| workbox-window | 7.4.1 | MIT |
| zod | 4.6.7 | MIT |
| zustand | 5.1.0 | MIT |
| zwitch | 2.0.4 | MIT |
