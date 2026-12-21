export interface BoardTheme {
  id: string;
  name: string;
  light: string;
  dark: string;
  lastMove: string;
}

export const BOARD_THEMES: BoardTheme[] = [
  { id: 'nebula', name: 'Nebula', light: '#c7bcf0', dark: '#7a5fcf', lastMove: 'rgba(255, 79, 163, 0.42)' },
  { id: 'synth', name: 'Synthwave', light: '#9fd6e8', dark: '#3d6f9e', lastMove: 'rgba(182, 255, 59, 0.42)' },
  { id: 'slate', name: 'Slate', light: '#d9dfd4', dark: '#7f9588', lastMove: 'rgba(214, 196, 92, 0.5)' },
  { id: 'walnut', name: 'Walnut', light: '#e6d4b6', dark: '#a87e56', lastMove: 'rgba(196, 200, 80, 0.5)' },
  { id: 'vinyl', name: 'Club vinyl', light: '#eaecd5', dark: '#6f8e5d', lastMove: 'rgba(214, 214, 80, 0.55)' },
  { id: 'print', name: 'Print', light: '#e7e9ee', dark: '#8b98ae', lastMove: 'rgba(220, 196, 90, 0.5)' },
  { id: 'graphite', name: 'Graphite', light: '#b9bfbb', dark: '#6b726e', lastMove: 'rgba(200, 186, 90, 0.55)' },
];

export interface PieceSet {
  id: string;
  name: string;
  author: string;
  license: string;
}

export const PIECE_SETS: PieceSet[] = [
  { id: 'cburnett', name: 'Cburnett', author: 'Colin M.L. Burnett', license: 'GPL-2.0-or-later' },
  { id: 'merida', name: 'Merida', author: 'Armando Hernández Marroquín', license: 'GPL-2.0-or-later' },
  { id: 'mpchess', name: 'MPChess', author: 'Maxime Chupin', license: 'GPL-3.0-or-later' },
  { id: 'chessnut', name: 'Chessnut', author: 'Alexis Luengas', license: 'Apache-2.0' },
  { id: 'fantasy', name: 'Fantasy', author: 'Maurizio Monge', license: 'MIT' },
];

export function boardImage(t: BoardTheme): string {
  let rects = '';
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) if ((r + f) % 2 === 1) rects += `<rect x="${f}" y="${r}" width="1" height="1"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8" shape-rendering="crispEdges"><rect width="8" height="8" fill="${t.light}"/><g fill="${t.dark}">${rects}</g></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

export function themeById(id: string): BoardTheme {
  return BOARD_THEMES.find((t) => t.id === id) ?? BOARD_THEMES[0]!;
}

const ROLE: Record<string, string> = { king: 'K', queen: 'Q', rook: 'R', bishop: 'B', knight: 'N', pawn: 'P' };

/** CSS that maps chessground piece elements to the chosen SVG set. */
export function pieceCss(setId: string): string {
  const base = `${import.meta.env.BASE_URL}pieces/${setId}`;
  let css = '';
  for (const [role, letter] of Object.entries(ROLE)) {
    css += `.cl-board piece.white.${role}{background-image:url("${base}/w${letter}.svg")}`;
    css += `.cl-board piece.black.${role}{background-image:url("${base}/b${letter}.svg")}`;
  }
  return css;
}

export function pieceUrl(setId: string, color: 'w' | 'b', role: string): string {
  return `${import.meta.env.BASE_URL}pieces/${setId}/${color}${role.toUpperCase()}.svg`;
}
