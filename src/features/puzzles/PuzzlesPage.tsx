import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { Share2, Timer, Flame, CalendarDays, Target, Shapes, User, History, Bookmark, RotateCcw } from 'lucide-react';
import { PuzzleSolver, type SolveResult } from './PuzzleSolver';
import { StreakFlame } from '@/fx/StreakFlame';
import { db } from '@/data/db';
import { applyEffects, put } from '@/data/effects';
import type { PuzzleRecord, TrainingItemRecord } from '@/data/models';
import { dailyPuzzle, ensurePack, ensurePacksFor, getRating, loadManifest, nextRatedPuzzle, recordAttempt, themeLabel, type PuzzleManifest } from '@/services/puzzles';
import { useDocumentTitle } from '@/app/hooks';
import { Button, EmptyState, ErrorNote, Loading, cx } from '@/ui/primitives';
import { copyText } from '@/app/files';
import { localDateKey } from '@/domain/daily/seed';
import { hashId } from '@/domain/hash';
import { newSrsState } from '@/domain/srs/sm2';
import { positionKey } from '@/domain/chess/position';
import { localDay } from '@/services/imports';

type Mode = 'rated' | 'theme' | 'streak' | 'timed' | 'daily' | 'personal' | 'review' | 'bookmarks' | 'history';

const MODES: { id: Mode; label: string; icon: typeof Target }[] = [
  { id: 'rated', label: 'Rated', icon: Target },
  { id: 'daily', label: 'Daily puzzle', icon: CalendarDays },
  { id: 'theme', label: 'By theme', icon: Shapes },
  { id: 'streak', label: 'Streak', icon: Flame },
  { id: 'timed', label: 'Timed run', icon: Timer },
  { id: 'personal', label: 'From my games', icon: User },
  { id: 'review', label: 'Missed puzzles', icon: RotateCcw },
  { id: 'bookmarks', label: 'Bookmarks', icon: Bookmark },
  { id: 'history', label: 'History', icon: History },
];

export function PuzzlesPage() {
  useDocumentTitle('Puzzles');
  const [params, setParams] = useSearchParams();
  const mode = (params.get('mode') as Mode) || 'rated';
  const sharedId = params.get('id');
  const setMode = (m: Mode) => setParams({ mode: m });
  const rating = useLiveQuery(() => getRating(), []);
  const [manifest, setManifest] = useState<PuzzleManifest | null>(null);
  const [manifestError, setManifestError] = useState<string | null>(null);
  useEffect(() => {
    loadManifest().then(setManifest, (e: Error) => setManifestError(e.message));
  }, []);

  return (
    <div className="flex h-full min-h-0 flex-col md:flex-row">
      <nav aria-label="Puzzle modes" className="flex shrink-0 gap-1 overflow-x-auto border-b border-rule px-2 py-2 md:w-48 md:flex-col md:border-r md:border-b-0 md:px-2 md:py-3">
        <div className="hidden px-2 pb-2 md:block">
          <div className="text-xs text-ink-3">ChessLab puzzle rating</div>
          <div className="text-xl font-semibold tabular">{rating ? Math.round(rating.rating) : '—'}</div>
          <div className="text-xs text-ink-3">{rating ? (rating.games < 10 ? `Provisional, ${rating.games} rated attempt${rating.games === 1 ? '' : 's'}` : `±${Math.round(rating.rd * 2)} · ${rating.games} rated`) : ''}</div>
        </div>
        {MODES.map((m) => (
          <button key={m.id} type="button" onClick={() => setMode(m.id)} className={cx('flex h-8 shrink-0 items-center gap-2 rounded-sm px-2 text-sm', mode === m.id && !sharedId ? 'bg-surface-3 font-medium' : 'text-ink-2 hover:bg-surface-2')}>
            <m.icon className="h-4 w-4" aria-hidden strokeWidth={1.75} /> {m.label}
          </button>
        ))}
      </nav>
      <div className="min-h-0 min-w-0 flex-1 overflow-y-auto">
        {manifestError && <div className="p-4"><ErrorNote title="Puzzles could not be loaded" body={`${manifestError} Puzzles you already opened are still available offline.`} /></div>}
        {sharedId ? <SharedPuzzle id={sharedId} /> : mode === 'rated' ? <RatedMode theme={null} /> : mode === 'theme' ? <ThemeMode manifest={manifest} /> : mode === 'streak' ? <StreakMode /> : mode === 'timed' ? <TimedMode /> : mode === 'daily' ? <DailyMode /> : mode === 'history' ? <HistoryMode /> : <ListMode mode={mode} />}
      </div>
    </div>
  );
}

function ShareButton({ puzzle }: { puzzle: PuzzleRecord }) {
  if (puzzle.source === 'personal') return null;
  return (
    <button type="button" className="inline-flex items-center gap-1 text-xs text-accent hover:underline" onClick={() => copyText(`${location.origin}${location.pathname}#/puzzles?id=${puzzle.id}`)}>
      <Share2 className="h-3.5 w-3.5" /> Copy a link to this puzzle
    </button>
  );
}

async function scheduleMissed(p: PuzzleRecord) {
  const now = Date.now();
  const item: TrainingItemRecord = {
    id: hashId('ti', `puzzle:${p.id}`), kind: 'puzzle', refId: p.id, nodeId: null, positionKey: positionKey(p.fen), fen: p.fen, answers: [p.solution[0]!], context: [],
    label: `Missed puzzle: ${p.themes.slice(0, 2).map(themeLabel).join(', ')}`, skills: p.themes.map((t) => `tactic.${t}`), srs: newSrsState(now), due: now, createdAt: now,
    sourceGameId: p.gameId, sourcePly: p.ply, suspended: 0,
  };
  const exists = await db.trainingItems.get(item.id);
  if (!exists) await applyEffects([put('trainingItems', item)]);
}

function RatingDelta({ d }: { d: { before: number; after: number | null } | null }) {
  if (!d || d.after === null) return null;
  const diff = Math.round(d.after - d.before);
  return (
    <span key={d.after} className={cx('coach-verdict inline-flex items-baseline gap-1.5 text-sm font-semibold tabular', diff >= 0 ? 'text-good' : 'text-blunder')}>
      <span className="text-md">{diff >= 0 ? `▲ +${diff}` : `▼ ${diff}`}</span>
      <span className="font-medium text-ink-2">rating {Math.round(d.after)}</span>
    </span>
  );
}

function RatedMode({ theme }: { theme: string | null }) {
  const [puzzle, setPuzzle] = useState<PuzzleRecord | null | undefined>(undefined);
  const [delta, setDelta] = useState<{ before: number; after: number | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const next = useCallback(async () => {
    setDelta(null);
    setError(null);
    try {
      const r = await getRating();
      if (theme) {
        const m = await loadManifest();
        for (const p of m.packs) await ensurePack(p.id);
      } else await ensurePacksFor(r.rating);
      setPuzzle(await nextRatedPuzzle(r.rating, theme));
    } catch (e) {
      setError((e as Error).message);
      setPuzzle(null);
    }
  }, [theme]);
  useEffect(() => void next(), [next]);
  const onResult = useCallback(
    async (res: SolveResult) => {
      if (!puzzle) return;
      const d = await recordAttempt({ puzzle, success: res.success, timeMs: res.timeMs, hintUsed: res.hintUsed, mode: theme ? 'theme' : 'rated', rated: true });
      setDelta(d);
      if (!res.success) void scheduleMissed(puzzle);
    },
    [puzzle, theme],
  );
  if (error) return <div className="p-4"><ErrorNote title="No puzzle available" body={error} /></div>;
  if (puzzle === undefined) return <div className="p-4"><Loading label="Choosing a puzzle near your rating" /></div>;
  if (puzzle === null) return <div className="p-4"><EmptyState title="You have seen every available puzzle in this range" body="The bundled packs hold 1,200 puzzles. Puzzles you have seen recently are skipped; they come back after a while." /></div>;
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-rule px-4 py-1.5"><ShareButton puzzle={puzzle} /><RatingDelta d={delta} /></div>
      <div className="min-h-0 flex-1"><PuzzleSolver puzzle={puzzle} onResult={onResult} onNext={() => void next()} headline={theme ? `Theme: ${themeLabel(theme)}` : undefined} /></div>
    </div>
  );
}

function ThemeMode({ manifest }: { manifest: PuzzleManifest | null }) {
  const [theme, setTheme] = useState<string | null>(null);
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const p of manifest?.packs ?? []) for (const [t, n] of Object.entries(p.themes)) c[t] = (c[t] ?? 0) + n;
    return Object.entries(c).sort((a, b) => b[1] - a[1]);
  }, [manifest]);
  if (theme) return (
    <div className="flex h-full flex-col">
      <button type="button" className="border-b border-rule px-4 py-1.5 text-left text-xs text-accent hover:underline" onClick={() => setTheme(null)}>All themes</button>
      <div className="min-h-0 flex-1"><RatedMode theme={theme} /></div>
    </div>
  );
  if (!manifest) return <div className="p-4"><Loading /></div>;
  return (
    <div className="px-4 py-4 md:px-6">
      <h2 className="text-sm font-semibold">Practise one motif</h2>
      <p className="mt-1 text-sm text-ink-2">Theme puzzles are rated and picked close to your rating. Counts are puzzles in the bundled packs.</p>
      <ul className="mt-3 grid grid-cols-1 gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
        {counts.map(([t, n]) => (
          <li key={t} className="border-b border-rule">
            <button type="button" onClick={() => setTheme(t)} className="flex w-full items-baseline justify-between py-2 text-left text-sm hover:text-accent">
              <span>{themeLabel(t)}</span>
              <span className="text-xs text-ink-3 tabular">{n}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function StreakMode() {
  const best = useLiveQuery(async () => ((await db.meta.get('puzzleStreakBest'))?.value as number | undefined) ?? 0, []);
  const [run, setRun] = useState<{ count: number; target: number; puzzle: PuzzleRecord | null; over: boolean } | null>(null);
  const pick = async (target: number) => {
    const m = await loadManifest();
    for (const p of m.packs) await ensurePack(p.id);
    const list = await db.puzzles.where('rating').between(target - 75, target + 75).filter((p) => p.source === 'pack').limit(40).toArray();
    return list[Math.floor(Math.random() * list.length)] ?? null;
  };
  const start = async () => setRun({ count: 0, target: 800, puzzle: await pick(800), over: false });
  if (!run)
    return (
      <div className="max-w-xl px-4 py-6 md:px-6">
        <h2 className="text-sm font-semibold">Puzzle streak</h2>
        <p className="mt-1 text-sm text-ink-2">Puzzles get harder after each one you solve. One miss ends the run. Streak puzzles do not change your rating.</p>
        <p className="mt-3 text-sm">Best streak: <span className="font-semibold tabular">{best ?? 0}</span></p>
        <Button className="mt-4" variant="primary" onClick={() => void start()}>Start a streak</Button>
      </div>
    );
  if (!run.puzzle) return <div className="p-4"><Loading /></div>;
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-rule px-4 py-1.5 text-sm">
        <span className="flex items-center gap-3">
          <StreakFlame count={run.count} size={30} label="puzzles in a row" />
          <span className="text-xs text-ink-3">{run.over ? (run.count > 0 && run.count >= (best ?? 0) ? 'New best streak!' : `Best ${best ?? 0}`) : run.count >= 15 ? 'Blue-hot!' : run.count >= 8 ? 'On fire!' : `Best ${best ?? 0}`}</span>
        </span>
        {run.over && <Button size="sm" variant="primary" onClick={() => void start()}>Try again</Button>}
      </div>
      <div className="min-h-0 flex-1">
        <PuzzleSolver
          puzzle={run.puzzle}
          showMeta={run.over}
          streak={run.count}
          onResult={async (r) => {
            await recordAttempt({ puzzle: run.puzzle!, success: r.success, timeMs: r.timeMs, hintUsed: r.hintUsed, mode: 'streak', rated: false });
            if (r.success && !r.hintUsed) {
              const target = run.target + 50;
              const count = run.count + 1;
              if (count > (best ?? 0)) await applyEffects([put('meta', { key: 'puzzleStreakBest', value: count })]);
              setTimeout(async () => setRun({ count, target, puzzle: await pick(target), over: false }), 700);
            } else setRun((x) => x && { ...x, over: true });
          }}
        />
      </div>
    </div>
  );
}

function TimedMode() {
  const best = useLiveQuery(async () => ((await db.meta.get('puzzleTimedBest'))?.value as number | undefined) ?? 0, []);
  const [state, setState] = useState<{ endsAt: number; solved: number; misses: number; run: number; target: number; puzzle: PuzzleRecord | null } | null>(null);
  const [now, setNow] = useState(Date.now());
  const finished = useRef(false);
  useEffect(() => {
    if (!state) return;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [state]);
  const pick = async (target: number) => {
    const list = await db.puzzles.where('rating').between(target - 100, target + 100).filter((p) => p.source === 'pack').limit(40).toArray();
    return list[Math.floor(Math.random() * list.length)] ?? null;
  };
  const left = state ? Math.max(0, state.endsAt - now) : 0;
  useEffect(() => {
    if (state && left === 0 && !finished.current) {
      finished.current = true;
      if (state.solved > (best ?? 0)) void applyEffects([put('meta', { key: 'puzzleTimedBest', value: state.solved })]);
    }
  }, [left, state, best]);
  const start = async () => {
    const m = await loadManifest();
    for (const p of m.packs) await ensurePack(p.id);
    finished.current = false;
    setState({ endsAt: Date.now() + 3 * 60_000, solved: 0, misses: 0, run: 0, target: 900, puzzle: await pick(900) });
  };
  if (!state || left === 0)
    return (
      <div className="max-w-xl px-4 py-6 md:px-6">
        <h2 className="text-sm font-semibold">Three-minute run</h2>
        <p className="mt-1 text-sm text-ink-2">Solve as many as you can in three minutes. Each miss costs ten seconds. Runs are unrated.</p>
        {state && <p className="mt-3 text-sm">This run: <span className="font-semibold tabular">{state.solved}</span> solved, {state.misses} missed.</p>}
        <p className="mt-1 text-sm">Best run: <span className="font-semibold tabular">{best ?? 0}</span></p>
        <Button className="mt-4" variant="primary" onClick={() => void start()}>{state ? 'Run again' : 'Start'}</Button>
      </div>
    );
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-rule px-4 py-1.5 text-sm">
        <span className="flex items-center gap-3"><span><span className="font-semibold tabular">{state.solved}</span> solved · {state.misses} missed</span><StreakFlame count={state.run} size={22} label="in a row" /></span>
        <span className="font-semibold tabular">{Math.floor(left / 60000)}:{String(Math.floor((left % 60000) / 1000)).padStart(2, '0')}</span>
      </div>
      <div className="min-h-0 flex-1">
        {state.puzzle && (
          <PuzzleSolver
            puzzle={state.puzzle}
            showMeta={false}
            streak={state.run}
            onResult={async (r) => {
              void recordAttempt({ puzzle: state.puzzle!, success: r.success, timeMs: r.timeMs, hintUsed: r.hintUsed, mode: 'timed', rated: false });
              const target = state.target + (r.success ? 40 : -20);
              const p = await pick(target);
              setTimeout(() => setState((s) => s && { ...s, solved: s.solved + (r.success ? 1 : 0), run: r.success && !r.hintUsed ? s.run + 1 : 0, misses: s.misses + (r.success ? 0 : 1), endsAt: r.success ? s.endsAt : s.endsAt - 10_000, target, puzzle: p }), r.success ? 400 : 900);
            }}
          />
        )}
      </div>
    </div>
  );
}

function DailyMode() {
  const today = localDateKey(new Date());
  const [puzzle, setPuzzle] = useState<PuzzleRecord | null | undefined>(undefined);
  const record = useLiveQuery(() => db.daily.get(today), [today]);
  const history = useLiveQuery(() => db.daily.orderBy('date').reverse().limit(30).toArray(), []);
  useEffect(() => {
    dailyPuzzle().then(setPuzzle, () => setPuzzle(null));
  }, []);
  if (puzzle === undefined) return <div className="p-4"><Loading /></div>;
  if (!puzzle) return <div className="p-4"><ErrorNote title="The daily puzzle is unavailable" body="The puzzle pack it comes from could not be loaded. Connect once to download it." /></div>;
  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule px-4 py-1.5 text-xs text-ink-2">
        <span>Daily puzzle for {today}. Everyone using this ChessLab version gets the same puzzle today.{record?.solved ? ' You solved it.' : ''}</span>
        <ShareButton puzzle={puzzle} />
      </div>
      <div className="min-h-0 flex-1">
        <PuzzleSolver
          puzzle={puzzle}
          daily={!record?.solved}
          onResult={async (r) => {
            const first = !record;
            await recordAttempt({ puzzle, success: r.success, timeMs: r.timeMs, hintUsed: r.hintUsed, mode: 'daily', rated: first });
            await applyEffects([put('daily', { date: today, puzzleId: puzzle.id, solved: r.success || record?.solved ? 1 : 0, attempts: (record?.attempts ?? 0) + 1, completedAt: r.success ? Date.now() : (record?.completedAt ?? null) })]);
          }}
        />
      </div>
      {history && history.length > 1 && (
        <div className="border-t border-rule px-4 py-2 text-xs text-ink-2">
          Recent days: {history.map((h) => <span key={h.date} className={cx('mr-2 tabular', h.solved ? 'text-good' : 'text-ink-3')}>{h.date.slice(5)}{h.solved ? ' ✓' : ''}</span>)}
        </div>
      )}
    </div>
  );
}

function ListMode({ mode }: { mode: 'personal' | 'review' | 'bookmarks' }) {
  const [current, setCurrent] = useState<PuzzleRecord | null>(null);
  const list = useLiveQuery(async () => {
    if (mode === 'personal') return db.puzzles.where('source').equals('personal').reverse().sortBy('createdAt');
    if (mode === 'bookmarks') return db.puzzles.where('bookmarked').equals(1).toArray();
    const attempts = await db.puzzleAttempts.orderBy('at').reverse().limit(500).toArray();
    const lastByPuzzle = new Map<string, number>();
    for (const a of attempts) if (!lastByPuzzle.has(a.puzzleId)) lastByPuzzle.set(a.puzzleId, a.success);
    const missed = [...lastByPuzzle].filter(([, s]) => s === 0).map(([id]) => id);
    return (await db.puzzles.bulkGet(missed)).filter(Boolean) as PuzzleRecord[];
  }, [mode]);
  if (current)
    return (
      <div className="flex h-full flex-col">
        <button type="button" className="border-b border-rule px-4 py-1.5 text-left text-xs text-accent hover:underline" onClick={() => setCurrent(null)}>Back to the list</button>
        <div className="min-h-0 flex-1">
          <PuzzleSolver
            puzzle={current}
            onResult={(r) => void recordAttempt({ puzzle: current, success: r.success, timeMs: r.timeMs, hintUsed: r.hintUsed, mode: mode === 'personal' ? 'personal' : 'review', rated: false })}
            onNext={() => {
              const i = list?.findIndex((p) => p.id === current.id) ?? -1;
              setCurrent(list?.[i + 1] ?? null);
            }}
          />
        </div>
      </div>
    );
  if (!list) return <div className="p-4"><Loading /></div>;
  const empty = {
    personal: { t: 'No puzzles from your games yet', b: 'Review a game, then choose “Train these mistakes”. Missed wins and tactics from your own games appear here.' },
    review: { t: 'No missed puzzles', b: 'Puzzles you get wrong are collected here so you can try them again.' },
    bookmarks: { t: 'No bookmarked puzzles', b: 'Use the bookmark button under any puzzle.' },
  }[mode];
  if (list.length === 0) return <div className="px-4 md:px-6"><EmptyState title={empty.t} body={empty.b} /></div>;
  return (
    <div className="px-4 py-3 md:px-6">
      <p className="mb-2 text-sm text-ink-2">{list.length} puzzle{list.length === 1 ? '' : 's'}. These are unrated.</p>
      <ul className="divide-y divide-rule border-y border-rule">
        {list.map((p) => (
          <li key={p.id}>
            <button type="button" onClick={() => setCurrent(p)} className="flex w-full items-baseline justify-between gap-3 py-2 text-left text-sm hover:bg-surface">
              <span>{p.themes.filter((t) => t !== 'personal').map(themeLabel).join(', ') || 'Puzzle'}</span>
              <span className="text-xs text-ink-3">{p.source === 'personal' ? new Date(p.createdAt).toLocaleDateString() : `rating ${p.rating}`}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function HistoryMode() {
  const attempts = useLiveQuery(() => db.puzzleAttempts.orderBy('at').reverse().limit(200).toArray(), []);
  const today = localDay();
  if (!attempts) return <div className="p-4"><Loading /></div>;
  if (attempts.length === 0) return <div className="px-4 md:px-6"><EmptyState title="No attempts yet" body="Your puzzle attempts and rating changes will be listed here." /></div>;
  const todays = attempts.filter((a) => a.day === today);
  return (
    <div className="px-4 py-3 md:px-6">
      <p className="mb-2 text-sm text-ink-2">Today: {todays.length} attempt{todays.length === 1 ? '' : 's'}, {todays.filter((a) => a.success).length} solved.</p>
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-ink-3"><tr className="border-b border-rule"><th className="py-1 font-normal">When</th><th className="py-1 font-normal">Mode</th><th className="py-1 font-normal">Themes</th><th className="py-1 text-right font-normal">Puzzle</th><th className="py-1 text-right font-normal">Time</th><th className="py-1 text-right font-normal">Result</th><th className="py-1 text-right font-normal">Rating</th></tr></thead>
        <tbody>
          {attempts.map((a) => (
            <tr key={a.id} className="border-b border-rule">
              <td className="py-1 text-xs text-ink-2">{new Date(a.at).toLocaleString()}</td>
              <td className="py-1">{a.mode}</td>
              <td className="py-1 text-xs text-ink-2">{a.themes.slice(0, 3).map(themeLabel).join(', ')}</td>
              <td className="py-1 text-right tabular">{a.puzzleRating || '—'}</td>
              <td className="py-1 text-right tabular">{(a.timeMs / 1000).toFixed(0)} s</td>
              <td className={cx('py-1 text-right', a.success ? 'text-good' : 'text-blunder')}>{a.success ? 'solved' : 'missed'}{a.hintUsed ? ' (hint)' : ''}</td>
              <td className="py-1 text-right tabular">{a.ratingAfter !== null && a.ratingBefore !== null ? `${a.ratingAfter - a.ratingBefore >= 0 ? '+' : ''}${Math.round(a.ratingAfter - a.ratingBefore)}` : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SharedPuzzle({ id }: { id: string }) {
  const [p, setP] = useState<PuzzleRecord | null | undefined>(undefined);
  useEffect(() => {
    void (async () => {
      let rec = await db.puzzles.get(id);
      if (!rec) {
        const m = await loadManifest().catch(() => null);
        for (const pack of m?.packs ?? []) {
          await ensurePack(pack.id).catch(() => 0);
          rec = await db.puzzles.get(id);
          if (rec) break;
        }
      }
      setP(rec ?? null);
    })();
  }, [id]);
  if (p === undefined) return <div className="p-4"><Loading /></div>;
  if (!p) return <div className="px-4"><EmptyState title="That puzzle is not available" body="Shared links work for puzzles in the bundled packs." /></div>;
  return <PuzzleSolver puzzle={p} headline="Shared puzzle (unrated)" onResult={(r) => void recordAttempt({ puzzle: p, success: r.success, timeMs: r.timeMs, hintUsed: r.hintUsed, mode: 'review', rated: false })} />;
}
