# Deploying ChessLab to GitHub Pages

1. Push the repository to GitHub.
2. In *Settings → Pages*, set *Source* to **GitHub Actions**.
3. Push to `main`. `.github/workflows/deploy.yml` installs dependencies, runs
   the unit tests, builds and publishes `dist/`.

The build uses relative URLs and hash routing, so it works unchanged:

* at a user or organisation site root (`https://you.github.io/`), and
* at a project subpath (`https://you.github.io/chesslab/`).

No `base` configuration is needed for either. Both layouts are tested by
`pnpm e2e` (subpath) and `E2E_BASE=/ pnpm e2e` (root).

## Size

A production build is about 16 MB including source maps (the deploy workflow
deletes them), well under GitHub Pages' 1 GB site limit; no single file
exceeds 2 MB. The full-strength 99 MB Stockfish network is deliberately not
shipped.

## Before publishing a fork

* Set `repositoryUrl`, `issuesUrl` and any real donation links in
  `src/config/project.ts`, and mirror the donation accounts in
  `.github/FUNDING.yml`. Empty values show nothing.
* Replace the README screenshots if you change the design.

## Self-hosting with multi-threaded Stockfish

If you serve the build yourself with
`Cross-Origin-Opener-Policy: same-origin` and
`Cross-Origin-Embedder-Policy: require-corp`, the page becomes cross-origin
isolated and Settings → Engine lets you choose more than one thread. GitHub
Pages cannot send these headers.
