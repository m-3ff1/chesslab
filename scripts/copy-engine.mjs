// Copies the single-threaded and multi-threaded "lite" Stockfish WASM builds
// from node_modules into public/engine so Vite serves them as static assets.
// The full 99 MB networks are deliberately not copied (GitHub Pages limits).
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'node_modules', 'stockfish', 'bin');
const dest = join(root, 'public', 'engine');
const files = [
  'stockfish-19-lite-single.js',
  'stockfish-19-lite-single.wasm',
  'stockfish-19-lite.js',
  'stockfish-19-lite.wasm',
];

if (!existsSync(src)) {
  console.warn('[copy-engine] stockfish package not installed yet; skipping');
  process.exit(0);
}
mkdirSync(dest, { recursive: true });
for (const f of files) copyFileSync(join(src, f), join(dest, f));
copyFileSync(join(root, 'node_modules', 'stockfish', 'Copying.txt'), join(dest, 'COPYING.txt'));
console.log(`[copy-engine] copied ${files.length} engine files to public/engine`);
