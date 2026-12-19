import { db } from '@/data/db';
import type { GameRecord } from '@/data/models';
import { addResult, emptyWdl, dateNumToMonth, monthKey, median, mean, halfTrend, weeklyActivity, type Wdl, type Trend } from '@/domain/stats/aggregate';
import { streakFromDays } from '@/domain/daily/seed';
import { localDay } from './imports';

export interface PerfFilter {
  speed: '' | GameRecord['speed'];
  months: number | null;
}

export interface PerformanceData {
  games: number;
  overall: Wdl;
  byColor: Record<'w' | 'b', Wdl>;
  bySpeed: { speed: string; wdl: Wdl }[];
  byOpening: { name: string; eco: string; wdl: Wdl; accuracy: number | null; accN: number }[];
  accuracyByMonth: { month: string; accuracy: number; n: number }[];
  accuracyTrend: Trend;
  phase: { phase: string; accuracy: number | null; n: number }[];
  sourceRatings: { date: number; speed: string; rating: number; source: string }[];
  puzzleRating: { at: number; rating: number }[];
  themes: { theme: string; n: number; solved: number }[];
  puzzleSpeed: { month: string; medianSec: number; n: number }[];
  weekly: { week: string; activeDays: number }[];
  streak: { current: number; best: number };
  time: { movesWithClock: number; blundersLowClock: number; movesLowClock: number; avgSecByPhase: { phase: string; sec: number | null; n: number }[] };
  records: { label: string; value: string; link?: string }[];
  reviewed: number;
}

export async function loadPerformance(f: PerfFilter): Promise<PerformanceData> {
  const cutoff = f.months ? Number(new Date(Date.now() - f.months * 30.44 * 86_400_000).toISOString().slice(0, 10).replace(/-/g, '')) : 0;
  const mine: GameRecord[] = [];
  await db.games.where('userColor').anyOf(['w', 'b']).each((g) => {
    if (f.speed && g.speed !== f.speed) return;
    if (cutoff && g.dateNum && g.dateNum < cutoff) return;
    mine.push({ ...g, pgn: '', headers: {} });
  });
  mine.sort((a, b) => a.dateNum - b.dateNum || a.importedAt - b.importedAt);
  let overall = emptyWdl();
  const byColor = { w: emptyWdl(), b: emptyWdl() };
  const bySpeed = new Map<string, Wdl>();
  const byOpening = new Map<string, { name: string; eco: string; wdl: Wdl; acc: number[] }>();
  const accMonth = new Map<string, number[]>();
  const accSeries: number[] = [];
  const sourceRatings: PerformanceData['sourceRatings'] = [];
  for (const g of mine) {
    const c = g.userColor!;
    overall = addResult(overall, g.result, c);
    byColor[c] = addResult(byColor[c], g.result, c);
    bySpeed.set(g.speed, addResult(bySpeed.get(g.speed) ?? emptyWdl(), g.result, c));
    const name = g.opening || 'Unknown opening';
    const o = byOpening.get(name) ?? { name, eco: g.eco, wdl: emptyWdl(), acc: [] };
    o.wdl = addResult(o.wdl, g.result, c);
    const acc = c === 'w' ? g.accuracyWhite : g.accuracyBlack;
    if (acc !== null) {
      o.acc.push(acc);
      accSeries.push(acc);
      const m = dateNumToMonth(g.dateNum);
      if (m) accMonth.set(m, [...(accMonth.get(m) ?? []), acc]);
    }
    byOpening.set(name, o);
    const elo = c === 'w' ? g.whiteElo : g.blackElo;
    if (elo && g.dateNum && (g.source === 'lichess' || g.source === 'chesscom' || g.source === 'file')) {
      const s = String(g.dateNum);
      sourceRatings.push({ date: Date.UTC(+s.slice(0, 4), Math.max(0, +s.slice(4, 6) - 1), Math.max(1, +s.slice(6, 8))), speed: g.speed, rating: elo, source: g.source === 'chesscom' ? 'Chess.com' : g.source === 'lichess' ? 'Lichess' : 'PGN header' });
    }
  }
  for (const r of await db.ratings.toArray()) sourceRatings.push({ date: r.date, speed: r.speed.toLowerCase(), rating: r.rating, source: r.source === 'lichess' ? 'Lichess (history)' : 'Chess.com' });

  // Reviews: phase accuracy and clock use, latest 500 reviews of the user's games.
  const ids = new Set(mine.map((g) => g.id));
  const colorOf = new Map(mine.map((g) => [g.id, g.userColor!]));
  const reviews = (await db.reviews.orderBy('createdAt').reverse().limit(500).toArray()).filter((r) => ids.has(r.gameId));
  const phases = { opening: [] as number[], middlegame: [] as number[], endgame: [] as number[] };
  const secByPhase = { opening: [] as number[], middlegame: [] as number[], endgame: [] as number[] };
  let movesWithClock = 0;
  let movesLowClock = 0;
  let blundersLowClock = 0;
  for (const r of reviews) {
    const c = colorOf.get(r.gameId)!;
    for (const p of ['opening', 'middlegame', 'endgame'] as const) {
      const v = r.phaseAccuracy[c][p];
      if (v !== null) phases[p].push(v);
    }
    const g = mine.find((x) => x.id === r.gameId);
    const base = Number(/^(\d+)/.exec(g?.timeControl ?? '')?.[1] ?? 0);
    for (const m of r.moves) {
      if (m.mover !== c || m.clock === null) continue;
      movesWithClock++;
      if (m.timeSpent !== null) secByPhase[m.phase].push(m.timeSpent);
      if (base && m.clock < base * 0.1) {
        movesLowClock++;
        if (m.classification === 'blunder' || m.classification === 'mistake') blundersLowClock++;
      }
    }
  }

  // Puzzles.
  const attempts = await db.puzzleAttempts.orderBy('at').toArray();
  const puzzleRating = attempts.filter((a) => a.ratingAfter !== null).map((a) => ({ at: a.at, rating: Math.round(a.ratingAfter!) }));
  const themeMap = new Map<string, { n: number; solved: number }>();
  const speedMonth = new Map<string, number[]>();
  for (const a of attempts) {
    for (const t of a.themes) {
      const x = themeMap.get(t) ?? { n: 0, solved: 0 };
      x.n++;
      x.solved += a.success;
      themeMap.set(t, x);
    }
    if (a.success && !a.hintUsed) speedMonth.set(monthKey(a.at), [...(speedMonth.get(monthKey(a.at)) ?? []), a.timeMs / 1000]);
  }

  // Activity.
  const days = new Set<string>();
  await db.activity.each((a) => days.add(a.day));
  const today = localDay();

  // Records.
  const records: PerformanceData['records'] = [];
  const bestAcc = mine.reduce<{ g: GameRecord; a: number } | null>((best, g) => {
    const a = g.userColor === 'w' ? g.accuracyWhite : g.accuracyBlack;
    return a !== null && (!best || a > best.a) ? { g, a } : best;
  }, null);
  if (bestAcc) records.push({ label: 'Most accurate reviewed game', value: `${bestAcc.a.toFixed(1)} vs ${bestAcc.g.userColor === 'w' ? bestAcc.g.black : bestAcc.g.white}`, link: `/review/${bestAcc.g.id}` });
  const peakPuzzle = puzzleRating.reduce((m, p) => Math.max(m, p.rating), 0);
  if (peakPuzzle) records.push({ label: 'Highest ChessLab puzzle rating', value: String(peakPuzzle) });
  const streakBest = (await db.meta.get('puzzleStreakBest'))?.value as number | undefined;
  if (streakBest) records.push({ label: 'Longest puzzle streak', value: String(streakBest) });
  const timedBest = (await db.meta.get('puzzleTimedBest'))?.value as number | undefined;
  if (timedBest) records.push({ label: 'Best three-minute run', value: `${timedBest} solved` });
  for (const [speed] of bySpeed) {
    const peak = sourceRatings.filter((r) => r.speed === speed).reduce((m, r) => Math.max(m, r.rating), 0);
    if (peak) records.push({ label: `Peak ${speed} rating in imported games`, value: String(peak) });
  }
  const streak = streakFromDays(days, today);
  if (streak.best) records.push({ label: 'Longest practice streak', value: `${streak.best} day${streak.best === 1 ? '' : 's'}` });

  return {
    games: mine.length,
    overall,
    byColor,
    bySpeed: [...bySpeed].map(([speed, wdl]) => ({ speed, wdl })).sort((a, b) => b.wdl.n - a.wdl.n),
    byOpening: [...byOpening.values()].sort((a, b) => b.wdl.n - a.wdl.n).slice(0, 20).map((o) => ({ name: o.name, eco: o.eco, wdl: o.wdl, accuracy: mean(o.acc), accN: o.acc.length })),
    accuracyByMonth: [...accMonth].sort(([a], [b]) => a.localeCompare(b)).map(([month, xs]) => ({ month, accuracy: Math.round(mean(xs)! * 10) / 10, n: xs.length })),
    accuracyTrend: halfTrend(accSeries),
    phase: (['opening', 'middlegame', 'endgame'] as const).map((p) => ({ phase: p, accuracy: mean(phases[p]), n: phases[p].length })),
    sourceRatings: sourceRatings.sort((a, b) => a.date - b.date),
    puzzleRating,
    themes: [...themeMap].map(([theme, v]) => ({ theme, ...v })).filter((t) => !['short', 'long', 'oneMove', 'veryLong', 'middlegame', 'endgame', 'opening', 'crushing', 'advantage'].includes(t.theme)).sort((a, b) => b.n - a.n),
    puzzleSpeed: [...speedMonth].sort(([a], [b]) => a.localeCompare(b)).map(([month, xs]) => ({ month, medianSec: Math.round(median(xs)!), n: xs.length })),
    weekly: weeklyActivity(days, today, 12),
    streak,
    time: { movesWithClock, blundersLowClock, movesLowClock, avgSecByPhase: (['opening', 'middlegame', 'endgame'] as const).map((p) => ({ phase: p, sec: mean(secByPhase[p]), n: secByPhase[p].length })) },
    records,
    reviewed: reviews.length,
  };
}
