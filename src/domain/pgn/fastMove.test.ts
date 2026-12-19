import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { playSan } from './fastMove';

describe('fast SAN resolution', () => {
  it('matches the public chess.js API move for move over random games', () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let g = 0; g < 200; g++) {
      const ref = new Chess();
      const fast = new Chess();
      for (let p = 0; p < 150 && !ref.isGameOver(); p++) {
        const ms = ref.moves();
        const san = ms[Math.floor(rnd() * ms.length)]!;
        const m = ref.move(san);
        const r = playSan(fast, san);
        expect(r).toEqual({ san: m.san, uci: `${m.from}${m.to}${m.promotion ?? ''}` });
        expect(fast.fen()).toBe(ref.fen());
      }
    }
  });
  it('handles sloppy input through the fallback and rejects illegal moves', () => {
    const c = new Chess();
    expect(playSan(c, 'e4!')).toEqual({ san: 'e4', uci: 'e2e4' });
    expect(playSan(c, 'Ke3')).toBeNull();
    const d = new Chess('r3k3/8/8/8/8/8/8/R3K2R w KQq - 0 1');
    expect(playSan(d, 'O-O')?.uci).toBe('e1g1');
    const e = new Chess('4k3/1P6/8/8/8/8/8/4K3 w - - 0 1');
    expect(playSan(e, 'b8=Q+')?.san).toBe('b8=Q+');
    expect(playSan(new Chess('4k3/1P6/8/8/8/8/8/4K3 w - - 0 1'), 'b8N')?.uci).toBe('b7b8n');
    // Over-disambiguated SAN still resolves.
    expect(playSan(new Chess(), 'Ng1f3')?.san).toBe('Nf3');
  });
});
