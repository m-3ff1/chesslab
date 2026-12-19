/** Standard PGN Numeric Annotation Glyphs used in the interface. */
export const NAG_SYMBOL: Record<number, string> = {
  1: '!',
  2: '?',
  3: '!!',
  4: '??',
  5: '!?',
  6: '?!',
  7: '□',
  10: '=',
  13: '∞',
  14: '⩲',
  15: '⩱',
  16: '±',
  17: '∓',
  18: '+−',
  19: '−+',
  22: '⨀',
  32: '⟳',
  36: '↑',
  40: '→',
  132: '⇆',
  146: 'N',
};

export const NAG_LABEL: Record<number, string> = {
  1: 'Good move',
  2: 'Mistake',
  3: 'Brilliant move',
  4: 'Blunder',
  5: 'Interesting move',
  6: 'Dubious move',
  7: 'Only move',
  10: 'Equal position',
  13: 'Unclear position',
  14: 'White is slightly better',
  15: 'Black is slightly better',
  16: 'White is better',
  17: 'Black is better',
  18: 'White is winning',
  19: 'Black is winning',
  22: 'Zugzwang',
  32: 'Development advantage',
  36: 'Initiative',
  40: 'Attack',
  132: 'Counterplay',
  146: 'Novelty',
};

export const SUFFIX_TO_NAG: Record<string, number> = { '!': 1, '?': 2, '!!': 3, '??': 4, '!?': 5, '?!': 6 };

export const MOVE_NAGS = [1, 2, 3, 4, 5, 6, 7];
export const POSITION_NAGS = [10, 13, 14, 15, 16, 17, 18, 19];
