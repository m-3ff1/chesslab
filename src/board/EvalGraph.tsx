import { whiteWinPercent, type Score, formatScore } from '@/domain/eval/score';

export interface EvalPoint {
  ply: number;
  score: Score | null;
  tone?: 'inaccuracy' | 'mistake' | 'blunder' | null;
}

/**
 * Expected-score graph (White's perspective, 0–100%). Missing evaluations
 * are drawn as gaps, never as zero.
 */
export function EvalGraph({ points, current, onSelect, height = 88 }: { points: EvalPoint[]; current?: number; onSelect?: (ply: number) => void; height?: number }) {
  const W = 600;
  const H = height;
  const n = Math.max(1, points.length - 1);
  const x = (i: number) => (i / n) * W;
  const y = (s: Score) => H - (whiteWinPercent(s) / 100) * H;
  const segs: string[] = [];
  let seg = '';
  points.forEach((p, i) => {
    if (!p.score) {
      if (seg) segs.push(seg);
      seg = '';
      return;
    }
    seg += `${seg ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.score).toFixed(1)}`;
  });
  if (seg) segs.push(seg);
  const area = points.every((p) => p.score) && points.length > 1 ? `M0,${H} ${points.map((p, i) => `L${x(i).toFixed(1)},${y(p.score!).toFixed(1)}`).join(' ')} L${W},${H} Z` : null;
  const colors = { inaccuracy: 'var(--inaccuracy)', mistake: 'var(--mistake)', blunder: 'var(--blunder)' };
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      className="block w-full cursor-pointer"
      style={{ height }}
      role="img"
      aria-label="Evaluation graph"
      onClick={(e) => {
        if (!onSelect) return;
        const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
        const i = Math.round(((e.clientX - r.left) / r.width) * n);
        onSelect(points[Math.max(0, Math.min(points.length - 1, i))]!.ply);
      }}
    >
      <rect width={W} height={H} fill="var(--eval-black)" opacity="0.9" />
      {area && <path d={area} fill="var(--eval-white)" />}
      {!area && segs.map((d, i) => <path key={i} d={d} stroke="var(--eval-white)" strokeWidth="2" fill="none" vectorEffect="non-scaling-stroke" />)}
      <line x1="0" x2={W} y1={H / 2} y2={H / 2} stroke="var(--rule-strong)" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
      {points.map((p, i) => (p.tone && p.score ? <circle key={i} cx={x(i)} cy={y(p.score)} r="3.5" fill={colors[p.tone]} vectorEffect="non-scaling-stroke" /> : null))}
      {current !== undefined && points.length > 1 && (
        <line x1={x(points.findIndex((p) => p.ply === current))} x2={x(points.findIndex((p) => p.ply === current))} y1="0" y2={H} stroke="var(--accent)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      )}
      <title>{points.filter((p) => p.score).map((p) => `${p.ply}: ${formatScore(p.score)}`).slice(0, 1).join('')}</title>
    </svg>
  );
}
