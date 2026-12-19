// Builds public/data/openings.json from the lichess-org/chess-openings TSV
// files (CC0-1.0) in data/raw. Each entry stores ECO, name, the move line in
// UCI, and the identity of the final position. "book" holds hashes of every
// position reached along any named line, used to label book moves.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function cyrb53(str, seed = 0) {
  let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}
const key = (fen) => fen.split(' ').slice(0, 4).join(' ');

const entries = [];
const book = new Set();
const cont = new Map(); // position hash -> Map(uci -> number of named lines continuing with it)
let skipped = 0;
for (const f of ['a', 'b', 'c', 'd', 'e']) {
  const lines = readFileSync(join(root, 'data', 'raw', `${f}.tsv`), 'utf8').split('\n').slice(1);
  for (const line of lines) {
    if (!line.trim()) continue;
    const [eco, name, pgn] = line.split('\t');
    const c = new Chess();
    const ucis = [];
    let ok = true;
    for (const tok of pgn.split(/\s+/)) {
      if (/^\d+\.+$/.test(tok) || tok === '') continue;
      try {
        const before = cyrb53(key(c.fen())).toString(36);
        const m = c.move(tok);
        const u = m.from + m.to + (m.promotion ?? '');
        if (!cont.has(before)) cont.set(before, new Map());
        cont.get(before).set(u, (cont.get(before).get(u) ?? 0) + 1);
        ucis.push(m.from + m.to + (m.promotion ?? ''));
        book.add(cyrb53(key(c.fen())).toString(36));
      } catch {
        ok = false;
        break;
      }
    }
    if (!ok) { skipped++; continue; }
    entries.push([eco, name, ucis.join(' '), key(c.fen())]);
  }
}
mkdirSync(join(root, 'public', 'data'), { recursive: true });
const out = {
  version: 1,
  source: 'lichess-org/chess-openings',
  license: 'CC0-1.0',
  url: 'https://github.com/lichess-org/chess-openings',
  entries,
  book: [...book].sort(),
  // Continuations of named lines from each book position: hash -> [[uci, lines], ...]
  next: Object.fromEntries([...cont].map(([h, m]) => [h, [...m].sort((a, b) => b[1] - a[1])])),
};
writeFileSync(join(root, 'public', 'data', 'openings.json'), JSON.stringify(out));
console.log(`openings: ${entries.length} named lines, ${book.size} book positions, ${skipped} skipped`);
