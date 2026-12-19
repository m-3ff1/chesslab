import type { GameRecord } from '@/data/models';

export interface GameFilter {
  text: string;
  opponent: string;
  result: '' | 'win' | 'loss' | 'draw' | '1-0' | '0-1' | '1/2-1/2';
  color: '' | 'w' | 'b';
  speed: '' | GameRecord['speed'];
  eco: string;
  opening: string;
  from: string;
  to: string;
  minRating: number | null;
  maxRating: number | null;
  minAccuracy: number | null;
  maxAccuracy: number | null;
  minMistakes: number | null;
  analysis: '' | GameRecord['analysis'];
  favorite: boolean;
  collection: string;
  tag: string;
  mine: boolean;
}

export const EMPTY_FILTER: GameFilter = {
  text: '', opponent: '', result: '', color: '', speed: '', eco: '', opening: '', from: '', to: '', minRating: null, maxRating: null,
  minAccuracy: null, maxAccuracy: null, minMistakes: null, analysis: '', favorite: false, collection: '', tag: '', mine: false,
};

export type GameSummary = Pick<GameRecord, 'id' | 'white' | 'black' | 'whiteElo' | 'blackElo' | 'result' | 'date' | 'dateNum' | 'eco' | 'opening' | 'speed' | 'plies' | 'favorite' | 'userColor' | 'analysis' | 'accuracyWhite' | 'accuracyBlack' | 'mistakeCount' | 'tags' | 'collections' | 'timeControl' | 'source' | 'sample'>;

export function summarize(g: GameRecord): GameSummary {
  const { id, white, black, whiteElo, blackElo, result, date, dateNum, eco, opening, speed, plies, favorite, userColor, analysis, accuracyWhite, accuracyBlack, mistakeCount, tags, collections, timeControl, source, sample } = g;
  return { id, white, black, whiteElo, blackElo, result, date, dateNum, eco, opening, speed, plies, favorite, userColor, analysis, accuracyWhite, accuracyBlack, mistakeCount, tags, collections, timeControl, source, sample };
}

const dateToNum = (s: string) => (s ? Number(s.replace(/-/g, '')) : null);

export function userOutcome(g: Pick<GameRecord, 'result' | 'userColor'>): 'win' | 'loss' | 'draw' | null {
  if (!g.userColor || g.result === '*') return null;
  if (g.result === '1/2-1/2') return 'draw';
  return (g.result === '1-0') === (g.userColor === 'w') ? 'win' : 'loss';
}

export function matchesFilter(g: GameSummary, f: GameFilter): boolean {
  const t = f.text.trim().toLowerCase();
  if (t && !`${g.white} ${g.black} ${g.opening} ${g.eco}`.toLowerCase().includes(t)) return false;
  if (f.opponent) {
    const o = f.opponent.toLowerCase();
    const opp = g.userColor === 'w' ? g.black : g.userColor === 'b' ? g.white : `${g.white} ${g.black}`;
    if (!opp.toLowerCase().includes(o)) return false;
  }
  if (f.mine && !g.userColor) return false;
  if (f.color && g.userColor !== f.color) return false;
  if (f.result) {
    if (f.result === 'win' || f.result === 'loss' || f.result === 'draw') {
      if (userOutcome(g) !== f.result) return false;
    } else if (g.result !== f.result) return false;
  }
  if (f.speed && g.speed !== f.speed) return false;
  if (f.eco && !g.eco.toUpperCase().startsWith(f.eco.toUpperCase())) return false;
  if (f.opening && !g.opening.toLowerCase().includes(f.opening.toLowerCase())) return false;
  const from = dateToNum(f.from);
  const to = dateToNum(f.to);
  if (from && (g.dateNum === 0 || g.dateNum < from)) return false;
  if (to && (g.dateNum === 0 || g.dateNum > to)) return false;
  const myElo = g.userColor === 'w' ? g.whiteElo : g.userColor === 'b' ? g.blackElo : Math.max(g.whiteElo ?? 0, g.blackElo ?? 0) || null;
  if (f.minRating !== null && (myElo === null || myElo < f.minRating)) return false;
  if (f.maxRating !== null && (myElo === null || myElo > f.maxRating)) return false;
  const acc = g.userColor === 'w' ? g.accuracyWhite : g.userColor === 'b' ? g.accuracyBlack : null;
  if (f.minAccuracy !== null && (acc === null || acc < f.minAccuracy)) return false;
  if (f.maxAccuracy !== null && (acc === null || acc > f.maxAccuracy)) return false;
  if (f.minMistakes !== null && (g.mistakeCount === null || g.mistakeCount < f.minMistakes)) return false;
  if (f.analysis && g.analysis !== f.analysis) return false;
  if (f.favorite && !g.favorite) return false;
  if (f.collection && !g.collections.includes(f.collection)) return false;
  if (f.tag && !g.tags.includes(f.tag)) return false;
  return true;
}

export type SortKey = 'date' | 'white' | 'black' | 'accuracy' | 'plies';

export function sortGames(list: GameSummary[], key: SortKey, dir: 1 | -1): GameSummary[] {
  const acc = (g: GameSummary) => (g.userColor === 'w' ? g.accuracyWhite : g.userColor === 'b' ? g.accuracyBlack : g.accuracyWhite) ?? -1;
  const val = (g: GameSummary): number | string => (key === 'date' ? g.dateNum : key === 'white' ? g.white.toLowerCase() : key === 'black' ? g.black.toLowerCase() : key === 'plies' ? g.plies : acc(g));
  return [...list].sort((a, b) => {
    const x = val(a);
    const y = val(b);
    return (x < y ? -1 : x > y ? 1 : a.id < b.id ? -1 : 1) * dir;
  });
}
