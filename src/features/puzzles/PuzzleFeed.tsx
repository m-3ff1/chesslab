import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Bookmark, ChevronDown, Eye, Lightbulb, RotateCcw, Share2, Star, Zap } from 'lucide-react';
import { Chess } from 'chess.js';
import { Board } from '@/board/Board';
import type { PuzzleRecord } from '@/data/models';
import { applyEffects } from '@/data/effects';
import { applyUci, parseUci } from '@/domain/chess/position';
import { feverMultiplier, nextFever } from '@/domain/progress/xp';
import { emitFx, centerOf, squareCenter } from '@/fx/bus';
import { StreakFlame } from '@/fx/StreakFlame';
import { ensurePacksFor, getRating, nextRatedPuzzle, recordAttempt, scheduleMissed, themeLabel } from '@/services/puzzles';
import { copyText } from '@/app/files';
import { usePrefs } from '@/state/prefs';
import { useProgress } from '@/state/progress';
import { EmptyState, ErrorNote, Loading, Switch, cx } from '@/ui/primitives';
import { usePuzzleSolve, type SolveResult } from './PuzzleSolver';

type Outcome = 'solved' | 'failed';

interface FeedItem {
  puzzle: PuzzleRecord;
  outcome: Outcome | null;
}

const BATCH = 3;

function finalFen(p: PuzzleRecord): string {
  let fen = p.fen;
  for (const u of p.solution) fen = applyUci(fen, u)?.fen ?? fen;
  return fen;
}

/**
 * Puzzles as a vertical feed: one puzzle per screen, scroll or swipe for the
 * next. Puzzles are rated and picked near your current rating, so the feed
 * gets harder as you improve. Scrolling past a puzzle you haven't touched
 * records nothing.
 */
export function PuzzleFeed() {
  const scroller = useRef<HTMLDivElement>(null);
  const [items, setItems] = useState<FeedItem[]>([]);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const [index, setIndex] = useState(0);
  const [run, setRun] = useState(0);
  const [rating, setRating] = useState<number | null>(null);
  const [delta, setDelta] = useState<{ diff: number; key: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [exhausted, setExhausted] = useState(false);
  const [size, setSize] = useState({ w: 360, h: 640 });
  const loading = useRef(false);
  const autoAdvance = usePrefs((s) => s.prefs.feedAutoAdvance);
  const update = usePrefs((s) => s.update);
  const [sessionXp, setSessionXp] = useState(0);
  const [bump, setBump] = useState(0);
  const counter = useRef<HTMLSpanElement>(null);
  const bestRun = useRef<number | null>(null);
  const progressLoaded = useProgress((s) => s.loaded);
  const storedBest = useProgress((s) => s.progress.bestPuzzleStreak);
  if (progressLoaded && bestRun.current === null) bestRun.current = storedBest;
  const solvedCount = items.filter((i) => i.outcome === 'solved').length;

  const loadMore = useCallback(async () => {
    if (loading.current) return;
    loading.current = true;
    try {
      const r = await getRating();
      setRating(r.rating);
      await ensurePacksFor(r.rating);
      const exclude = new Set(itemsRef.current.map((i) => i.puzzle.id));
      const added: FeedItem[] = [];
      for (let k = 0; k < BATCH; k++) {
        const p = await nextRatedPuzzle(r.rating, null, exclude);
        if (!p) {
          setExhausted(true);
          break;
        }
        exclude.add(p.id);
        added.push({ puzzle: p, outcome: null });
      }
      if (added.length) setItems((it) => [...it, ...added]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      loading.current = false;
    }
  }, []);

  useEffect(() => {
    void loadMore();
  }, [loadMore]);
  useEffect(() => {
    if (items.length && index >= items.length - 2 && !exhausted) void loadMore();
  }, [index, items.length, exhausted, loadMore]);

  const hasItems = items.length > 0;
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [hasItems]);

  const goTo = useCallback((i: number) => {
    const el = scroller.current;
    if (!el) return;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo({ top: Math.max(0, i) * el.clientHeight, behavior: reduce ? 'auto' : 'smooth' });
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (e.key === 'ArrowDown' || e.key === 'PageDown' || e.key === 'j') {
        e.preventDefault();
        goTo(index + 1);
      } else if (e.key === 'ArrowUp' || e.key === 'PageUp' || e.key === 'k') {
        e.preventDefault();
        goTo(index - 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goTo, index]);

  /** Returns whether this run is a new personal best (shown on the result card). */
  const onResult = useCallback(
    (i: number, res: SolveResult, from: { x: number; y: number }): boolean => {
      const item = itemsRef.current[i];
      if (!item) return false;
      setItems((it) => it.map((x, k) => (k === i ? { ...x, outcome: res.success ? 'solved' : 'failed' } : x)));
      setRun(res.run);
      const newBest = res.run >= 3 && res.run > (bestRun.current ?? 0);
      if (res.run > (bestRun.current ?? 0)) bestRun.current = res.run;
      // XP flies into the counter as orbs; each one adds its share as it lands.
      if (res.success) {
        const count = Math.max(3, Math.min(16, Math.round(res.xp / 3)));
        const share = Array.from({ length: count }, (_, k) => Math.floor(res.xp / count) + (k < res.xp % count ? 1 : 0));
        emitFx({
          type: 'orbs',
          from,
          to: () => centerOf(counter.current),
          count,
          onArrive: (k) => {
            setSessionXp((v) => v + share[k]!);
            setBump((b) => b + 1);
          },
        });
      } else setSessionXp((v) => v + res.xp);
      void recordAttempt({ puzzle: item.puzzle, success: res.success, timeMs: res.timeMs, hintUsed: res.hintUsed, mode: 'rated', rated: true }).then((d) => {
        if (d.after !== null) {
          setRating(d.after);
          setDelta({ diff: Math.round(d.after - d.before), key: Date.now() });
        }
      });
      if (!res.success) void scheduleMissed(item.puzzle);
      return newBest;
    },
    [],
  );

  // The puzzle being played stays interactive after it's solved (for the
  // result card); one you scroll back to is shown as a finished position.
  const [liveId, setLiveId] = useState<string | null>(null);
  useEffect(() => {
    const it = items[index];
    if (it && it.outcome === null) setLiveId(it.puzzle.id);
  }, [index, items]);

  const onScroll = () => {
    const el = scroller.current;
    if (!el || !el.clientHeight) return;
    const i = Math.round(el.scrollTop / el.clientHeight);
    if (i !== index) setIndex(i);
  };

  if (error) return <div className="p-4"><ErrorNote title="The puzzle feed could not load" body={error} /></div>;
  if (!items.length) return exhausted ? <div className="p-4"><EmptyState title="You have seen every available puzzle" body="The bundled packs hold 1,200 puzzles. Puzzles you have seen recently are skipped; they come back after a while." /></div> : <div className="p-4"><Loading label="Lining up puzzles near your rating" /></div>;

  const wide = size.w >= 640;
  const board = Math.max(220, Math.min(size.w - (wide ? 180 : 24), size.h - (wide ? 190 : 230), 640));
  const fever = feverMultiplier(run);

  return (
    <div className={cx('feed relative h-full overflow-hidden', fever > 1 && `fever fever-${fever}`)}>
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-2 px-3 pt-2.5">
        <div className="pointer-events-auto flex items-center gap-2 rounded-full bg-surface/80 px-3 py-1 backdrop-blur">
          <StreakFlame count={run} size={26} label="puzzles in a row" />
          {fever > 1 && (
            <span key={fever} className="fever-pill coach-verdict flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-black text-white">
              <Zap className="h-3 w-3 fill-current" /> FEVER ×{fever} XP
            </span>
          )}
        </div>
        <div className="pointer-events-auto flex flex-col items-center rounded-2xl bg-surface/80 px-3 py-1 text-center backdrop-blur">
          <span className="text-2xs text-ink-3">Rating</span>
          <span className="relative text-md leading-tight font-black tabular">
            {rating === null ? '–' : Math.round(rating)}
            {delta && (
              <span key={delta.key} className={cx('rating-delta left-full ml-1 text-sm font-black', delta.diff >= 0 ? 'text-good' : 'text-blunder')}>
                {delta.diff >= 0 ? `+${delta.diff}` : delta.diff}
              </span>
            )}
          </span>
        </div>
        <div className="pointer-events-auto flex items-center gap-3 rounded-full bg-surface/80 px-3 py-1 backdrop-blur">
          <span className="text-right leading-tight">
            <span ref={counter} key={bump} className={cx('block text-md font-black text-[color:var(--pink,var(--accent))] tabular', bump > 0 && 'counter-bump')}>
              +{sessionXp} XP
            </span>
            <span className="block text-2xs text-ink-3 tabular">{solvedCount} solved</span>
          </span>
        </div>
      </div>

      <div ref={scroller} onScroll={onScroll} className="feed-scroll h-full snap-y snap-mandatory overflow-y-auto overscroll-contain" tabIndex={-1} aria-label="Puzzle feed. Scroll or press the down arrow for the next puzzle.">
        {items.map((it, i) => (
          <section key={it.puzzle.id} data-puzzle-id={it.puzzle.id} className="relative flex h-full snap-start snap-always flex-col items-center justify-center" aria-label={`Puzzle ${i + 1}`}>
            {i === index && (it.outcome === null || it.puzzle.id === liveId) ? (
              <ActiveCard n={i + 1} puzzle={it.puzzle} board={board} wide={wide} streak={run} autoAdvance={autoAdvance} onResult={(r, from) => onResult(i, r, from)} onNext={() => goTo(i + 1)} />
            ) : Math.abs(i - index) <= 1 ? (
              <StaticCard n={i + 1} item={it} board={board} onNext={() => goTo(i + 1)} />
            ) : (
              <div style={{ width: board, height: board }} />
            )}
          </section>
        ))}
        <section className="flex h-full snap-start flex-col items-center justify-center gap-3 text-center">
          {exhausted ? (
            <EmptyState title="That's every puzzle for now" body="Puzzles you have seen recently are skipped; they come back after a while." />
          ) : (
            <Loading label="Loading more puzzles" />
          )}
        </section>
      </div>

      <div className="absolute right-3 bottom-2 z-20 hidden rounded-full bg-surface/80 px-3 py-1 backdrop-blur sm:block">
        <Switch checked={autoAdvance} onChange={(v) => update({ feedAutoAdvance: v })} label="Auto-next" />
      </div>
    </div>
  );
}

function CardHeader({ n, puzzle, done, toMove }: { n: number; puzzle: PuzzleRecord; done: boolean; toMove: string }) {
  return (
    <div className="flex w-full items-center justify-between gap-2 text-xs">
      <span className="rounded-full bg-surface-2 px-2.5 py-1 font-bold text-ink-2 tabular">#{n}</span>
      <span className="truncate font-bold">{toMove}</span>
      <span className="rounded-full bg-surface-2 px-2.5 py-1 font-bold text-ink-2 tabular">{done ? puzzle.rating : '????'}</span>
    </div>
  );
}

function RailButton({ label, onClick, children, active, disabled }: { label: string; onClick: () => void; children: React.ReactNode; active?: boolean; disabled?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className={cx('rail-btn flex flex-col items-center gap-1 text-2xs font-bold text-ink-2 disabled:opacity-40', active && 'text-ink')} aria-label={label}>
      <span className={cx('flex h-11 w-11 items-center justify-center rounded-full bg-surface-2 transition-transform active:scale-90', active && 'bg-accent text-white')}>{children}</span>
      {label}
    </button>
  );
}

function ActiveCard({
  n,
  puzzle,
  board,
  wide,
  streak,
  autoAdvance,
  onResult,
  onNext,
}: {
  n: number;
  puzzle: PuzzleRecord;
  board: number;
  wide: boolean;
  streak: number;
  autoAdvance: boolean;
  onResult: (r: SolveResult, from: { x: number; y: number }) => boolean;
  onNext: () => void;
}) {
  const [result, setResult] = useState<{ res: SolveResult; newBest: boolean; prevRun: number } | null>(null);
  const [wave, setWave] = useState<{ square: string; id: string; tone: 'win' | 'lose' } | null>(null);
  const [cardOpen, setCardOpen] = useState(true);
  const s = usePuzzleSolve({
    puzzle,
    streak,
    quiet: true,
    onResult: (res) => {
      const sq = res.square ?? 'e4';
      const at = squareCenter(s.boardEl.current, sq, s.orientation);
      const newBest = onResult(res, at);
      setResult({ res, newBest, prevRun: streak });
      setCardOpen(true);
      if (res.success) {
        setWave({ square: sq, id: `w${Date.now()}`, tone: 'win' });
        emitFx({ type: 'burst', preset: res.stars === 3 ? 'great' : 'best', x: at.x, y: at.y, scale: 1 + Math.min(0.5, res.run * 0.05) }, { type: 'sound', name: 'solve' }, { type: 'flash', tone: res.stars === 3 ? 'gold' : 'good' });
        if (feverMultiplier(res.run) > feverMultiplier(streak)) {
          const c = centerOf(s.boardEl.current);
          setTimeout(() => emitFx({ type: 'burst', preset: 'solveBig', x: c.x, y: c.y }, { type: 'label', text: `FEVER ×${feverMultiplier(res.run)}!`, x: c.x, y: c.y - 40, tone: 'gold', size: 'lg' }, { type: 'sound', name: 'levelup' }), 500);
        }
      } else {
        if (sq) setWave({ square: sq, id: `w${Date.now()}`, tone: 'lose' });
        if (streak >= 2) emitFx({ type: 'sound', name: 'mistake' });
      }
    },
  });
  const toMove = s.solver === 'w' ? 'White to move' : 'Black to move';
  const bookmark = async () => {
    const v = s.bookmarked ? 0 : 1;
    s.setBookmarked(Boolean(v));
    await applyEffects([{ kind: 'update', table: 'puzzles', key: puzzle.id, changes: { bookmarked: v } }]);
  };
  const share = () => copyText(`${location.origin}${location.pathname}#/puzzles?id=${puzzle.id}`);
  const rail = (
    <>
      <RailButton label="Hint" onClick={() => s.setHint(true)} disabled={s.done || s.hint || s.phase === 'wrong'}>
        <Lightbulb className="h-5 w-5" />
      </RailButton>
      <RailButton label="Solution" onClick={s.showSolution} disabled={s.done}>
        <Eye className="h-5 w-5" />
      </RailButton>
      <RailButton label={s.bookmarked ? 'Saved' : 'Save'} onClick={() => void bookmark()} active={s.bookmarked}>
        <Bookmark className={cx('h-5 w-5', s.bookmarked && 'fill-current')} />
      </RailButton>
      {puzzle.source !== 'personal' && (
        <RailButton label="Share" onClick={share}>
          <Share2 className="h-5 w-5" />
        </RailButton>
      )}
      <RailButton label="Next" onClick={onNext}>
        <ChevronDown className="h-5 w-5" />
      </RailButton>
    </>
  );
  // The move that was expected when the user went wrong, in SAN.
  const answer = (() => {
    const u = puzzle.solution[s.step];
    const m = u ? parseUci(u) : null;
    if (!m) return null;
    try {
      return new Chess(s.fen).move(m).san;
    } catch {
      return null;
    }
  })();
  // Not while the solution plays out: the card would cover it.
  const showCard = result && cardOpen && (s.phase === 'solved' || s.phase === 'wrong');
  const prompt = s.phase === 'checking' ? 'Checking…' : s.phase === 'solving' ? `Find the best move${puzzle.solution.length > 1 ? ` · ${Math.ceil(puzzle.solution.length / 2)} moves` : ''}` : s.phase === 'solved' ? 'Solved' : s.phase === 'shown' ? 'Solution shown' : 'Not quite';
  return (
    <div className="flex flex-col items-center gap-3 px-3 pt-14" style={{ width: board + (wide ? 150 : 24) }}>
      <div style={{ width: board }}>
        <CardHeader n={n} puzzle={puzzle} done={s.done} toMove={toMove} />
      </div>
      <div className="relative" style={{ width: board }}>
        <Board
          fen={s.fen}
          orientation={s.orientation}
          shake={s.shake}
          wave={wave}
          onElement={(el) => (s.boardEl.current = el)}
          lastMove={s.last}
          interactive={s.done || s.phase === 'checking' || showCard ? 'none' : s.orientation}
          onMove={(u) => void s.onMove(u)}
          autoShapes={s.hintShape}
        />
        {showCard && (
          <ResultCard
            res={result.res}
            phase={s.phase}
            prevRun={result.prevRun}
            newBest={result.newBest}
            answer={answer}
            autoAdvance={autoAdvance && s.phase === 'solved'}
            onNext={onNext}
            onRetry={() => {
              setCardOpen(false);
              s.retry();
            }}
            onSolution={() => {
              setCardOpen(false);
              s.showSolution();
            }}
            onLook={() => setCardOpen(false)}
          />
        )}
        {wide && <div className="absolute top-1/2 left-full ml-5 flex -translate-y-1/2 flex-col gap-3">{rail}</div>}
      </div>
      <p key={s.phase} className={cx('text-center text-md font-black', s.phase === 'solved' && 'text-good', (s.phase === 'wrong' || s.phase === 'shown') && 'text-blunder')}>
        {prompt}
      </p>
      {s.message && s.phase === 'checking' && <p className="-mt-2 max-w-md text-center text-xs text-ink-3">{s.message}</p>}
      {!wide && <div className="flex gap-4">{rail}</div>}
      {s.done && !showCard && <NextCue onNext={onNext} meta={puzzle.themes.slice(0, 3).map(themeLabel).join(' · ')} />}
    </div>
  );
}

const STAR_DELAY = 260;

function ResultCard({
  res,
  phase,
  prevRun,
  newBest,
  answer,
  autoAdvance,
  onNext,
  onRetry,
  onSolution,
  onLook,
}: {
  res: SolveResult;
  phase: string;
  prevRun: number;
  newBest: boolean;
  answer: string | null;
  autoAdvance: boolean;
  onNext: () => void;
  onRetry: () => void;
  onSolution: () => void;
  onLook: () => void;
}) {
  const [lit, setLit] = useState(0);
  const [held, setHeld] = useState(false);
  const AUTO_MS = 3200;
  useEffect(() => {
    if (!res.success) return;
    const timers = [1, 2, 3].map((k) =>
      setTimeout(() => {
        if (k <= res.stars) {
          setLit(k);
          emitFx({ type: 'sound', name: 'star', level: k });
        }
      }, 250 + k * STAR_DELAY),
    );
    return () => timers.forEach(clearTimeout);
  }, [res]);
  // The parent re-renders as XP orbs land; keep the countdown from restarting.
  const next = useRef(onNext);
  next.current = onNext;
  useEffect(() => {
    if (!autoAdvance || held) return;
    const t = setTimeout(() => next.current(), AUTO_MS);
    return () => clearTimeout(t);
  }, [autoAdvance, held]);
  const f = nextFever(res.run);
  const chips: { text: string; tone: string }[] = [];
  if (res.success) {
    chips.push({ text: `+${res.parts.base}`, tone: 'bg-surface-3 text-ink' });
    if (res.parts.fever > 1) chips.push({ text: `×${res.parts.fever} fever`, tone: 'fever-pill text-white' });
    if (res.parts.daily) chips.push({ text: `+${res.parts.daily} daily`, tone: 'bg-[#ffcf3f] text-[#2a1300]' });
    if (res.parts.milestone) chips.push({ text: `+${res.parts.milestone} run bonus`, tone: 'bg-[#ff9f1a] text-[#2a1300]' });
  }
  const C = 2 * Math.PI * 15;
  return (
    <div
      className="result-card absolute inset-x-2 bottom-2 z-20 rounded-2xl border border-rule-strong bg-[rgba(16,13,38,0.92)] p-3 shadow-[0_10px_40px_rgba(0,0,0,0.5)] backdrop-blur sm:inset-x-4 sm:bottom-4 sm:p-4"
      onPointerDown={() => setHeld(true)}
      role="status"
    >
      {res.success ? (
        <>
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-1" aria-label={`${res.stars} of 3 stars`}>
              {[1, 2, 3].map((k) => (
                <Star key={k} className={cx('star h-7 w-7 fill-current sm:h-9 sm:w-9', lit >= k && 'lit')} strokeWidth={0} />
              ))}
            </div>
            <div className="text-right leading-tight">
              <div className="text-lg font-black text-good">{res.stars === 3 ? 'Perfect!' : res.stars === 2 ? 'Nice!' : 'Solved'}</div>
              <div className="text-xs text-ink-2 tabular">
                {(res.timeMs / 1000).toFixed(1)}s{res.hintUsed ? ' · with a hint' : ''}
              </div>
            </div>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {chips.map((c, k) => (
              <span key={c.text} className={cx('chip-in rounded-full px-2.5 py-0.5 text-xs font-black tabular', c.tone)} style={{ animationDelay: `${1100 + k * 140}ms` }}>
                {c.text}
              </span>
            ))}
            <span className="chip-in ml-auto text-md font-black text-[color:var(--pink,var(--accent))] tabular" style={{ animationDelay: `${1100 + chips.length * 140}ms` }}>
              = +{res.xp} XP
            </span>
          </div>
          {newBest ? (
            <div className="best-banner mt-2 rounded-xl px-3 py-1.5 text-center text-sm font-black">New best run: {res.run} in a row!</div>
          ) : f ? (
            <div className="mt-2">
              <div className="flex justify-between text-2xs font-bold text-ink-2">
                <span>{res.run > 0 ? `${res.run} in a row` : 'Start a run'}</span>
                <span>
                  {f.need} more for <span className="text-[color:var(--pink,var(--accent))]">FEVER ×{f.multiplier}</span>
                </span>
              </div>
              <div className="mt-1 flex gap-1">
                {Array.from({ length: 5 }, (_, k) => {
                  const filled = (res.run - (f.multiplier === 3 ? 5 : 0)) > k;
                  return <span key={k} className={cx('h-1.5 flex-1 rounded-full', filled ? 'bg-gradient-to-r from-[#ff4fa3] to-[#ffcf3f]' : 'bg-surface-3')} />;
                })}
              </div>
            </div>
          ) : (
            <div className="mt-2 text-center text-xs font-black text-[#ffcf3f]">MAX FEVER ×3 — keep it going</div>
          )}
          <div className="mt-3 flex items-center gap-2">
            <button type="button" onClick={onLook} className="rounded-full px-3 py-2 text-xs font-bold text-ink-2 hover:text-ink">
              Look at the board
            </button>
            <button type="button" onClick={onNext} className="btn-primary relative ml-auto flex items-center gap-2 rounded-full bg-accent px-5 py-2 text-sm font-black text-white" autoFocus>
              {autoAdvance && !held && (
                <svg viewBox="0 0 36 36" className="countdown-ring h-5 w-5 -rotate-90" aria-hidden>
                  <circle cx="18" cy="18" r="15" fill="none" stroke="rgba(255,255,255,.3)" strokeWidth="4" />
                  <circle className="prog" cx="18" cy="18" r="15" fill="none" stroke="#fff" strokeWidth="4" strokeDasharray={C} style={{ animation: `countdown ${AUTO_MS}ms linear forwards` }} />
                </svg>
              )}
              Next puzzle
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="flex items-baseline justify-between gap-3">
            <div className="text-lg font-black text-blunder">{phase === 'shown' ? 'Solution shown' : 'Missed'}</div>
            {prevRun >= 2 && <div className="text-xs font-bold text-ink-2">Your {prevRun}-run ended</div>}
          </div>
          {phase === 'wrong' && <p className="mt-1 text-sm text-ink-2">{answer ? <>The move was <span className="font-black text-ink">{answer}</span>. Try it, or see the whole line.</> : 'Not the solution.'}</p>}
          <p className="mt-1 text-xs text-ink-3">+{res.xp} XP for trying · added to your missed puzzles for review</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {phase === 'wrong' && (
              <button type="button" onClick={onRetry} className="flex items-center gap-1.5 rounded-full bg-surface-3 px-3 py-2 text-xs font-bold">
                <RotateCcw className="h-3.5 w-3.5" /> Try again
              </button>
            )}
            {phase === 'wrong' && (
              <button type="button" onClick={onSolution} className="flex items-center gap-1.5 rounded-full bg-surface-3 px-3 py-2 text-xs font-bold">
                <Eye className="h-3.5 w-3.5" /> Solution
              </button>
            )}
            <button type="button" onClick={onNext} className="btn-primary ml-auto rounded-full bg-accent px-5 py-2 text-sm font-black text-white">
              Next puzzle
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function StaticCard({ n, item, board, onNext }: { n: number; item: FeedItem; board: number; onNext: () => void }) {
  const p = item.puzzle;
  const done = item.outcome !== null;
  const fen = done ? finalFen(p) : p.fen;
  const orientation = p.fen.split(' ')[1] === 'w' ? 'white' : 'black';
  return (
    <div className="flex flex-col items-center gap-3 px-3 pt-14">
      <div style={{ width: board }}>
        <CardHeader n={n} puzzle={p} done={done} toMove={orientation === 'white' ? 'White to move' : 'Black to move'} />
      </div>
      <div className="relative" style={{ width: board }}>
        <Board fen={fen} orientation={orientation} interactive="none" lastMove={done ? (p.solution.at(-1) ?? null) : p.lastMove} />
        {item.outcome && <OutcomeBadge outcome={item.outcome} />}
      </div>
      {done && <NextCue onNext={onNext} meta={p.themes.slice(0, 3).map(themeLabel).join(' · ')} />}
    </div>
  );
}

function OutcomeBadge({ outcome }: { outcome: Outcome }) {
  return (
    <span className={cx('absolute top-2 left-2 z-10 rounded-full px-3 py-1 text-xs font-black', outcome === 'solved' ? 'bg-[color:var(--lime,var(--good))] text-[#14210a]' : 'bg-[color:var(--pink,var(--blunder))] text-white')}>
      {outcome === 'solved' ? 'Solved' : 'Missed'}
    </span>
  );
}

function NextCue({ onNext, meta }: { onNext: () => void; meta: string }) {
  return (
    <button type="button" onClick={onNext} className="next-cue flex flex-col items-center text-xs font-bold text-ink-2">
      {meta && <span className="mb-1 text-ink-3">{meta}</span>}
      <span>Next puzzle</span>
      <ChevronDown className="h-6 w-6" />
    </button>
  );
}
