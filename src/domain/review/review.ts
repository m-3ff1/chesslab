import { Chess, type Color } from 'chess.js';
import { gamePhase, opposite, parseUci, pvToSan, legalMoves, materialBalance, type GamePhase } from '../chess/position';
import { type Score, whiteWinPercent, winPercentFor } from '../eval/score';
import { classifyMove, moveAccuracy, gameAccuracy, centipawnLoss, winLoss, type MoveClass } from '../eval/accuracy';
import { forkAfterMove, loosePieces, pinsAgainst, skewerAfterMove, discoveredAttack, PIECE_NAME } from '../tactics/features';
import type { MoveReview, ReviewRecord, SkillObservationRecord } from '@/data/models';
import { hashId } from '../hash';

export interface PositionEval {
  score: Score;
  bestUci: string | null;
  pv: string[];
  depth: number;
}

export interface ReviewInput {
  gameId: string;
  startFen: string;
  moves: { uci: string; san: string; clock: number | null }[];
  /** One per position: index 0 = start, index i = after move i. */
  evals: PositionEval[];
  isBook: (fen: string) => boolean;
  openingName: string | null;
  increment: number;
  engine: string;
  limits: string;
  now: number;
}

const EMPTY_COUNTS = (): Record<MoveClass, number> => ({ book: 0, forced: 0, best: 0, excellent: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 });

/** Material change for `color` (in pawns) after playing `line` from `fen`. */
export function materialSwing(fen: string, line: readonly string[], color: Color, plies: number): number {
  const c = new Chess(fen);
  const start = materialBalance(fen) * (color === 'w' ? 1 : -1);
  let last = start;
  for (const u of line.slice(0, plies)) {
    const m = parseUci(u);
    if (!m) break;
    try {
      c.move(m);
    } catch {
      break;
    }
    last = materialBalance(c.fen()) * (color === 'w' ? 1 : -1);
  }
  return last - start;
}

const isForcing = (fen: string, uci: string) => {
  const m = parseUci(uci);
  if (!m) return false;
  try {
    const c = new Chess(fen);
    const mv = c.move(m);
    return Boolean(mv.captured) || c.inCheck() || Boolean(mv.promotion);
  } catch {
    return false;
  }
};

const sideName = (c: Color) => (c === 'w' ? 'White' : 'Black');

function describeMotif(fenBefore: string, uci: string): { motif: string | null; text: string | null } {
  const m = parseUci(uci);
  if (!m) return { motif: null, text: null };
  const c = new Chess(fenBefore);
  let mv;
  try {
    mv = c.move(m);
  } catch {
    return { motif: null, text: null };
  }
  const after = c.fen();
  if (c.isCheckmate()) return { motif: 'mate', text: `${mv.san} is checkmate` };
  const fork = forkAfterMove(after, mv.to);
  if (fork) return { motif: 'fork', text: `${mv.san} forks the ${fork.targets.map((t) => `${PIECE_NAME[t.type]} on ${t.square}`).join(' and the ')}` };
  const skewer = skewerAfterMove(after, mv.to);
  if (skewer) return { motif: 'skewer', text: `${mv.san} skewers the ${PIECE_NAME[skewer.front.type]} against the ${PIECE_NAME[skewer.back.type]} on ${skewer.back.square}` };
  const pin = pinsAgainst(after, opposite(mv.color)).find((p) => p.pinner.square === mv.to);
  if (pin) return { motif: 'pin', text: `${mv.san} pins the ${PIECE_NAME[pin.pinned.type]} on ${pin.pinned.square} to the ${PIECE_NAME[pin.behind.type]}` };
  const disc = discoveredAttack(fenBefore, uci);
  if (disc) return { motif: 'discoveredAttack', text: `${mv.san} uncovers an attack by the ${PIECE_NAME[disc.slider.type]} on the ${PIECE_NAME[disc.target.type]} on ${disc.target.square}` };
  if (mv.captured) {
    const loose = loosePieces(fenBefore, opposite(mv.color)).some((p) => p.square === mv.to);
    if (loose) return { motif: 'hangingPiece', text: `${mv.san} wins the ${PIECE_NAME[mv.captured]} on ${mv.to}, which was not adequately defended` };
  }
  if (mv.promotion) return { motif: 'promotion', text: `${mv.san} promotes` };
  return { motif: null, text: null };
}

/**
 * Deterministic explanation built only from the position, the engine lines
 * and detected features. Every sentence states what the evidence shows.
 */
export function explainMove(r: Omit<MoveReview, 'explanation' | 'motifs'>, depth: number): { text: string | null; motifs: string[] } {
  if (!['inaccuracy', 'mistake', 'blunder'].includes(r.classification)) return { text: null, motifs: [] };
  const motifs: string[] = [];
  const parts: string[] = [];
  const mover = r.mover;
  const opp = opposite(mover);
  const before = r.before;
  const after = r.after;

  // 1. Missed mate.
  if (before.kind === 'mate' && before.winner === mover && !(after.kind === 'mate' && after.winner === mover)) {
    motifs.push('missed-mate');
    parts.push(`There was a forced mate in ${before.moves}, starting with ${r.bestSan ?? 'the engine move'}.`);
  }
  // 2. Allowed mate.
  if (after.kind === 'mate' && after.winner === opp && !(before.kind === 'mate' && before.winner === opp)) {
    motifs.push('allowed-mate');
    const reply = pvToSan(r.fenAfter, r.replyLine, Math.min(6, after.moves * 2 - 1));
    parts.push(`After ${r.san}, ${sideName(opp)} has mate in ${after.moves}${reply.length ? `: ${reply.join(' ')}` : ''}.`);
  }
  // 3. The opponent's refutation wins material.
  if (!motifs.includes('allowed-mate') && r.replyLine.length > 0) {
    const swing = materialSwing(r.fenAfter, r.replyLine, mover, 6);
    if (swing <= -2) {
      motifs.push('material-loss');
      const reply = pvToSan(r.fenAfter, r.replyLine, 4);
      const m = describeMotif(r.fenAfter, r.replyLine[0]!);
      if (m.motif) motifs.push(`allowed-${m.motif}`);
      const loose = loosePieces(r.fenAfter, mover);
      if (m.motif === 'hangingPiece' || (loose.length > 0 && !m.motif)) motifs.push('hanging-piece');
      parts.push(
        `${r.san} loses material${m.text ? `: ${m.text}` : ''}. After ${reply.join(' ')}, ${sideName(mover)} is about ${Math.abs(Math.round(swing))} point${Math.abs(Math.round(swing)) === 1 ? '' : 's'} down.`,
      );
    }
  }
  // 4. The better move had a concrete point.
  if (r.bestUci && r.bestUci !== r.uci && !motifs.includes('missed-mate')) {
    const m = describeMotif(r.fenBefore, r.bestUci);
    const gain = materialSwing(r.fenBefore, r.bestLine, mover, 6);
    if (m.motif && m.motif !== 'promotion') {
      motifs.push('missed-tactic', `missed-${m.motif}`);
      parts.push(`${r.bestSan} was stronger: ${m.text}${gain >= 2 ? `, winning about ${Math.round(gain)} points of material` : ''}.`);
    } else if (gain >= 2) {
      motifs.push('missed-tactic', 'missed-material');
      parts.push(`${r.bestSan} won material: ${pvToSan(r.fenBefore, r.bestLine, 5).join(' ')}.`);
    } else if (isForcing(r.fenBefore, r.bestUci) && parts.length === 0) {
      motifs.push('missed-forcing');
      parts.push(`${r.bestSan}, a forcing move, kept the advantage: ${pvToSan(r.fenBefore, r.bestLine, 5).join(' ')}.`);
    }
  }
  // 5. Nothing tactical: report the evaluation change honestly.
  if (parts.length === 0) {
    motifs.push('positional');
    parts.push(`No immediate tactic: ${r.bestSan ?? 'the engine move'} keeps a better position (${pvToSan(r.fenBefore, r.bestLine, 5).join(' ')}).`);
  }
  const wb = winPercentFor(before, mover);
  const wa = winPercentFor(after, mover);
  parts.push(`Expected score for ${sideName(mover)} went from ${Math.round(wb)}% to ${Math.round(wa)}%.`);
  if (depth < 14 || Math.abs(r.winLoss - 12) < 2 || Math.abs(r.winLoss - 22) < 2) parts.push(`Searched to depth ${depth}; a deeper search could change this verdict.`);
  return { text: parts.join(' '), motifs: [...new Set(motifs)] };
}

export function buildReview(input: ReviewInput): ReviewRecord {
  const fens: string[] = [input.startFen];
  {
    const c = new Chess(input.startFen);
    for (const m of input.moves) {
      const p = parseUci(m.uci)!;
      c.move(p);
      fens.push(c.fen());
    }
  }
  const moves: MoveReview[] = [];
  const accs: Record<Color, number[]> = { w: [], b: [] };
  const phaseAccs: Record<Color, Record<GamePhase, number[]>> = { w: { opening: [], middlegame: [], endgame: [] }, b: { opening: [], middlegame: [], endgame: [] } };
  const cpl: Record<Color, number[]> = { w: [], b: [] };
  const counts = { w: EMPTY_COUNTS(), b: EMPTY_COUNTS() };
  let inBook = true;
  let deviation: number | null = null;
  const lastClock: Record<Color, number | null> = { w: null, b: null };

  input.moves.forEach((m, i) => {
    const fenBefore = fens[i]!;
    const fenAfter = fens[i + 1]!;
    const mover: Color = fenBefore.split(' ')[1] === 'b' ? 'b' : 'w';
    const e0 = input.evals[i]!;
    const e1 = input.evals[i + 1]!;
    const book = inBook && input.isBook(fenAfter);
    if (inBook && !book) {
      inBook = false;
      deviation = i + 1;
    }
    const legal = legalMoves(fenBefore).length;
    const loss = winLoss(e0.score, e1.score, mover);
    const classification = classifyMove({ before: e0.score, after: e1.score, mover, playedUci: m.uci, bestUci: e0.bestUci, legalMoveCount: legal, isBook: book });
    const acc = classification === 'book' || classification === 'forced' ? 100 : moveAccuracy(loss);
    const phase = gamePhase(fenBefore, i + 1);
    const spent = m.clock !== null && lastClock[mover] !== null ? Math.max(0, lastClock[mover]! - m.clock + input.increment) : null;
    lastClock[mover] = m.clock;
    const base = {
      ply: i + 1,
      san: m.san,
      uci: m.uci,
      mover,
      fenBefore,
      fenAfter,
      before: e0.score,
      after: e1.score,
      bestUci: e0.bestUci,
      bestSan: e0.bestUci ? (pvToSan(fenBefore, [e0.bestUci], 1)[0] ?? null) : null,
      bestLine: e0.pv.slice(0, 10),
      replyLine: e1.pv.slice(0, 10),
      winLoss: loss,
      cpLoss: centipawnLoss(e0.score, e1.score, mover),
      accuracy: acc,
      classification,
      phase,
      depth: Math.min(e0.depth, e1.depth),
      clock: m.clock,
      timeSpent: spent,
    };
    const ex = explainMove(base, base.depth);
    moves.push({ ...base, explanation: ex.text, motifs: ex.motifs });
    counts[mover][classification]++;
    if (classification !== 'book' && classification !== 'forced') {
      accs[mover].push(acc);
      phaseAccs[mover][phase].push(acc);
      cpl[mover].push(base.cpLoss);
    }
  });

  const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
  const swings = moves
    .map((mv, i) => ({ ply: mv.ply, d: Math.abs(whiteWinPercent(input.evals[i + 1]!.score) - whiteWinPercent(input.evals[i]!.score)) }))
    .filter((x) => x.d >= 15)
    .sort((a, b) => b.d - a.d)
    .slice(0, 5)
    .map((x) => x.ply)
    .sort((a, b) => a - b);

  return {
    gameId: input.gameId,
    createdAt: input.now,
    engine: input.engine,
    limits: input.limits,
    moves,
    accuracy: { w: gameAccuracy(accs.w), b: gameAccuracy(accs.b) },
    acpl: { w: avg(cpl.w), b: avg(cpl.b) },
    phaseAccuracy: {
      w: { opening: gameAccuracy(phaseAccs.w.opening), middlegame: gameAccuracy(phaseAccs.w.middlegame), endgame: gameAccuracy(phaseAccs.w.endgame) },
      b: { opening: gameAccuracy(phaseAccs.b.opening), middlegame: gameAccuracy(phaseAccs.b.middlegame), endgame: gameAccuracy(phaseAccs.b.endgame) },
    },
    counts,
    turningPoints: swings,
    openingDeviationPly: deviation,
    openingName: input.openingName,
    evals: input.evals.map((e) => e.score),
  };
}

/** Converts a review into skill observations for the side the user played. */
export function observationsFromReview(review: ReviewRecord, userColor: Color, timeControlBase: number | null): SkillObservationRecord[] {
  const out: SkillObservationRecord[] = [];
  const add = (skill: string, outcome: 0 | 1, mv: MoveReview, detail: string) =>
    out.push({ id: hashId('ob', `${review.gameId}:${mv.ply}:${skill}`), at: review.createdAt, skill, outcome, weight: 1, source: 'game', refId: review.gameId, ply: mv.ply, detail });
  for (const mv of review.moves) {
    if (mv.mover !== userColor || mv.classification === 'book' || mv.classification === 'forced') continue;
    const bad = mv.classification === 'mistake' || mv.classification === 'blunder';
    const ok = mv.classification === 'best' || mv.classification === 'excellent' || mv.classification === 'good';
    const winBefore = winPercentFor(mv.before, userColor);
    // Phase skills.
    if (bad || ok) add(mv.phase === 'opening' ? 'opening' : mv.phase === 'endgame' ? 'endgame' : 'middlegame', bad ? 0 : 1, mv, mv.classification);
    // Tactics found or missed: positions where the best move was tactical.
    const missedTactic = mv.motifs.find((m) => m.startsWith('missed-') && !['missed-tactic', 'missed-forcing', 'missed-material', 'missed-mate'].includes(m));
    if (missedTactic) add(`tactic.${missedTactic.slice(7)}`, 0, mv, mv.explanation ?? '');
    if (mv.motifs.includes('missed-mate')) add('tactic.mate', 0, mv, 'missed mate');
    if (mv.motifs.includes('missed-forcing') || mv.motifs.includes('missed-material')) add('forcing-moves', 0, mv, 'missed forcing move');
    if (ok && mv.bestUci === mv.uci && mv.bestLine.length && materialSwingSafe(mv) >= 2) add('forcing-moves', 1, mv, 'found the winning line');
    // Safety.
    if (mv.motifs.includes('hanging-piece')) add('hanging-pieces', 0, mv, 'left material undefended');
    if (mv.motifs.includes('allowed-mate')) add('king-safety', 0, mv, 'allowed mate');
    if (mv.motifs.some((m) => m.startsWith('allowed-') && m !== 'allowed-mate')) add('defensive-awareness', 0, mv, mv.motifs.join(','));
    if (bad && mv.motifs.includes('material-loss') && mv.replyLine.length >= 3) add('calculation', 0, mv, 'refutation was several moves deep');
    if (bad && mv.motifs.includes('positional')) add('positional', 0, mv, 'quiet mistake');
    if (ok && mv.phase === 'middlegame' && !mv.motifs.length) add('positional', 1, mv, mv.classification);
    // Conversion and defence.
    if (winBefore >= 75) add('conversion', winPercentFor(mv.after, userColor) < 60 ? 0 : 1, mv, `expected score ${Math.round(winBefore)}%`);
    if (winBefore <= 35 && (bad || ok)) add('defense', bad ? 0 : 1, mv, `expected score ${Math.round(winBefore)}%`);
    // Time management, only where clock data exists.
    if (mv.clock !== null && timeControlBase) {
      const low = mv.clock < timeControlBase * 0.1;
      if (low && (bad || ok)) add('time-management', bad ? 0 : 1, mv, `${Math.round(mv.clock)} s left`);
    }
  }
  return out;
}

function materialSwingSafe(mv: MoveReview): number {
  try {
    return materialSwing(mv.fenBefore, mv.bestLine, mv.mover, 6);
  } catch {
    return 0;
  }
}
