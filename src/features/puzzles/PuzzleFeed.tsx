import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Bookmark, ChevronDown, Eye, Lightbulb, RotateCcw, Share2, Zap } from 'lucide-react';
import { Board } from '@/board/Board';
import type { PuzzleRecord } from '@/data/models';
import { applyEffects } from '@/data/effects';
import { applyUci } from '@/domain/chess/position';
import { feverMultiplier } from '@/domain/progress/xp';
import { emitFx, centerOf } from '@/fx/bus';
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

/** Counts up to a number, for the session XP. */
function useCountUp(target: number, ms = 600): number {
  const [shown, setShown] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / ms);
      const v = Math.round(a + (target - a) * (1 - Math.pow(1 - t, 3)));
      setShown(v);
      if (t < 1) raf = requestAnimationFrame(tick);
      else from.current = target;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return shown;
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
  const xp = useProgress((s) => s.progress.xp);
  const xpAtStart = useRef<number | null>(null);
  const loaded = useProgress((s) => s.loaded);
  if (loaded && xpAtStart.current === null) xpAtStart.current = xp;
  const sessionXp = useCountUp(xpAtStart.current === null ? 0 : xp - xpAtStart.current);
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

  const onResult = useCallback(
    (i: number, res: SolveResult) => {
      const item = itemsRef.current[i];
      if (!item) return;
      setItems((it) => it.map((x, k) => (k === i ? { ...x, outcome: res.success ? 'solved' : 'failed' } : x)));
      const clean = res.success && !res.hintUsed;
      setRun((r) => {
        if (!clean && r >= 2) {
          const c = centerOf(scroller.current);
          emitFx({ type: 'label', text: `${r}-streak lost`, x: c.x, y: c.y - 120, tone: 'bad', size: 'md' });
        }
        return clean ? r + 1 : 0;
      });
      void recordAttempt({ puzzle: item.puzzle, success: res.success, timeMs: res.timeMs, hintUsed: res.hintUsed, mode: 'rated', rated: true }).then((d) => {
        if (d.after !== null) {
          setRating(d.after);
          setDelta({ diff: Math.round(d.after - d.before), key: Date.now() });
        }
      });
      if (!res.success) void scheduleMissed(item.puzzle);
      if (res.success && autoAdvance) setTimeout(() => goTo(i + 1), 1700);
    },
    [autoAdvance, goTo],
  );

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
            <span className="block text-md font-black text-[color:var(--pink,var(--accent))] tabular">+{sessionXp} XP</span>
            <span className="block text-2xs text-ink-3 tabular">{solvedCount} solved</span>
          </span>
        </div>
      </div>

      <div ref={scroller} onScroll={onScroll} className="feed-scroll h-full snap-y snap-mandatory overflow-y-auto overscroll-contain" tabIndex={-1} aria-label="Puzzle feed. Scroll or press the down arrow for the next puzzle.">
        {items.map((it, i) => (
          <section key={it.puzzle.id} data-puzzle-id={it.puzzle.id} className="relative flex h-full snap-start snap-always flex-col items-center justify-center" aria-label={`Puzzle ${i + 1}`}>
            {i === index && it.outcome === null ? (
              <ActiveCard n={i + 1} puzzle={it.puzzle} board={board} wide={wide} streak={run} onResult={(r) => onResult(i, r)} onNext={() => goTo(i + 1)} />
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

function ActiveCard({ n, puzzle, board, wide, streak, onResult, onNext }: { n: number; puzzle: PuzzleRecord; board: number; wide: boolean; streak: number; onResult: (r: SolveResult) => void; onNext: () => void }) {
  const s = usePuzzleSolve({ puzzle, onResult, streak });
  const toMove = s.solver === 'w' ? 'White to move' : 'Black to move';
  const bookmark = async () => {
    const v = s.bookmarked ? 0 : 1;
    s.setBookmarked(Boolean(v));
    await applyEffects([{ kind: 'update', table: 'puzzles', key: puzzle.id, changes: { bookmarked: v } }]);
  };
  const share = () => copyText(`${location.origin}${location.pathname}#/puzzles?id=${puzzle.id}`);
  const rail = (
    <>
      <RailButton label="Hint" onClick={() => s.setHint(true)} disabled={s.done || s.hint}>
        <Lightbulb className="h-5 w-5" />
      </RailButton>
      {s.phase === 'wrong' ? (
        <RailButton label="Retry" onClick={s.retry}>
          <RotateCcw className="h-5 w-5" />
        </RailButton>
      ) : (
        <RailButton label="Solution" onClick={s.showSolution} disabled={s.done}>
          <Eye className="h-5 w-5" />
        </RailButton>
      )}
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
  const prompt =
    s.phase === 'solved' ? 'Solved!' : s.phase === 'shown' ? 'Solution shown' : s.phase === 'wrong' ? 'Not quite. Try again' : s.phase === 'checking' ? 'Checking…' : `Find the best move${puzzle.solution.length > 1 ? ` · ${Math.ceil(puzzle.solution.length / 2)} moves` : ''}`;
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
          onElement={(el) => (s.boardEl.current = el)}
          lastMove={s.last}
          interactive={s.done || s.phase === 'checking' ? 'none' : s.orientation}
          onMove={(u) => void s.onMove(u)}
          autoShapes={s.hintShape}
        />
        {s.done && <Stamp outcome={s.phase === 'solved' ? 'solved' : 'failed'} />}
        {wide && <div className="absolute top-1/2 left-full ml-5 flex -translate-y-1/2 flex-col gap-3">{rail}</div>}
      </div>
      <p key={s.phase} className={cx('coach-verdict text-center text-md font-black', s.phase === 'solved' && 'text-good', (s.phase === 'wrong' || s.phase === 'shown') && 'text-blunder')}>
        {prompt}
      </p>
      {s.message && s.phase !== 'solved' && <p className="-mt-2 max-w-md text-center text-xs text-ink-3">{s.message}</p>}
      {!wide && <div className="flex gap-4">{rail}</div>}
      {s.done && <NextCue onNext={onNext} meta={puzzle.themes.slice(0, 3).map(themeLabel).join(' · ')} />}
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
        {item.outcome && <Stamp outcome={item.outcome} still />}
      </div>
      {done && <NextCue onNext={onNext} meta={p.themes.slice(0, 3).map(themeLabel).join(' · ')} />}
    </div>
  );
}

function Stamp({ outcome, still }: { outcome: Outcome; still?: boolean }) {
  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center" aria-hidden>
      <span className={cx('stamp', outcome === 'solved' ? 'stamp-solved' : 'stamp-failed', still && 'stamp-still')}>{outcome === 'solved' ? 'SOLVED' : 'MISSED'}</span>
    </div>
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
