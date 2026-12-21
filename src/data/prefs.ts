import { z } from 'zod';

export const PrefsSchema = z.object({
  version: z.literal(1).default(1),
  /** 'arcade' is the default look; system/light/dark are the original quiet design. */
  theme: z.enum(['arcade', 'system', 'light', 'dark']).default('arcade'),
  /** Bumped when the default look changes, so stored defaults can follow. */
  designVersion: z.number().default(2),
  boardTheme: z.string().default('nebula'),
  pieceSet: z.string().default('cburnett'),
  animationMs: z.number().int().min(0).max(600).default(180),
  showCoordinates: z.boolean().default(true),
  showLegalMoves: z.boolean().default(true),
  autoQueen: z.boolean().default(false),
  showEvalBar: z.boolean().default(true),
  showBestArrow: z.boolean().default(true),
  sound: z.boolean().default(true),
  /** Particle effects and celebrations. 'reduced' keeps labels and sounds but no particles or motion. */
  effects: z.enum(['full', 'reduced', 'off']).default('full'),
  /** Scroll to the next puzzle in the feed shortly after a solve. */
  feedAutoAdvance: z.boolean().default(true),
  /** Live move grading while playing the computer and in analysis. */
  coach: z.boolean().default(true),
  engine: z
    .object({
      threads: z.number().int().min(1).max(32).default(1),
      hashMb: z.number().int().min(1).max(512).default(32),
      multipv: z.number().int().min(1).max(5).default(3),
      analysisDepth: z.number().int().min(8).max(40).default(22),
    })
    .default({ threads: 1, hashMb: 32, multipv: 3, analysisDepth: 22 }),
  review: z
    .object({ preset: z.enum(['fast', 'standard', 'deep']).default('standard') })
    .default({ preset: 'standard' }),
  usernames: z
    .object({
      lichess: z.string().max(40).default(''),
      chesscom: z.string().max(40).default(''),
      other: z.array(z.string().max(60)).max(10).default([]),
    })
    .default({ lichess: '', chesscom: '', other: [] }),
  training: z
    .object({
      dailyMinutes: z.union([z.literal(5), z.literal(15), z.literal(30), z.literal(60)]).default(15),
      goals: z.array(z.enum(['tactics', 'openings', 'endgames', 'calculation', 'fewer-blunders'])).default([]),
    })
    .default({ dailyMinutes: 15, goals: [] }),
  onboarded: z.boolean().default(false),
  lastBackupAt: z.number().nullable().default(null),
  backupReminderDays: z.number().int().min(0).max(365).default(14),
  sidebarCollapsed: z.boolean().default(false),
});

export type Prefs = z.infer<typeof PrefsSchema>;

export const DEFAULT_PREFS: Prefs = PrefsSchema.parse({});

/** Validates stored or imported preferences, falling back field-by-field to defaults. */
/**
 * Version 2 made the Arcade look the default. Settings saved before then
 * that were still on the old defaults move to it; an explicit choice of
 * light or dark, or of another board, is kept.
 */
export function migratePrefs(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object') return raw;
  const o = { ...(raw as Record<string, unknown>) };
  if (typeof o.designVersion === 'number' && o.designVersion >= 2) return o;
  if (o.theme === undefined || o.theme === 'system') o.theme = 'arcade';
  if (o.boardTheme === undefined || o.boardTheme === 'slate') o.boardTheme = 'nebula';
  o.designVersion = 2;
  return o;
}

export function parsePrefs(input: unknown): Prefs {
  const raw = migratePrefs(input);
  const r = PrefsSchema.safeParse(raw ?? {});
  if (r.success) return r.data;
  // Keep what we can: drop invalid top-level keys one at a time.
  const obj = typeof raw === 'object' && raw ? { ...(raw as Record<string, unknown>) } : {};
  for (const issue of r.error.issues) delete obj[String(issue.path[0])];
  const again = PrefsSchema.safeParse(obj);
  return again.success ? again.data : DEFAULT_PREFS;
}

export function usernamesOf(p: Prefs): string[] {
  return [p.usernames.lichess, p.usernames.chesscom, ...p.usernames.other].map((s) => s.trim()).filter(Boolean);
}

export const REVIEW_LIMITS: Record<Prefs['review']['preset'], { depth: number; movetime: number; label: string }> = {
  fast: { depth: 10, movetime: 250, label: 'Fast — depth 10 or 0.25 s per position' },
  standard: { depth: 14, movetime: 600, label: 'Standard — depth 14 or 0.6 s per position' },
  deep: { depth: 18, movetime: 2000, label: 'Deep — depth 18 or 2 s per position' },
};
