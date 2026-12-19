import { useState } from 'react';
import { Eraser, RotateCcw, Trash2 } from 'lucide-react';
import { START_FEN, validateFen } from '@/domain/chess/position';
import { usePrefs } from '@/state/prefs';
import { pieceUrl, boardImage, themeById } from './themes';
import { Button, Input, Select, cx } from '@/ui/primitives';

const FILES = 'abcdefgh';
type Cell = string | null; // FEN letter

function parsePlacement(fen: string): Cell[][] {
  const rows = (fen.split(' ')[0] ?? '').split('/');
  return rows.map((r) => {
    const out: Cell[] = [];
    for (const ch of r) {
      if (/\d/.test(ch)) for (let i = 0; i < Number(ch); i++) out.push(null);
      else out.push(ch);
    }
    while (out.length < 8) out.push(null);
    return out.slice(0, 8);
  });
}

function toPlacement(b: Cell[][]): string {
  return b
    .map((row) => {
      let s = '';
      let empty = 0;
      for (const c of row) {
        if (!c) empty++;
        else {
          if (empty) s += empty;
          empty = 0;
          s += c;
        }
      }
      return s + (empty ? empty : '');
    })
    .join('/');
}

/** Click-to-place position setup. Produces a validated FEN. */
export function PositionEditor({ initialFen, onDone, onCancel }: { initialFen: string; onDone: (fen: string) => void; onCancel: () => void }) {
  const prefs = usePrefs((s) => s.prefs);
  const [board, setBoard] = useState<Cell[][]>(() => parsePlacement(initialFen));
  const parts = initialFen.split(' ');
  const [turn, setTurn] = useState(parts[1] === 'b' ? 'b' : 'w');
  const [castling, setCastling] = useState(parts[2] ?? '-');
  const [brush, setBrush] = useState<string | 'erase'>('P');
  const [fenText, setFenText] = useState('');
  const fen = `${toPlacement(board)} ${turn} ${castling || '-'} - 0 1`;
  const check = validateFen(fen);

  const palette = ['K', 'Q', 'R', 'B', 'N', 'P', 'k', 'q', 'r', 'b', 'n', 'p'];
  const theme = themeById(prefs.boardTheme);

  return (
    <div className="flex flex-col gap-4 md:flex-row">
      <div className="w-full max-w-[360px]">
        <div className="relative grid aspect-square grid-cols-8 grid-rows-8 border border-rule-strong" style={{ backgroundImage: boardImage(theme), backgroundSize: 'cover' }}>
          {board.map((row, r) =>
            row.map((cell, f) => (
              <button
                key={`${r}${f}`}
                type="button"
                aria-label={`${FILES[f]}${8 - r}${cell ? `, ${cell}` : ''}`}
                className="relative hover:bg-accent/20"
                onClick={() => {
                  const next = board.map((x) => [...x]);
                  next[r]![f] = brush === 'erase' || next[r]![f] === brush ? null : brush;
                  setBoard(next);
                }}
              >
                {cell && <img src={pieceUrl(prefs.pieceSet, cell === cell.toUpperCase() ? 'w' : 'b', cell.toLowerCase())} alt="" className="pointer-events-none absolute inset-0 h-full w-full" />}
              </button>
            )),
          )}
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div>
          <div className="mb-1 text-xs text-ink-2">Piece to place</div>
          <div className="grid grid-cols-6 gap-1">
            {palette.map((p) => (
              <button key={p} type="button" aria-pressed={brush === p} onClick={() => setBrush(p)} className={cx('aspect-square rounded-sm border', brush === p ? 'border-accent bg-accent-soft' : 'border-rule hover:bg-surface-2')}>
                <img src={pieceUrl(prefs.pieceSet, p === p.toUpperCase() ? 'w' : 'b', p.toLowerCase())} alt={p} className="h-full w-full" />
              </button>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="sm" icon={<Eraser className="h-3.5 w-3.5" />} variant={brush === 'erase' ? 'primary' : 'secondary'} onClick={() => setBrush('erase')}>Erase</Button>
            <Button size="sm" icon={<RotateCcw className="h-3.5 w-3.5" />} onClick={() => { setBoard(parsePlacement(START_FEN)); setCastling('KQkq'); setTurn('w'); }}>Start position</Button>
            <Button size="sm" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => { setBoard(parsePlacement('8/8/8/8/8/8/8/8')); setCastling('-'); }}>Clear</Button>
          </div>
        </div>
        <div className="flex flex-wrap gap-3">
          <label className="flex items-center gap-2 text-sm">
            Side to move
            <Select value={turn} onChange={(e) => setTurn(e.target.value)}>
              <option value="w">White</option>
              <option value="b">Black</option>
            </Select>
          </label>
          <label className="flex items-center gap-2 text-sm">
            Castling
            <Input className="w-20" value={castling} onChange={(e) => setCastling(e.target.value.replace(/[^KQkq-]/g, '').slice(0, 4))} />
          </label>
        </div>
        <div className="flex gap-2">
          <Input placeholder="Paste a FEN" value={fenText} onChange={(e) => setFenText(e.target.value)} />
          <Button
            onClick={() => {
              const v = validateFen(fenText);
              if (v.valid) {
                const p = v.fen.split(' ');
                setBoard(parsePlacement(v.fen));
                setTurn(p[1] === 'b' ? 'b' : 'w');
                setCastling(p[2] ?? '-');
              }
            }}
          >
            Load
          </Button>
        </div>
        <p className={cx('text-xs break-all', check.valid ? 'text-ink-3' : 'text-blunder')}>{check.valid ? check.fen : check.error}</p>
        <div className="mt-auto flex justify-end gap-2">
          <Button variant="ghost" onClick={onCancel}>Cancel</Button>
          <Button variant="primary" disabled={!check.valid} onClick={() => check.valid && onDone(check.fen)}>Use position</Button>
        </div>
      </div>
    </div>
  );
}
