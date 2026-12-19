import Dexie, { type Table } from 'dexie';
import type {
  GameRecord, PositionIndexRecord, ReviewRecord, AnalysisSessionRecord, BookmarkRecord, RepertoireRecord, RepertoireChapterRecord,
  TrainingItemRecord, PuzzleRecord, PuzzleAttemptRecord, TrainingSessionRecord, SkillObservationRecord, StudyRecord, StudyChapterRecord,
  DailyChallengeRecord, ActivityRecord, ImportRecord, LessonProgressRecord, RatingRecord, MetaRecord, EngineCacheRecord,
} from './models';

export const SCHEMA_VERSION = 3;

/**
 * IndexedDB schema. Version history (see docs/ARCHITECTURE.md#persistence):
 *  v1  initial tables.
 *  v2  activity gains a `day` index; existing rows are backfilled from `at`
 *      using the local calendar date, and puzzle attempts gain `day` too.
 *  v3  drops the unused compound [key+userColor] index on positions, which
 *      roughly doubled the size of the largest table. No data changes.
 */
export class ChessLabDB extends Dexie {
  games!: Table<GameRecord, string>;
  positions!: Table<PositionIndexRecord, string>;
  reviews!: Table<ReviewRecord, string>;
  sessions!: Table<AnalysisSessionRecord, string>;
  bookmarks!: Table<BookmarkRecord, string>;
  repertoires!: Table<RepertoireRecord, string>;
  chapters!: Table<RepertoireChapterRecord, string>;
  trainingItems!: Table<TrainingItemRecord, string>;
  puzzles!: Table<PuzzleRecord, string>;
  puzzleAttempts!: Table<PuzzleAttemptRecord, number>;
  trainingSessions!: Table<TrainingSessionRecord, string>;
  observations!: Table<SkillObservationRecord, string>;
  studies!: Table<StudyRecord, string>;
  studyChapters!: Table<StudyChapterRecord, string>;
  daily!: Table<DailyChallengeRecord, string>;
  activity!: Table<ActivityRecord, number>;
  imports!: Table<ImportRecord, string>;
  lessons!: Table<LessonProgressRecord, string>;
  ratings!: Table<RatingRecord, string>;
  meta!: Table<MetaRecord, string>;
  engineCache!: Table<EngineCacheRecord, string>;

  constructor(name = 'chesslab') {
    super(name);
    this.version(1).stores(V1);
    this.version(2)
      .stores({ ...V1, activity: '++id, at, day, kind', puzzleAttempts: '++id, puzzleId, at, day, success, mode' })
      .upgrade(async (tx) => {
        const key = (at: number) => {
          const d = new Date(at);
          return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        };
        await tx.table('activity').toCollection().modify((r: { at: number; day?: string }) => {
          if (!r.day) r.day = key(r.at);
        });
        await tx.table('puzzleAttempts').toCollection().modify((r: { at: number; day?: string }) => {
          if (!r.day) r.day = key(r.at);
        });
      });
    this.version(3).stores({ ...V1, activity: '++id, at, day, kind', puzzleAttempts: '++id, puzzleId, at, day, success, mode', positions: 'id, key, gameId' });
  }
}

export const V1 = {
  games: 'id, white, black, dateNum, result, eco, speed, source, importId, importedAt, favorite, userColor, analysis, accuracyWhite, accuracyBlack, sample, *tags, *collections',
  positions: 'id, key, gameId, [key+userColor]',
  reviews: 'gameId, createdAt',
  sessions: 'id, updatedAt, gameId',
  bookmarks: 'id, createdAt, *tags',
  repertoires: 'id, color, updatedAt',
  chapters: 'id, repertoireId, order',
  trainingItems: 'id, kind, refId, due, positionKey, sourceGameId, suspended, *skills',
  puzzles: 'id, rating, source, packId, gameId, bookmarked, createdAt, *themes',
  puzzleAttempts: '++id, puzzleId, at, success, mode',
  trainingSessions: 'id, startedAt, planDate',
  observations: 'id, at, skill, source, refId',
  studies: 'id, updatedAt, kind, bookmarked, *tags',
  studyChapters: 'id, studyId, order',
  daily: 'date, puzzleId',
  activity: '++id, at, kind',
  imports: 'id, at',
  lessons: 'lessonId, completedAt',
  ratings: 'id, source, speed, date',
  meta: 'key',
  engineCache: 'key, createdAt',
} as const;

export const TABLES = [
  'games', 'positions', 'reviews', 'sessions', 'bookmarks', 'repertoires', 'chapters', 'trainingItems', 'puzzles', 'puzzleAttempts',
  'trainingSessions', 'observations', 'studies', 'studyChapters', 'daily', 'activity', 'imports', 'lessons', 'ratings', 'meta', 'engineCache',
] as const;
export type TableName = (typeof TABLES)[number];

export const db = new ChessLabDB();
