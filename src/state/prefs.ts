import { create } from 'zustand';
import { db } from '@/data/db';
import { DEFAULT_PREFS, parsePrefs, type Prefs } from '@/data/prefs';
import { applyEffects, put } from '@/data/effects';
import { configureEngines } from '@/engine/pool';

interface PrefsState {
  prefs: Prefs;
  loaded: boolean;
  load: () => Promise<void>;
  update: (patch: Partial<Prefs> | ((p: Prefs) => Partial<Prefs>)) => void;
}

function applyTheme(t: Prefs['theme']) {
  if (typeof document === 'undefined') return;
  const dark = t === 'dark' || t === 'arcade' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
  document.documentElement.classList.toggle('arcade', t === 'arcade');
  try {
    localStorage.setItem('chesslab.theme', JSON.stringify(t));
  } catch {
    /* storage may be unavailable */
  }
}

export const usePrefs = create<PrefsState>((set, get) => ({
  prefs: DEFAULT_PREFS,
  loaded: false,
  load: async () => {
    let stored: unknown = null;
    try {
      stored = (await db.meta.get('prefs'))?.value ?? null;
    } catch {
      stored = null;
    }
    const prefs = parsePrefs(stored);
    set({ prefs, loaded: true });
    applyTheme(prefs.theme);
    configureEngines({ threads: prefs.engine.threads, hashMb: prefs.engine.hashMb });
  },
  update: (patch) => {
    const cur = get().prefs;
    const p = typeof patch === 'function' ? patch(cur) : patch;
    const next = parsePrefs({ ...cur, ...p });
    set({ prefs: next });
    if (next.theme !== cur.theme) applyTheme(next.theme);
    if (next.engine.threads !== cur.engine.threads || next.engine.hashMb !== cur.engine.hashMb) configureEngines({ threads: next.engine.threads, hashMb: next.engine.hashMb });
    void applyEffects([put('meta', { key: 'prefs', value: next })]);
  },
}));

if (typeof window !== 'undefined') {
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => applyTheme(usePrefs.getState().prefs.theme));
}
