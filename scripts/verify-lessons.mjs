// Checks every Academy position: FENs are legal, every accepted answer is
// legal, and Stockfish (depth 18) agrees each accepted answer is within 10%
// expected score of its own best move (or mates).
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { Chess } from 'chess.js';
const require = createRequire(import.meta.url);
const src = readFileSync(new URL('../src/content/lessons.ts', import.meta.url), 'utf8');
const fens = [...src.matchAll(/fen: '([^']+)'/g)].map((m) => m[1]);
const moves = [...src.matchAll(/type: 'move', fen: '([^']+)', prompt: '[^']*', answers: \[([^\]]+)\]/g)].map((m) => ({ fen: m[1], answers: [...m[2].matchAll(/'([a-h1-8qrbn]+)'/g)].map((x) => x[1]) }));
let failed = 0;
for (const f of fens) { try { new Chess(f); } catch (e) { console.log('BAD FEN', f, e.message); failed++; } }
const listeners = new Set();
const sf = require('stockfish')('lite-single', (l) => { for (const f of listeners) f(l); });
const wait = (p) => new Promise((r) => { const f = (l) => { if (p(l)) { listeners.delete(f); r(l); } }; listeners.add(f); });
let p = wait((l) => l === 'uciok'); sf.processCommand('uci'); await p;
const evalFen = async (fen) => { let last = null; const f = (l) => { const m = /score (cp|mate) (-?\d+)/.exec(l); if (m) last = { kind: m[1], v: +m[2] }; }; listeners.add(f); const d = wait((l) => l.startsWith('bestmove')); sf.processCommand(`position fen ${fen}`); sf.processCommand('go depth 18'); const bm = await d; listeners.delete(f); return { best: bm.split(' ')[1], score: last }; };
const win = (s) => (s.kind === 'mate' ? (s.v > 0 ? 100 : 0) : 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * s.v)) - 1));
for (const m of moves) {
  const top = await evalFen(m.fen);
  for (const a of m.answers) {
    const c = new Chess(m.fen);
    let mv;
    try { mv = c.move({ from: a.slice(0, 2), to: a.slice(2, 4), promotion: a[4] }); } catch { console.log('ILLEGAL', a, m.fen); failed++; continue; }
    if (c.isCheckmate()) { console.log('ok   mate', mv.san); continue; }
    const after = await evalFen(c.fen());
    const loss = win(top.score) - (100 - win(after.score));
    const ok = loss <= 10;
    if (!ok) failed++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${mv.san.padEnd(6)} loss ${loss.toFixed(1)}%  engine best ${top.best}`);
  }
}
sf.terminate?.();
console.log(`${fens.length} FENs, ${moves.length} move checks, ${failed} failures`);
process.exit(failed ? 1 : 0);
