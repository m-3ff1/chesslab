// Generates deterministic large fixtures for performance measurement.
//   node scripts/gen-perf-data.mjs <outDir>
import { writeFileSync, mkdirSync } from 'node:fs';
import { Chess } from 'chess.js';
const out = process.argv[2] ?? 'perf-data';
mkdirSync(out, { recursive: true });
let seed = 12345;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const names = ['Ada', 'Ben', 'Cleo', 'Dan', 'Eve', 'Finn', 'Gus', 'Hana', 'me_player'];
const parts = [];
for (let i = 0; i < 10000; i++) {
  const c = new Chess();
  const plies = 40 + Math.floor(rnd() * 80);
  for (let p = 0; p < plies && !c.isGameOver(); p++) {
    const ms = c.moves();
    c.move(ms[Math.floor(rnd() * ms.length)]);
  }
  const res = c.isCheckmate() ? (c.turn() === 'w' ? '0-1' : '1-0') : ['1-0', '0-1', '1/2-1/2'][Math.floor(rnd() * 3)];
  const w = names[Math.floor(rnd() * names.length)];
  let b = names[Math.floor(rnd() * names.length)];
  if (b === w) b = 'Zed';
  const d = new Date(Date.UTC(2020, 0, 1) + Math.floor(rnd() * 2000) * 86400000).toISOString().slice(0, 10).replace(/-/g, '.');
  c.header('Event', 'Perf fixture', 'Site', '-', 'Date', d, 'Round', String(i), 'White', w, 'Black', b, 'Result', res, 'WhiteElo', String(1200 + Math.floor(rnd() * 1000)), 'BlackElo', String(1200 + Math.floor(rnd() * 1000)), 'TimeControl', ['180+2', '600+0', '60+0', '1800+0'][i % 4]);
  parts.push(c.pgn().replace(/ \*$|\s*$/, ` ${res}`));
}
writeFileSync(`${out}/games-10k.pgn`, parts.join('\n\n') + '\n');

// One heavily annotated game: a main line with a variation and comment at every ply.
const main = new Chess();
let pgn = '[Event "Annotated fixture"]\n[Result "*"]\n\n';
for (let p = 0; p < 120 && !main.isGameOver(); p++) {
  const ms = main.moves();
  const mv = ms[Math.floor(rnd() * ms.length)];
  const alt = ms.find((x) => x !== mv);
  const num = main.turn() === 'w' ? `${main.moveNumber()}. ` : `${main.moveNumber()}... `;
  pgn += `${num}${mv} { A comment explaining the idea behind ${mv}, written long enough to look like a real annotation. [%cal Ge2e4] } `;
  if (alt) {
    const v = new Chess(main.fen());
    v.move(alt);
    const v2 = v.moves();
    pgn += `(${num}${alt} ${v2.length ? v2[0] : ''} { sideline } ) `;
  }
  main.move(mv);
}
writeFileSync(`${out}/annotated.pgn`, pgn + '*\n');
console.log('fixtures written to', out);
