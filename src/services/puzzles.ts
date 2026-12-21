import { z } from 'zod';
import { db } from '@/data/db';
import { applyEffects, put, type Effect } from '@/data/effects';
import type { PuzzleAttemptRecord, PuzzleRatingState, PuzzleRecord, SkillObservationRecord, TrainingItemRecord } from '@/data/models';
import { newSrsState } from '@/domain/srs/sm2';
import { positionKey } from '@/domain/chess/position';
import { DEFAULT_GLICKO, updateGlicko } from '@/domain/rating/glicko2';
import { hashId } from '@/domain/hash';
import { dailyIndex, localDateKey } from '@/domain/daily/seed';
import { localDay } from './imports';

const ManifestSchema = z.object({
  version: z.number(),
  source: z.string(),
  sourceUrl: z.string(),
  ratingNote: z.string(),
  verification: z.string(),
  total: z.number(),
  packs: z.array(z.object({ id: z.string(), file: z.string(), label: z.string(), min: z.number(), max: z.number(), count: z.number(), themes: z.record(z.string(), z.number()) })),
});
export type PuzzleManifest = z.infer<typeof ManifestSchema>;

const PackSchema = z.object({
  band: z.string(),
  puzzles: z.array(z.tuple([z.string(), z.string(), z.string(), z.string(), z.number(), z.number(), z.string(), z.string()])),
});

let manifestPromise: Promise<PuzzleManifest> | null = null;
export function loadManifest(): Promise<PuzzleManifest> {
  manifestPromise ??= fetch(`${import.meta.env.BASE_URL}puzzles/manifest.json`)
    .then((r) => {
      if (!r.ok) throw new Error(`Puzzle list unavailable (${r.status}).`);
      return r.json();
    })
    .then((j) => ManifestSchema.parse(j))
    .catch((e) => {
      manifestPromise = null;
      throw e;
    });
  return manifestPromise;
}

/** Downloads a pack once and stores its puzzles locally. Returns the number of puzzles added. */
export async function ensurePack(packId: string): Promise<number> {
  const marker = await db.meta.get(`pack:${packId}`);
  if (marker) return 0;
  const manifest = await loadManifest();
  const pack = manifest.packs.find((p) => p.id === packId);
  if (!pack) throw new Error(`Unknown puzzle pack ${packId}.`);
  const res = await fetch(`${import.meta.env.BASE_URL}puzzles/${pack.file}`);
  if (!res.ok) throw new Error(`Could not download puzzle pack ${pack.label} (${res.status}).`);
  const parsed = PackSchema.safeParse(await res.json());
  if (!parsed.success) throw new Error('The puzzle pack is damaged.');
  const now = Date.now();
  const records: PuzzleRecord[] = parsed.data.puzzles.map(([id, fen, lastMove, solution, rating, rd, themes, opening]) => ({
    id: `li_${id}`,
    fen,
    lastMove: lastMove || null,
    solution: solution.split(' ').filter(Boolean),
    rating,
    rd: rd || 80,
    themes: themes.split(' ').filter(Boolean),
    opening: opening.split(' ').filter(Boolean),
    source: 'pack',
    packId,
    gameId: null,
    ply: null,
    createdAt: now,
    bookmarked: 0,
  }));
  const existing = new Set((await db.puzzles.bulkGet(records.map((r) => r.id))).filter(Boolean).map((r) => r!.id));
  const fresh = records.filter((r) => !existing.has(r.id));
  const r = await applyEffects([put('puzzles', ...fresh), put('meta', { key: `pack:${packId}`, value: { at: now, count: records.length } })]);
  if (!r.ok) throw new Error(r.error);
  return fresh.length;
}

export async function loadedPacks(): Promise<string[]> {
  const keys = await db.meta.where('key').startsWith('pack:').primaryKeys();
  return keys.map((k) => k.slice(5));
}

export async function getRating(): Promise<PuzzleRatingState> {
  const r = (await db.meta.get('puzzleRating'))?.value as PuzzleRatingState | undefined;
  return r ?? { ...DEFAULT_GLICKO, games: 0, updatedAt: 0 };
}

/** Picks the pack covering a rating and makes sure it and its neighbour are available. */
export async function ensurePacksFor(rating: number): Promise<void> {
  const m = await loadManifest();
  const idx = Math.max(0, m.packs.findIndex((p) => rating >= p.min && rating <= p.max));
  const wanted = [m.packs[idx], m.packs[idx + 1] ?? m.packs[idx - 1]].filter(Boolean).map((p) => p!.id);
  for (const id of wanted) await ensurePack(id);
}

async function recentIds(limit = 400): Promise<Set<string>> {
  const at = await db.puzzleAttempts.orderBy('at').reverse().limit(limit).toArray();
  return new Set(at.map((a) => a.puzzleId));
}

/**
 * Next rated puzzle: the unseen puzzle closest to the player's rating,
 * widening the window until something is found.
 */
export async function nextRatedPuzzle(rating: number, theme: string | null, exclude: ReadonlySet<string> = new Set()): Promise<PuzzleRecord | null> {
  const seen = await recentIds();
  for (const id of exclude) seen.add(id);
  for (const window of [100, 200, 400, 800, 3000]) {
    const list = await db.puzzles.where('rating').between(rating - window, rating + window, true, true).filter((p) => p.source === 'pack' && !seen.has(p.id) && (!theme || p.themes.includes(theme))).limit(60).toArray();
    if (list.length) return list[Math.floor(Math.random() * list.length)]!;
  }
  return null;
}

export async function dailyPuzzle(date = new Date()): Promise<PuzzleRecord | null> {
  await ensurePack('b1');
  const pool = await db.puzzles.where('packId').equals('b1').sortBy('id');
  const i = dailyIndex(localDateKey(date), pool.length);
  return i >= 0 ? pool[i]! : null;
}

export const THEME_LABEL: Record<string, string> = {
  fork: 'Fork', pin: 'Pin', skewer: 'Skewer', discoveredAttack: 'Discovered attack', doubleCheck: 'Double check', deflection: 'Deflection',
  decoy: 'Decoy', attraction: 'Attraction', overloading: 'Overloading', removingTheDefender: 'Removing the defender', capturingDefender: 'Capturing the defender',
  backRankMate: 'Back-rank mate', smotheredMate: 'Smothered mate', intermezzo: 'Zwischenzug', promotion: 'Promotion', sacrifice: 'Sacrifice',
  defensiveMove: 'Defensive move', quietMove: 'Quiet move', mateIn1: 'Mate in one', mateIn2: 'Mate in two', mateIn3: 'Mate in three', mate: 'Checkmate',
  rookEndgame: 'Rook endgame', endgame: 'Endgame', middlegame: 'Middlegame', opening: 'Opening', hangingPiece: 'Hanging piece', personal: 'From your games',
  doubleAttack: 'Double attack', advancedPawn: 'Advanced pawn', trappedPiece: 'Trapped piece', kingsideAttack: 'Kingside attack', queensideAttack: 'Queenside attack',
};

export function themeLabel(t: string): string {
  return THEME_LABEL[t] ?? t.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
}

export interface AttemptInput {
  puzzle: PuzzleRecord;
  success: boolean;
  timeMs: number;
  hintUsed: boolean;
  mode: PuzzleAttemptRecord['mode'];
  rated: boolean;
}

/** Records an attempt, updates the ChessLab puzzle rating for rated attempts, and logs skill observations. */
export async function recordAttempt(a: AttemptInput): Promise<{ before: number; after: number | null }> {
  const state = await getRating();
  const now = Date.now();
  const doRate = a.rated && !a.hintUsed && a.puzzle.source !== 'personal' && a.puzzle.rating > 0;
  const next = doRate ? updateGlicko(state, { rating: a.puzzle.rating, rd: a.puzzle.rd || 80 }, a.success ? 1 : 0) : null;
  const attempt: PuzzleAttemptRecord = {
    puzzleId: a.puzzle.id,
    at: now,
    day: localDay(),
    success: a.success ? 1 : 0,
    timeMs: a.timeMs,
    hintUsed: a.hintUsed ? 1 : 0,
    mode: a.mode,
    ratingBefore: doRate ? state.rating : null,
    ratingAfter: next?.rating ?? null,
    puzzleRating: a.puzzle.rating,
    themes: a.puzzle.themes,
  };
  const obs: SkillObservationRecord[] = a.puzzle.themes
    .filter((t) => !['middlegame', 'endgame', 'opening', 'short', 'long', 'oneMove', 'veryLong', 'crushing', 'advantage', 'master', 'personal'].includes(t))
    .map((t) => ({ id: hashId('ob', `pz:${a.puzzle.id}:${now}:${t}`), at: now, skill: `tactic.${t}`, outcome: a.success ? 1 : 0, weight: 1, source: 'puzzle', refId: a.puzzle.id, ply: null, detail: a.mode }));
  const effects: Effect[] = [
    put('puzzleAttempts', attempt),
    put('observations', ...obs),
    put('activity', { at: now, day: localDay(), kind: 'puzzle', seconds: Math.round(a.timeMs / 1000), refId: a.puzzle.id }),
  ];
  if (next) effects.push(put('meta', { key: 'puzzleRating', value: { ...next, games: state.games + 1, updatedAt: now } satisfies PuzzleRatingState }));
  await applyEffects(effects);
  return { before: state.rating, after: next?.rating ?? null };
}

/** Adds a missed puzzle to the spaced-repetition queue (once). */
export async function scheduleMissed(p: PuzzleRecord) {
  const now = Date.now();
  const item: TrainingItemRecord = {
    id: hashId('ti', `puzzle:${p.id}`), kind: 'puzzle', refId: p.id, nodeId: null, positionKey: positionKey(p.fen), fen: p.fen, answers: [p.solution[0]!], context: [],
    label: `Missed puzzle: ${p.themes.slice(0, 2).map(themeLabel).join(', ')}`, skills: p.themes.map((t) => `tactic.${t}`), srs: newSrsState(now), due: now, createdAt: now,
    sourceGameId: p.gameId, sourcePly: p.ply, suspended: 0,
  };
  const exists = await db.trainingItems.get(item.id);
  if (!exists) await applyEffects([put('trainingItems', item)]);
}

