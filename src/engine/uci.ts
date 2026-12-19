import type { EngineCommand, EngineEvent, InfoLine } from './types';

export function serialize(cmd: EngineCommand): string {
  switch (cmd.kind) {
    case 'uci':
    case 'isready':
    case 'ucinewgame':
    case 'stop':
    case 'quit':
      return cmd.kind;
    case 'setoption':
      return `setoption name ${cmd.name} value ${String(cmd.value)}`;
    case 'position':
      return `position fen ${cmd.fen}${cmd.moves.length ? ` moves ${cmd.moves.join(' ')}` : ''}`;
    case 'go': {
      const l = cmd.limits;
      if (l.infinite) return 'go infinite';
      const parts = ['go'];
      if (l.depth !== undefined) parts.push(`depth ${l.depth}`);
      if (l.movetime !== undefined) parts.push(`movetime ${l.movetime}`);
      if (l.nodes !== undefined) parts.push(`nodes ${l.nodes}`);
      if (parts.length === 1) parts.push('depth 12');
      return parts.join(' ');
    }
  }
}

const INFO_INT_KEYS = new Set(['depth', 'seldepth', 'multipv', 'nodes', 'nps', 'time', 'hashfull', 'currmovenumber', 'tbhits', 'cpuload']);

function parseInfo(tokens: string[]): InfoLine {
  const info: InfoLine = { depth: null, seldepth: null, multipv: 1, rawScore: null, nodes: null, nps: null, timeMs: null, hashfull: null, pv: [], string: null };
  let i = 1;
  while (i < tokens.length) {
    const k = tokens[i]!;
    if (k === 'string') {
      info.string = tokens.slice(i + 1).join(' ');
      break;
    }
    if (k === 'pv') {
      info.pv = tokens.slice(i + 1).filter((t) => /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(t));
      break;
    }
    if (k === 'score') {
      const kind = tokens[i + 1];
      const value = Number(tokens[i + 2]);
      let bound: 'exact' | 'lower' | 'upper' = 'exact';
      let step = 3;
      if (tokens[i + 3] === 'lowerbound') {
        bound = 'lower';
        step = 4;
      } else if (tokens[i + 3] === 'upperbound') {
        bound = 'upper';
        step = 4;
      }
      if ((kind === 'cp' || kind === 'mate') && Number.isFinite(value)) info.rawScore = { kind, value, bound };
      i += step;
      continue;
    }
    if (k === 'currmove') {
      i += 2;
      continue;
    }
    if (INFO_INT_KEYS.has(k)) {
      const v = Number(tokens[i + 1]);
      if (Number.isFinite(v)) {
        if (k === 'depth') info.depth = v;
        else if (k === 'seldepth') info.seldepth = v;
        else if (k === 'multipv') info.multipv = v;
        else if (k === 'nodes') info.nodes = v;
        else if (k === 'nps') info.nps = v;
        else if (k === 'time') info.timeMs = v;
        else if (k === 'hashfull') info.hashfull = v;
      }
      i += 2;
      continue;
    }
    i++;
  }
  return info;
}

/** Parses one line of engine output into a typed event. Never throws. */
export function parseUciLine(raw: string): EngineEvent {
  const line = raw.trim();
  const tokens = line.split(/\s+/);
  switch (tokens[0]) {
    case 'uciok':
      return { type: 'uciok' };
    case 'readyok':
      return { type: 'readyok' };
    case 'id':
      if (tokens[1] === 'name' || tokens[1] === 'author') return { type: 'id', field: tokens[1], value: tokens.slice(2).join(' ') };
      return { type: 'unknown', line };
    case 'bestmove': {
      const mv = tokens[1] && tokens[1] !== '(none)' && tokens[1] !== '0000' ? tokens[1] : null;
      const pi = tokens.indexOf('ponder');
      return { type: 'bestmove', move: mv, ponder: pi > 0 ? (tokens[pi + 1] ?? null) : null };
    }
    case 'info':
      return { type: 'info', info: parseInfo(tokens) };
    case 'option': {
      const nameIdx = tokens.indexOf('name');
      const typeIdx = tokens.indexOf('type');
      if (nameIdx < 0 || typeIdx < 0) return { type: 'unknown', line };
      const pick = (key: string) => {
        const i = tokens.indexOf(key);
        return i >= 0 ? (tokens[i + 1] ?? null) : null;
      };
      const min = pick('min');
      const max = pick('max');
      return {
        type: 'option',
        name: tokens.slice(nameIdx + 1, typeIdx).join(' '),
        optionType: tokens[typeIdx + 1] ?? 'string',
        default: pick('default'),
        min: min === null ? null : Number(min),
        max: max === null ? null : Number(max),
      };
    }
    default:
      return { type: 'unknown', line };
  }
}
