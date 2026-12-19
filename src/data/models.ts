import type { MoveTree } from '@/domain/tree/moveTree';
import type { SrsState } from '@/domain/srs/sm2';
import type { Score } from '@/domain/eval/score';
import type { MoveClass } from '@/domain/eval/accuracy';
import type { Glicko } from '@/domain/rating/glicko2';
import type { GameResult } from '@/domain/pgn/parse';
import type { Color, GamePhase } from '@/domain/chess/position';

/** Canonical stored records. Derived analytics are computed from these, not stored, unless noted. */

export type GameSource = 'file' | 'paste' | 'lichess' | 'chesscom' | 'played' | 'sample';

export interface GameRecord {
  id: string;
  white: string;
  black: string;
  whiteElo: number | null;
  blackElo: number | null;
  result: GameResult;
  /** ISO-like date from the PGN (YYYY.MM.DD, may contain ??). */
  date: string;
  /** Sortable numeric date (YYYYMMDD) or 0 when unknown. */
  dateNum: number;
  event: string;
  site: string;
  eco: string;
  opening: string;
  timeControl: string;
  /** Category derived from TimeControl when present. */
  speed: 'bullet' | 'blitz' | 'rapid' | 'classical' | 'correspondence' | 'unknown';
  plies: number;
  startFen: string;
  /** Main line in UCI, space separated. */
  mainline: string;
  /** Original PGN text exactly as imported. */
  pgn: string;
  headers: Record<string, string>;
  source: GameSource;
  sourceId: string | null;
  importId: string | null;
  importedAt: number;
  tags: string[];
  collections: string[];
  favorite: 0 | 1;
  /** Colour played by the user, from configured usernames; null when not the user's game. */
  userColor: Color | null;
  analysis: 'none' | 'queued' | 'done' | 'failed';
  /**
   * Cached summary of the stored review (documented cache: invalidated and
   * recomputed whenever the review record is written or deleted).
   */
  accuracyWhite: number | null;
  accuracyBlack: number | null;
  mistakeCount: number | null;
  sample: 0 | 1;
}

export interface PositionIndexRecord {
  id: string; // gameId:ply
  key: string; // hash of positionKey
  gameId: string;
  ply: number;
  move: string; // uci played from this position ('' at game end)
  san: string;
  result: GameResult;
  userColor: Color | null;
  sideToMove: Color;
}

export interface MoveReview {
  ply: number;
  san: string;
  uci: string;
  mover: Color;
  fenBefore: string;
  fenAfter: string;
  before: Score;
  after: Score;
  bestUci: string | null;
  bestSan: string | null;
  bestLine: string[];
  replyLine: string[];
  winLoss: number;
  cpLoss: number;
  accuracy: number;
  classification: MoveClass;
  phase: GamePhase;
  explanation: string | null;
  motifs: string[];
  depth: number;
  clock: number | null;
  timeSpent: number | null;
}

export interface ReviewRecord {
  gameId: string;
  createdAt: number;
  engine: string;
  limits: string;
  moves: MoveReview[];
  accuracy: Record<Color, number | null>;
  acpl: Record<Color, number | null>;
  phaseAccuracy: Record<Color, Record<GamePhase, number | null>>;
  counts: Record<Color, Record<MoveClass, number>>;
  turningPoints: number[];
  openingDeviationPly: number | null;
  openingName: string | null;
  evals: Score[];
}

export interface AnalysisSessionRecord {
  id: string;
  name: string;
  tree: MoveTree;
  currentNode: string;
  gameId: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface BookmarkRecord {
  id: string;
  fen: string;
  note: string;
  tags: string[];
  createdAt: number;
}

export interface RepertoireRecord {
  id: string;
  name: string;
  color: Color;
  createdAt: number;
  updatedAt: number;
}

export interface RepertoireChapterRecord {
  id: string;
  repertoireId: string;
  name: string;
  order: number;
  tree: MoveTree;
  /** Preferred response per node is the first child at the user's turn. */
  updatedAt: number;
}

export type TrainingKind = 'repertoire' | 'mistake' | 'puzzle' | 'endgame';

export interface TrainingItemRecord {
  id: string;
  kind: TrainingKind;
  /** repertoire: chapterId; mistake: gameId; puzzle: puzzleId; endgame: positionId */
  refId: string;
  nodeId: string | null;
  positionKey: string;
  fen: string;
  /** Accepted answers in UCI. For mistakes: engine best plus moves within tolerance. */
  answers: string[];
  /** Moves leading to the position, for context replay (UCI). */
  context: string[];
  label: string;
  skills: string[];
  srs: SrsState;
  due: number;
  createdAt: number;
  sourceGameId: string | null;
  sourcePly: number | null;
  suspended: 0 | 1;
}

export interface PuzzleRecord {
  id: string;
  fen: string;
  lastMove: string | null;
  solution: string[];
  rating: number;
  rd: number;
  themes: string[];
  opening: string[];
  source: 'pack' | 'personal' | 'lichess-api';
  packId: string | null;
  gameId: string | null;
  ply: number | null;
  createdAt: number;
  bookmarked: 0 | 1;
}

export interface PuzzleAttemptRecord {
  id?: number;
  puzzleId: string;
  at: number;
  day: string;
  success: 0 | 1;
  timeMs: number;
  hintUsed: 0 | 1;
  mode: 'rated' | 'theme' | 'streak' | 'timed' | 'daily' | 'review' | 'personal';
  ratingBefore: number | null;
  ratingAfter: number | null;
  puzzleRating: number;
  themes: string[];
}

export interface TrainingSessionRecord {
  id: string;
  startedAt: number;
  endedAt: number | null;
  plannedMinutes: number;
  planDate: string;
  completed: number;
  correct: number;
  itemIds: string[];
}

export interface SkillObservationRecord {
  id: string;
  at: number;
  skill: string;
  /** 1 = handled correctly, 0 = failed. */
  outcome: 0 | 1;
  weight: number;
  source: 'game' | 'puzzle' | 'repertoire' | 'endgame' | 'lesson';
  refId: string;
  ply: number | null;
  detail: string;
}

export interface StudyRecord {
  id: string;
  name: string;
  description: string;
  kind: 'opening' | 'tactics' | 'endgame' | 'general';
  tags: string[];
  bookmarked: 0 | 1;
  createdAt: number;
  updatedAt: number;
}

export interface StudyLink {
  type: 'game' | 'puzzle' | 'repertoire' | 'chapter' | 'review';
  id: string;
  ply?: number;
  label: string;
}

export interface StudyChapterRecord {
  id: string;
  studyId: string;
  name: string;
  order: number;
  tree: MoveTree;
  notes: string;
  orientation: Color;
  links: StudyLink[];
  updatedAt: number;
}

export interface DailyChallengeRecord {
  date: string;
  puzzleId: string;
  solved: 0 | 1;
  attempts: number;
  completedAt: number | null;
}

export interface ActivityRecord {
  id?: number;
  at: number;
  day: string;
  kind: 'puzzle' | 'review' | 'repertoire' | 'training' | 'lesson' | 'game' | 'endgame' | 'study' | 'import';
  seconds: number;
  refId: string | null;
}

export interface ImportRecord {
  id: string;
  at: number;
  source: GameSource;
  label: string;
  total: number;
  added: number;
  duplicates: number;
  errors: { index: number; message: string }[];
}

export interface LessonProgressRecord {
  lessonId: string;
  viewedSteps: number;
  totalSteps: number;
  checksPassed: number;
  checksTotal: number;
  completedAt: number | null;
  demonstratedAt: number | null;
}

export interface RatingRecord {
  id: string; // source:speed:date
  source: 'lichess' | 'chesscom';
  speed: string;
  date: number;
  rating: number;
}

export interface MetaRecord {
  key: string;
  value: unknown;
}

export interface PuzzleRatingState extends Glicko {
  games: number;
  updatedAt: number;
}

export interface EngineCacheRecord {
  key: string;
  createdAt: number;
  snapshot: unknown;
}
