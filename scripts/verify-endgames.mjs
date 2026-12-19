// Verifies each endgame drill's stated goal with Stockfish (lite, depth 24):
// wins must evaluate as decisive for the side to achieve it, draws near 0.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { Chess } from 'chess.js';
const require = createRequire(import.meta.url);
const src = readFileSync(new URL('../src/content/endgames.ts', import.meta.url), 'utf8');
const drills = [...src.matchAll(/id: '([^']+)'[\s\S]*?fen: '([^']+)'[\s\S]*?side: '([wb])'[\s\S]*?goal: '(win|draw)'([\s\S]*?)moveLimit/g)].map((m) => ({ id: m[1], fen: m[2], side: m[3], goal: m[4], demo: [...m[5].matchAll(/uci: '([a-h1-8qrbn]+)'/g)].map((x) => x[1]) }));
const listeners = new Set();
const sf = require('stockfish')('lite-single', (l) => { for (const f of listeners) f(l); });
const wait = (p) => new Promise((r) => { const f = (l) => { if (p(l)) { listeners.delete(f); r(l); } }; listeners.add(f); });
const send = (c) => sf.processCommand(c);
let p = wait((l) => l === 'uciok'); send('uci'); await p;
p = wait((l) => l === 'readyok'); send('isready'); await p;
let failed = 0;
for (const d of drills) {
  const c = new Chess(d.fen);
  for (const u of d.demo) c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
  let last = null;
  const f = (l) => { const m = /score (cp|mate) (-?\d+)/.exec(l); if (m) last = { kind: m[1], v: +m[2] }; };
  listeners.add(f);
  const done = wait((l) => l.startsWith('bestmove'));
  send(`position fen ${d.fen}`); send('go depth 24'); await done;
  listeners.delete(f);
  const stm = d.fen.split(' ')[1];
  const forSide = last.kind === 'mate' ? (last.v > 0 === (stm === d.side) ? 10000 : -10000) : (stm === d.side ? last.v : -last.v);
  const ok = d.goal === 'win' ? forSide >= 400 : Math.abs(forSide) <= 80;
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${d.id.padEnd(24)} goal=${d.goal} eval(for user)=${forSide} demo=${d.demo.length} moves legal`);
}
sf.terminate?.();
process.exit(failed ? 1 : 0);
