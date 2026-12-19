import { db } from '@/data/db';
import { streakFromDays, localDateKey, shiftDay } from '@/domain/daily/seed';
import { getRating } from './puzzles';
import { LESSONS } from '@/content/lessons';

export interface DashboardData {
  isNew: boolean;
  games: number;
  myGames: number;
  reviewed: number;
  puzzlesSolved: number;
  puzzlesToday: { attempts: number; solved: number };
  secondsToday: number;
  secondsWeek: number;
  streak: { current: number; best: number };
  practisedToday: boolean;
  puzzleRating: { rating: number; games: number } | null;
  repertoire: { due: number; total: number; next: number | null };
  dailySolved: boolean | null;
  recentGames: { id: string; white: string; black: string; result: string; userColor: 'w' | 'b' | null; reviewed: boolean; date: string }[];
  studies: { id: string; name: string; updatedAt: number }[];
  lessons: { done: number; total: number; nextId: string | null };
  week: { puzzles: number; reviews: number; minutes: number; prevPuzzles: number; prevReviews: number; prevMinutes: number };
  milestones: { label: string; done: boolean }[];
  lastBackupAt: number | null;
  hasData: boolean;
}

export async function loadDashboard(): Promise<DashboardData> {
  const today = localDateKey(new Date());
  const weekAgo = shiftDay(today, -6);
  const twoWeeksAgo = shiftDay(today, -13);
  const [games, myGames, reviewed, solved, attemptsToday, rating, repItems, daily, recent, studies, lessons, acts] = await Promise.all([
    db.games.count(),
    db.games.where('userColor').anyOf(['w', 'b']).count(),
    db.reviews.count(),
    db.puzzleAttempts.where('success').equals(1).count(),
    db.puzzleAttempts.where('day').equals(today).toArray(),
    getRating(),
    db.trainingItems.where('kind').equals('repertoire').filter((i) => !i.suspended).toArray(),
    db.daily.get(today),
    db.games.orderBy('importedAt').reverse().limit(6).toArray(),
    db.studies.orderBy('updatedAt').reverse().limit(3).toArray(),
    db.lessons.toArray(),
    db.activity.where('day').aboveOrEqual(twoWeeksAgo).toArray(),
  ]);
  const days = new Set<string>();
  await db.activity.each((a) => {
    if (a.kind !== 'import') days.add(a.day);
  });
  const now = Date.now();
  const inWeek = (d: string, from: string, to: string) => d >= from && d <= to;
  const sum = (from: string, to: string, kind?: string) => acts.filter((a) => inWeek(a.day, from, to) && (!kind || a.kind === kind));
  const lessonDone = new Set(lessons.filter((l) => l.completedAt).map((l) => l.lessonId));
  const streak = streakFromDays(days, today);
  const milestones = [
    { label: 'Review your first game', done: reviewed >= 1 },
    { label: 'Solve 50 puzzles', done: solved >= 50 },
    { label: 'Practise 7 days in a row', done: streak.best >= 7 },
    { label: 'Review 25 games', done: reviewed >= 25 },
    { label: 'Build a repertoire of 30 positions', done: repItems.length >= 30 },
    { label: 'Finish every Academy lesson', done: lessonDone.size >= LESSONS.length },
    { label: 'Solve 500 puzzles', done: solved >= 500 },
  ];
  const isNew = games === 0 && solved === 0 && attemptsToday.length === 0 && repItems.length === 0 && studies.length === 0 && lessons.length === 0;
  return {
    isNew,
    games,
    myGames,
    reviewed,
    puzzlesSolved: solved,
    puzzlesToday: { attempts: attemptsToday.length, solved: attemptsToday.filter((a) => a.success).length },
    secondsToday: sum(today, today).reduce((s, a) => s + a.seconds, 0),
    secondsWeek: sum(weekAgo, today).reduce((s, a) => s + a.seconds, 0),
    streak,
    practisedToday: days.has(today),
    puzzleRating: rating.games > 0 ? { rating: Math.round(rating.rating), games: rating.games } : null,
    repertoire: { due: repItems.filter((i) => i.due <= now).length, total: repItems.length, next: repItems.length ? Math.min(...repItems.map((i) => i.due)) : null },
    dailySolved: daily ? Boolean(daily.solved) : null,
    recentGames: recent.map((g) => ({ id: g.id, white: g.white, black: g.black, result: g.result, userColor: g.userColor, reviewed: g.analysis === 'done', date: g.date })),
    studies: studies.map((s) => ({ id: s.id, name: s.name, updatedAt: s.updatedAt })),
    lessons: { done: lessonDone.size, total: LESSONS.length, nextId: LESSONS.find((l) => !lessonDone.has(l.id))?.id ?? null },
    week: {
      puzzles: sum(weekAgo, today, 'puzzle').length,
      reviews: sum(weekAgo, today, 'review').length,
      minutes: Math.round(sum(weekAgo, today).reduce((s, a) => s + a.seconds, 0) / 60),
      prevPuzzles: sum(twoWeeksAgo, shiftDay(weekAgo, -1), 'puzzle').length,
      prevReviews: sum(twoWeeksAgo, shiftDay(weekAgo, -1), 'review').length,
      prevMinutes: Math.round(sum(twoWeeksAgo, shiftDay(weekAgo, -1)).reduce((s, a) => s + a.seconds, 0) / 60),
    },
    milestones,
    lastBackupAt: null,
    hasData: games > 0 || solved > 0 || repItems.length > 0,
  };
}
