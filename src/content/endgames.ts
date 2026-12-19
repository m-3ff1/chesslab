/** Endgame laboratory content. Explanations are original to ChessLab. */
export interface EndgameDrill {
  id: string;
  group: 'Basic mates' | 'King and pawn' | 'Rook endings' | 'Minor pieces' | 'Pawn play';
  title: string;
  fen: string;
  /** The side the user plays and what they must achieve. */
  side: 'w' | 'b';
  goal: 'win' | 'draw';
  summary: string;
  ideas: string[];
  /** Optional demonstration line (UCI) with a note per move. */
  demo?: { uci: string; note: string }[];
  /** Move limit for a win before the attempt counts as failed. */
  moveLimit: number;
}

export const ENDGAMES: EndgameDrill[] = [
  {
    id: 'kqk',
    group: 'Basic mates',
    title: 'King and queen against king',
    fen: '8/8/8/4k3/8/8/8/4K2Q w - - 0 1',
    side: 'w',
    goal: 'win',
    summary: 'Push the king to an edge with the queen, then bring your own king up for the mate.',
    ideas: [
      'Place the queen a knight’s move away from the enemy king; it shrinks the box without giving check.',
      'Each time the king steps back, follow with the queen, keeping that knight’s-move distance.',
      'Once the king is on the edge, stop. Walk your own king over before you deliver mate.',
      'Watch for stalemate: never leave the cornered king without a legal move unless it is mate.',
    ],
    moveLimit: 20,
  },
  {
    id: 'krk',
    group: 'Basic mates',
    title: 'King and rook against king',
    fen: '8/8/8/4k3/8/8/8/R3K3 w - - 0 1',
    side: 'w',
    goal: 'win',
    summary: 'The rook cuts the king off along a rank or file; your king takes the opposition to force it back.',
    ideas: [
      'Use the rook to build a fence the enemy king cannot cross.',
      'Bring your king in front of the enemy king with one square between them (opposition), then check with the rook to push it back one row.',
      'If the rook is attacked, move it to the far side along the same line so the fence stays.',
      'Spend a waiting rook move when you need the enemy king to step into opposition.',
    ],
    moveLimit: 35,
  },
  {
    id: 'kpk-sixth',
    group: 'King and pawn',
    title: 'King on the sixth rank ahead of the pawn',
    fen: '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1',
    side: 'w',
    goal: 'win',
    summary: 'With your king on the sixth rank in front of a centre pawn, the pawn queens no matter who is to move.',
    ideas: [
      'Do not push the pawn yet. Step the king to the side (Kf6 or Kd6) to keep the enemy king out of the queening square’s path.',
      'Push the pawn only when your king already controls the square in front of it.',
      'Beware of stalemate when the pawn reaches the seventh with the defending king in front.',
    ],
    demo: [
      { uci: 'e6f6', note: 'Sidestep rather than pushing: the king guards e7 and f7.' },
      { uci: 'e8f8', note: 'Black keeps the opposition as best it can.' },
      { uci: 'e5e6', note: 'Now the pawn advances under the king’s protection.' },
      { uci: 'f8e8', note: '' },
      { uci: 'e6e7', note: 'The pawn reaches the seventh; d7 is the only square for Black.' },
      { uci: 'e8d7', note: '' },
      { uci: 'f6f7', note: 'The king covers e8 and the pawn queens next move.' },
    ],
    moveLimit: 15,
  },
  {
    id: 'kpk-opposition-defence',
    group: 'King and pawn',
    title: 'Holding the draw with the opposition',
    fen: '4k3/8/8/4K3/4P3/8/8/8 b - - 0 1',
    side: 'b',
    goal: 'draw',
    summary: 'The defender draws by keeping the opposition: kings facing each other with one square between, the attacker to move.',
    ideas: [
      'Move straight in front of the pawn’s path and face the enemy king (here 1…Ke7).',
      'When the attacker sidesteps, sidestep the same way to keep facing him.',
      'When the pawn finally arrives on the seventh, go to the queening square; it is stalemate or the pawn falls.',
      'Never step back diagonally when you can step straight back: straight back keeps the opposition available.',
    ],
    moveLimit: 50,
  },
  {
    id: 'square',
    group: 'Pawn play',
    title: 'The square of the pawn',
    fen: '8/5k2/8/8/P7/8/6K1/8 w - - 0 1',
    side: 'w',
    goal: 'win',
    summary: 'Draw the square from the pawn to its queening rank. If the defending king cannot step inside it, the pawn runs through alone.',
    ideas: [
      'The square here runs from a5 to d8 once the pawn moves: the black king on f7 is two files too far away.',
      'Push immediately. Every king move gives the defender a tempo to enter the square.',
    ],
    moveLimit: 12,
  },
  {
    id: 'breakthrough',
    group: 'Pawn play',
    title: 'Three pawns against three: the breakthrough',
    fen: '8/ppp5/8/PPP5/8/8/8/k6K w - - 0 1',
    side: 'w',
    goal: 'win',
    summary: 'With pawns facing each other on the fifth rank, a sacrifice in the middle creates an unstoppable passed pawn.',
    ideas: [
      'Push the middle pawn first (b6). Whichever pawn takes it, the neighbouring pawn advances and the other recaptures-forward.',
      'Calculate before you start: the kings must be too far away to interfere.',
    ],
    demo: [
      { uci: 'b5b6', note: 'The breakthrough sacrifice.' },
      { uci: 'c7b6', note: 'If 1…axb6 2.c6! bxc6 3.a6 and the a-pawn queens.' },
      { uci: 'a5a6', note: 'Now the a-pawn is attacked only by b7, which must take.' },
      { uci: 'b7a6', note: '' },
      { uci: 'c5c6', note: 'And the c-pawn walks through.' },
    ],
    moveLimit: 12,
  },
  {
    id: 'lucena',
    group: 'Rook endings',
    title: 'Lucena position: building a bridge',
    fen: '1K6/1P1k4/8/8/8/8/r7/2R5 w - - 0 1',
    side: 'w',
    goal: 'win',
    summary: 'Your king is in front of its pawn on the seventh, shut in by checks. Use your rook as a shield on the fourth rank.',
    ideas: [
      'First drive the defending king one more file away with a rook check (Rd1+).',
      'Lift your rook to the fourth rank (Rd4): it will block the checks later.',
      'Walk the king out toward the rook, and when the checks start, interpose the rook.',
    ],
    demo: [
      { uci: 'c1d1', note: 'Check, pushing the king away from the pawn.' },
      { uci: 'd7e7', note: '' },
      { uci: 'd1d4', note: 'The bridge: the rook goes to the fourth rank.' },
      { uci: 'a2a1', note: 'Black waits.' },
      { uci: 'b8c7', note: 'The king steps out.' },
      { uci: 'a1c1', note: 'Check.' },
      { uci: 'c7b6', note: '' },
      { uci: 'c1b1', note: 'Check.' },
      { uci: 'b6c6', note: '' },
      { uci: 'b1c1', note: 'Check.' },
      { uci: 'c6b5', note: '' },
      { uci: 'c1b1', note: 'Check.' },
      { uci: 'd4b4', note: 'The rook blocks the check; the pawn will queen.' },
    ],
    moveLimit: 30,
  },
  {
    id: 'philidor',
    group: 'Rook endings',
    title: 'Philidor position: the third-rank defence',
    fen: '4k3/R7/1r6/4P3/4K3/8/8/8 b - - 0 1',
    side: 'b',
    goal: 'draw',
    summary: 'Keep your rook on your third rank so the attacking king cannot advance. When the pawn steps forward, check from behind.',
    ideas: [
      'Leave the rook on the sixth rank (your third) and simply wait with it along that rank.',
      'As soon as the pawn moves to e6, the white king has no shelter: drop the rook to the first rank and check from behind.',
      'Keep your king on the queening square or next to it.',
    ],
    moveLimit: 50,
  },
  {
    id: 'wrong-bishop',
    group: 'Minor pieces',
    title: 'Wrong-coloured bishop and rook pawn',
    fen: '7k/8/8/6KP/8/8/8/3B4 b - - 0 1',
    side: 'b',
    goal: 'draw',
    summary: 'A bishop that cannot control the queening corner cannot drive the king out. Reach the corner and stay there.',
    ideas: [
      'The queening square h8 is dark; the bishop runs on light squares, so it can never cover h8.',
      'Shuffle between h8 and g8 (or g7). Stalemate tricks are White’s only resource, and none of them work.',
    ],
    moveLimit: 50,
  },
];
