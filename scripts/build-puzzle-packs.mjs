// Reproducible puzzle-pack pipeline.
//
//   node scripts/build-puzzle-packs.mjs [--input path] [--format lichess|seed]
//        [--per-band N] [--verify] [--depth D]
//
// Input formats
//   lichess  Official dump from https://database.lichess.org/#puzzles (CC0),
//            decompressed: PuzzleId,FEN,Moves,Rating,RatingDeviation,
//            Popularity,NbPlays,Themes,GameUrl,OpeningTags[,DailyDate].
//            FEN is the position before the opponent's move; Moves[0] is
//            that move and the rest is the solution.
//   seed     data/raw/seed-puzzles.tsv: 1,200 Lichess puzzles (CC0) as
//            extracted by the Chess37 project (MIT): id, theme, rating,
//            FEN after the opponent's move, solution UCI, solution SAN, flag.
//
// Output: public/puzzles/manifest.json and pack-<band>.json files, each
// stratified by rating band and theme so that no single pack is large.
// Every puzzle is replayed with chess.js; with --verify, Stockfish (lite,
// single-threaded) must agree that the first solution move keeps the
// position at least as good as its own best move within a small tolerance.
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { Chess } from 'chess.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : dflt;
};
const flag = (name) => args.includes(`--${name}`);
const format = opt('format', 'seed');
const input = opt('input', join(root, 'data', 'raw', 'seed-puzzles.tsv'));
const perBand = Number(opt('per-band', '2000'));
const verify = flag('verify');
const depth = Number(opt('depth', '12'));

const BANDS = [
  { id: 'b0', min: 0, max: 1199, label: 'Under 1200' },
  { id: 'b1', min: 1200, max: 1599, label: '1200–1599' },
  { id: 'b2', min: 1600, max: 1999, label: '1600–1999' },
  { id: 'b3', min: 2000, max: 9999, label: '2000+' },
];

function readRows() {
  const text = readFileSync(input, 'utf8');
  const lines = text.split('\n').filter((l) => l.trim());
  const out = [];
  for (const line of lines) {
    if (format === 'lichess') {
      if (line.startsWith('PuzzleId')) continue;
      const [id, fen, moves, rating, rd, popularity, plays, themes, url, opening] = line.split(',');
      const ms = moves.split(' ');
      const c = new Chess(fen);
      let setup;
      try { setup = c.move({ from: ms[0].slice(0, 2), to: ms[0].slice(2, 4), promotion: ms[0][4] }); } catch { continue; }
      out.push({ id, fen: c.fen(), lastMove: ms[0], solution: ms.slice(1), rating: +rating, rd: +rd, popularity: +popularity, plays: +plays,
        themes: themes.split(' ').filter(Boolean), url, opening: (opening ?? '').split(' ').filter(Boolean) });
      void setup;
    } else {
      const [id, theme, rating, fen, uci] = line.split('\t');
      out.push({ id, fen, lastMove: null, solution: uci.split(' '), rating: +rating, rd: null, popularity: null, plays: null,
        themes: [theme], url: `https://lichess.org/training/${id}`, opening: [] });
    }
  }
  return out;
}

function replay(p) {
  const c = new Chess(p.fen);
  for (const u of p.solution) {
    try { c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); } catch { return { ok: false }; }
  }
  return { ok: true, mate: c.isCheckmate() };
}

let engine = null;
function startEngine() {
  const require = createRequire(import.meta.url);
  const listeners = new Set();
  const sf = require('stockfish')('lite-single', (line) => { for (const l of listeners) l(line); });
  const send = (cmd) => sf.processCommand(cmd);
  const waitFor = (pred) => new Promise((res) => {
    const l = (line) => { if (pred(line)) { listeners.delete(l); res(line); } };
    listeners.add(l);
  });
  return { send, waitFor, listeners, terminate: () => sf.terminate() };
}

async function evaluate(fen) {
  let last = null;
  const l = (line) => {
    const m = /score (cp|mate) (-?\d+)/.exec(line);
    if (m && line.includes(' pv ')) last = { kind: m[1], v: +m[2] };
  };
  engine.listeners.add(l);
  // Register the waiter before sending: the engine may answer synchronously.
  const done = engine.waitFor((line) => line.startsWith('bestmove'));
  engine.send(`position fen ${fen}`);
  engine.send(`go depth ${depth}`);
  const bm = await done;
  engine.listeners.delete(l);
  return { best: bm.split(' ')[1], score: last };
}
const winPct = (s) => (s.kind === 'mate' ? (s.v > 0 ? 100 : 0) : 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * s.v)) - 1));

async function verifyPuzzle(p) {
  const top = await evaluate(p.fen);
  if (!top.score) return { ok: false, why: 'no-eval' };
  if (top.best === p.solution[0]) return { ok: true, why: 'engine-best' };
  const c = new Chess(p.fen);
  c.move({ from: p.solution[0].slice(0, 2), to: p.solution[0].slice(2, 4), promotion: p.solution[0][4] });
  if (c.isCheckmate()) return { ok: true, why: 'mate' };
  const after = await evaluate(c.fen());
  if (!after.score) return { ok: false, why: 'no-eval' };
  // after.score is from the opponent's perspective.
  const lossPct = winPct(top.score) - (100 - winPct(after.score));
  return lossPct <= 8 ? { ok: true, why: 'within-tolerance' } : { ok: false, why: `loss ${lossPct.toFixed(1)}%` };
}

const rows = readRows();
const valid = [];
const rejected = [];
const seen = new Set();
if (verify) {
  engine = startEngine();
  const uciok = engine.waitFor((l) => l === 'uciok');
  engine.send('uci');
  await uciok;
  const ready = engine.waitFor((l) => l === 'readyok');
  engine.send('isready');
  await ready;
}
let n = 0;
for (const p of rows) {
  n++;
  if (seen.has(p.id)) { rejected.push({ id: p.id, why: 'duplicate' }); continue; }
  seen.add(p.id);
  const r = replay(p);
  if (!r.ok) { rejected.push({ id: p.id, why: 'illegal-line' }); continue; }
  if (r.mate && !p.themes.some((t) => t.startsWith('mate'))) p.themes.push('mate');
  if (verify) {
    const v = await verifyPuzzle(p);
    if (!v.ok) { rejected.push({ id: p.id, why: v.why }); continue; }
    p.verified = v.why;
    if (n % 100 === 0) console.log(`verified ${n}/${rows.length}`);
  }
  valid.push(p);
}
engine?.terminate();

const outDir = join(root, 'public', 'puzzles');
if (existsSync(outDir)) rmSync(outDir, { recursive: true });
mkdirSync(outDir, { recursive: true });
const manifest = {
  version: 1,
  generated: new Date().toISOString().slice(0, 10),
  source: format === 'lichess' ? 'Lichess puzzle database (CC0)' : 'Lichess puzzle database (CC0), 1,200-puzzle subset extracted by the Chess37 project (MIT)',
  sourceUrl: 'https://database.lichess.org/#puzzles',
  ratingNote: format === 'lichess'
    ? 'Ratings are the Lichess puzzle ratings at export time.'
    : 'Ratings are the difficulty values recorded in the seed subset, derived from Lichess puzzle ratings.',
  verification: verify ? `Stockfish 19 lite, depth ${depth}; first move must be best or lose at most 8% expected score.` : 'Legality replay only.',
  total: valid.length,
  rejected: rejected.length,
  packs: [],
};
for (const band of BANDS) {
  const inBand = valid.filter((p) => p.rating >= band.min && p.rating <= band.max);
  // Stratify by primary theme: round-robin over themes so a truncated pack stays varied.
  const byTheme = new Map();
  for (const p of inBand.sort((a, b) => a.id.localeCompare(b.id))) {
    const t = p.themes[0] ?? 'other';
    if (!byTheme.has(t)) byTheme.set(t, []);
    byTheme.get(t).push(p);
  }
  const picked = [];
  const queues = [...byTheme.values()];
  while (picked.length < perBand && queues.some((q) => q.length)) for (const q of queues) if (q.length && picked.length < perBand) picked.push(q.shift());
  if (picked.length === 0) continue;
  const compact = picked.map((p) => [p.id, p.fen, p.lastMove ?? '', p.solution.join(' '), Math.round(p.rating), p.rd ?? 0, p.themes.join(' '), p.opening.join(' ')]);
  const file = `pack-${band.id}.json`;
  writeFileSync(join(outDir, file), JSON.stringify({ band: band.id, fields: ['id', 'fen', 'lastMove', 'solution', 'rating', 'rd', 'themes', 'opening'], puzzles: compact }));
  const themes = {};
  for (const p of picked) for (const t of p.themes) themes[t] = (themes[t] ?? 0) + 1;
  manifest.packs.push({ id: band.id, file, label: band.label, min: band.min, max: band.max, count: picked.length, themes });
}
writeFileSync(join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 1));
writeFileSync(join(root, 'data', 'puzzle-build-report.json'), JSON.stringify({ input: input.replace(root + '/', ''), format, verified: verify, valid: valid.length, rejected }, null, 1));
console.log(`puzzles: ${valid.length} valid, ${rejected.length} rejected → ${manifest.packs.map((p) => `${p.id}:${p.count}`).join(' ')}`);
