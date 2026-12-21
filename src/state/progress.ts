import { create } from 'zustand';
import { db } from '@/data/db';
import { applyEffects, put } from '@/data/effects';
import { award as awardXp, EMPTY_PROGRESS, parseProgress, recordCombo, type Progress, type XpEvent } from '@/domain/progress/xp';
import { localDay } from '@/services/imports';
import { emitFx } from '@/fx/bus';

export const PROGRESS_KEY = 'progress';

interface ProgressState {
  progress: Progress;
  loaded: boolean;
  /** Set when a level was just reached; the level-up overlay clears it. */
  levelUp: { from: number; to: number; at: number } | null;
  load: () => Promise<void>;
  award: (e: XpEvent) => number;
  combo: (n: number) => void;
  dismissLevelUp: () => void;
}

/** One queue so concurrent awards are written in order. */
let writing: Promise<unknown> = Promise.resolve();
const save = (p: Progress) => {
  writing = writing.then(() => applyEffects([put('meta', { key: PROGRESS_KEY, value: p })])).catch(() => undefined);
};

export const useProgress = create<ProgressState>((set, get) => ({
  progress: EMPTY_PROGRESS,
  loaded: false,
  levelUp: null,
  load: async () => {
    let raw: unknown = null;
    try {
      raw = (await db.meta.get(PROGRESS_KEY))?.value ?? null;
    } catch {
      raw = null;
    }
    set({ progress: parseProgress(raw), loaded: true });
  },
  award: (e) => {
    const r = awardXp(get().progress, e, localDay());
    set({ progress: r.progress, levelUp: r.levelUp ? { ...r.levelUp, at: Date.now() } : get().levelUp });
    save(r.progress);
    if (r.levelUp) emitFx({ type: 'sound', name: 'levelup' });
    return r.gained;
  },
  combo: (n) => {
    const p = get().progress;
    const next = recordCombo(p, n);
    if (next !== p) {
      set({ progress: next });
      save(next);
    }
  },
  dismissLevelUp: () => set({ levelUp: null }),
}));
