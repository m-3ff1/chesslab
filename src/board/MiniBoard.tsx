import { usePrefs } from '@/state/prefs';
import { themeById, pieceUrl } from './themes';
import { validateFen } from '@/domain/chess/position';

/** Static diagram for notes, lists and previews. No interaction, no chessground. */
export function MiniBoard({ fen, size = 180, orientation = 'white', caption }: { fen: string; size?: number; orientation?: 'white' | 'black'; caption?: string }) {
  const prefs = usePrefs((s) => s.prefs);
  const theme = themeById(prefs.boardTheme);
  const v = validateFen(fen);
  if (!v.valid) return <span className="text-xs text-blunder">Invalid diagram: {v.error}</span>;
  const rows = v.fen.split(' ')[0]!.split('/');
  const cells: { x: number; y: number; p: string }[] = [];
  rows.forEach((r, y) => {
    let x = 0;
    for (const ch of r) {
      if (/\d/.test(ch)) x += Number(ch);
      else {
        cells.push({ x, y, p: ch });
        x++;
      }
    }
  });
  const flip = orientation === 'black';
  return (
    <figure className="inline-block align-top">
      <svg viewBox="0 0 8 8" width={size} height={size} role="img" aria-label={caption ?? `Diagram: ${v.fen}`} className="block border border-rule-strong">
        {Array.from({ length: 64 }, (_, i) => {
          const x = i % 8;
          const y = Math.floor(i / 8);
          return <rect key={i} x={x} y={y} width="1" height="1" fill={(x + y) % 2 ? theme.dark : theme.light} />;
        })}
        {cells.map((c, i) => (
          <image key={i} href={pieceUrl(prefs.pieceSet, c.p === c.p.toUpperCase() ? 'w' : 'b', c.p.toLowerCase())} x={flip ? 7 - c.x : c.x} y={flip ? 7 - c.y : c.y} width="1" height="1" />
        ))}
      </svg>
      {caption && <figcaption className="mt-1 text-xs text-ink-3">{caption}</figcaption>}
    </figure>
  );
}
