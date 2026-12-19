/**
 * Chess Academy curriculum. All text is original to ChessLab. Game fragments
 * come from public-domain 19th-century games.
 */
export type LessonStep =
  | { type: 'text'; md: string }
  | { type: 'position'; fen: string; caption: string; arrows?: { from: string; to: string }[] }
  | { type: 'move'; fen: string; prompt: string; answers: string[]; explanation: string }
  | { type: 'quiz'; question: string; options: string[]; correct: number; explanation: string };

export interface Lesson {
  id: string;
  title: string;
  level: 'Beginner' | 'Intermediate' | 'Advanced';
  summary: string;
  steps: LessonStep[];
}

export const LESSONS: Lesson[] = [
  {
    id: 'rules',
    title: 'The rules that decide games',
    level: 'Beginner',
    summary: 'Check, checkmate, stalemate, castling, en passant and the draw rules.',
    steps: [
      { type: 'text', md: 'A game ends in **checkmate** when the king is attacked and has no legal way out. If the side to move has no legal move but is *not* in check, the game is a draw by **stalemate**.\n\nTwo draw rules are *claimable*: the same position three times (threefold repetition), and fifty moves by each side without a capture or pawn move. Two more end the game automatically: fivefold repetition and seventy-five moves.' },
      { type: 'position', fen: '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', caption: 'Black to move has no legal move and is not in check: stalemate, a draw.' },
      { type: 'quiz', question: 'You are a queen up and your opponent has only a king. It is their move, they are not in check, and they have no legal move. What happens?', options: ['You win', 'The game is drawn by stalemate', 'They must pass', 'You move again'], correct: 1, explanation: 'No legal move and no check is stalemate. With a big material lead, always check that the opponent still has a move.' },
      { type: 'text', md: '**En passant**: when a pawn moves two squares and lands beside an enemy pawn on its fifth rank, that enemy pawn may capture it as if it had moved one square — but only on the very next move.' },
      { type: 'move', fen: '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', prompt: 'Black has just played d7–d5. Capture en passant.', answers: ['e5d6'], explanation: 'exd6 removes the d5 pawn. Next move this right would be gone.' },
      { type: 'quiz', question: 'Which of these does NOT stop you castling?', options: ['Your king is in check', 'The rook you castle with has moved before', 'The rook is attacked', 'The square the king passes over is attacked'], correct: 2, explanation: 'Only the king’s path matters: it may not be in check, pass through check or land in check. An attacked rook can still castle.' },
    ],
  },
  {
    id: 'piece-movement',
    title: 'How the pieces move and what they are worth',
    level: 'Beginner',
    summary: 'Movement, rough values, and why the values are only a guide.',
    steps: [
      { type: 'text', md: 'A common rough scale: pawn 1, knight 3, bishop 3, rook 5, queen 9. The king is beyond value. These numbers help you judge trades quickly, but piece activity and king safety often matter more than a point of material.' },
      { type: 'position', fen: '8/8/8/3N4/8/8/8/k6K w - - 0 1', caption: 'A centralised knight attacks eight squares. On a corner square it would attack only two.' },
      { type: 'quiz', question: 'You can trade your rook for the opponent’s bishop and a pawn. On the rough scale, is that a good trade?', options: ['Yes, you gain material', 'It is even', 'No, you lose about one point', 'No, you lose about three points'], correct: 2, explanation: 'Rook 5 against bishop 3 plus pawn 1 is a one-point loss. Positional factors can justify it, but you need a reason.' },
      { type: 'move', fen: '4k3/P7/8/8/8/8/8/4K3 w - - 0 1', prompt: 'Promote the pawn to the strongest piece.', answers: ['a7a8q'], explanation: 'a8=Q also gives check along the eighth rank.' },
    ],
  },
  {
    id: 'basic-checkmates',
    title: 'Basic checkmates',
    level: 'Beginner',
    summary: 'Back-rank mate and mating with the queen.',
    steps: [
      { type: 'text', md: 'Most mates in real games use the edge of the board: the king has fewer escape squares there, and often its own pawns block the rest.' },
      { type: 'move', fen: '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', prompt: 'White to mate in one.', answers: ['a1a8'], explanation: 'Ra8 is a back-rank mate: the pawns on f7, g7 and h7 take every escape square from their own king.' },
      { type: 'move', fen: '7k/8/6K1/8/8/8/8/1Q6 w - - 0 1', prompt: 'White to mate in one.', answers: ['b1b8'], explanation: 'Qb8 covers the whole eighth rank; the white king covers g7 and h7.' },
      { type: 'quiz', question: 'How do you protect yourself against a back-rank mate?', options: ['Keep all three pawns in front of the castled king forever', 'Create an escape square, for example with h3 or g3, at a calm moment', 'Never castle', 'Keep the queen on the first rank'], correct: 1, explanation: 'A pawn move like h3 (luft) gives the king air. Do it when nothing more urgent is happening.' },
    ],
  },
  {
    id: 'tactical-motifs',
    title: 'Forks, pins and skewers',
    level: 'Beginner',
    summary: 'The three motifs behind most won material.',
    steps: [
      { type: 'text', md: '- A **fork** attacks two things at once.\n- A **pin** attacks a piece that cannot move without exposing something more valuable behind it.\n- A **skewer** attacks a valuable piece that must move, exposing something behind it.' },
      { type: 'move', fen: 'r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', prompt: 'Win the rook.', answers: ['b5c7'], explanation: 'Nc7+ forks the king and the rook on a8. The king must move, and the rook falls.' },
      { type: 'move', fen: '1q6/8/8/8/1k6/8/7R/6K1 w - - 0 1', prompt: 'Win the queen.', answers: ['h2b2'], explanation: 'Rb2+ is a skewer: the king must leave the b-file, and the rook takes the queen on b8.' },
      { type: 'position', fen: '4k3/4n3/8/8/8/8/8/4R1K1 b - - 0 1', caption: 'An absolute pin: the knight on e7 cannot legally move, because the rook would then attack the king.' },
      { type: 'quiz', question: 'A pinned piece is pinned to the queen, not the king. Can it legally move?', options: ['No, never', 'Yes, but the queen may then be lost', 'Only forward', 'Only if it captures'], correct: 1, explanation: 'A pin to the king is absolute (the move is illegal). A pin to any other piece is relative: legal, usually costly.' },
    ],
  },
  {
    id: 'loose-pieces',
    title: 'Loose pieces drop off',
    level: 'Beginner',
    summary: 'Check what is undefended before every move — yours and your opponent’s.',
    steps: [
      { type: 'text', md: 'A practical habit: before you move, list the pieces that are **not defended**, on both sides. Undefended pieces are the targets of nearly every fork and double attack.' },
      { type: 'move', fen: '4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1', prompt: 'Something is loose. Take it.', answers: ['d1d5'], explanation: 'Rxd5: the knight was attacked and had no defender.' },
      { type: 'quiz', question: 'Your knight is defended once and attacked once by a pawn. Is it safe?', options: ['Yes, it is defended', 'No: the pawn takes, you recapture, and you have given a knight for a pawn', 'Only in the endgame', 'It depends on the clock'], correct: 1, explanation: 'Defence only helps when the attacker is worth at least as much as the piece. A pawn attacking a knight wins material even against a defender.' },
    ],
  },
  {
    id: 'opening-principles',
    title: 'Opening principles',
    level: 'Beginner',
    summary: 'Centre, development, king safety — and when to break the rules.',
    steps: [
      { type: 'text', md: 'Three goals for the first ten moves:\n\n1. Put pawns or pieces in the centre (e4, d4, e5, d5).\n2. Develop knights and bishops toward the centre, usually before moving the same piece twice.\n3. Castle to get the king away from the opening files.\n\nAn early queen move is rarely good: it gets chased while the opponent develops with tempo.' },
      { type: 'move', fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', prompt: 'Play a principled developing move.', answers: ['g1f3', 'b1c3', 'f1c4', 'd2d4', 'f1b5'], explanation: 'Nf3, Nc3, Bc4 and d4 all follow the principles. Nf3 also attacks e5.' },
      { type: 'quiz', question: 'Which move breaks the opening principles most clearly after 1.e4 e5?', options: ['2.Nf3', '2.Nc3', '2.Qh5', '2.d4'], correct: 2, explanation: 'Qh5 threatens something, but the queen will be chased by ...Nc6, ...g6 and ...Nf6 while Black develops for free.' },
    ],
  },
  {
    id: 'development',
    title: 'Development and tempo',
    level: 'Intermediate',
    summary: 'Why a lead in development matters, and how it is lost.',
    steps: [
      { type: 'text', md: 'A tempo is one move. If you develop a piece while forcing the opponent to respond (with a threat), you gain a tempo. If you move a piece twice for no reason, you lose one. A lead of two or three developed pieces is often enough to open the position and attack.' },
      { type: 'position', fen: '4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 0 16', caption: 'Morphy (White), Paris 1858, before 16.Qb8+. Every white piece is active; Black’s kingside pieces never moved.' },
      { type: 'move', fen: '4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 0 16', prompt: 'Use the lead in development: White mates in two.', answers: ['b3b8'], explanation: 'Qb8+! Nxb8 Rd8#. The queen sacrifice deflects the knight, and the rook mates because Black’s bishop and rook never left home.' },
      { type: 'quiz', question: 'You are ahead in development. What usually helps you most?', options: ['Keeping the position closed', 'Opening lines, even at the cost of a pawn', 'Trading queens immediately', 'Moving pawns on the side you are not attacking'], correct: 1, explanation: 'A development lead is temporary. Open files and diagonals turn it into concrete threats before the opponent catches up.' },
    ],
  },
  {
    id: 'king-safety',
    title: 'King safety',
    level: 'Intermediate',
    summary: 'Weak squares around the king and how attacks begin.',
    steps: [
      { type: 'text', md: 'In the opening, f7 (for Black) and f2 (for White) are defended only by the king. Later, the pawns in front of a castled king matter most: every pawn move there leaves holes that cannot be repaired.' },
      { type: 'move', fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4', prompt: 'Black’s last move left f7 undefended. Punish it.', answers: ['h5f7'], explanation: 'Qxf7 is mate: the queen is protected by the bishop on c4.' },
      { type: 'quiz', question: 'Your opponent pushes the g- and h-pawns toward your castled king. What is generally the best response?', options: ['Push your own g- and h-pawns to meet them', 'Counter-attack in the centre or on the other wing', 'Move the king back to the centre', 'Do nothing'], correct: 1, explanation: 'A flank attack is best met in the centre. Pushing your own pawns in front of your king usually opens lines for the attacker.' },
    ],
  },
  {
    id: 'pawn-structures',
    title: 'Pawn structures',
    level: 'Intermediate',
    summary: 'Passed, isolated, doubled and backward pawns, and what to do with each.',
    steps: [
      { type: 'text', md: '- **Passed pawn**: no enemy pawn can stop it on its file or the files beside it. Push it when it is safe; blockade it with a piece when it is the opponent’s.\n- **Isolated pawn**: no friendly pawn on either neighbouring file. A target in the endgame, but it often gives open files for active pieces in the middlegame.\n- **Doubled pawns**: two pawns on one file. Usually a weakness, sometimes the price of an open file.' },
      { type: 'position', fen: '8/5k2/8/3p4/8/2P5/5K2/8 w - - 0 1', caption: 'Black’s d5 pawn is isolated; White’s c3 pawn controls d4, the square in front of it. Pieces love that square.' },
      { type: 'quiz', question: 'Where should you put a piece against an enemy isolated d-pawn?', options: ['Behind it', 'On the square directly in front of it', 'On the far wing', 'Nowhere special'], correct: 1, explanation: 'The square in front of an isolated pawn cannot be attacked by pawns: an ideal outpost that also blocks the pawn.' },
    ],
  },
  {
    id: 'piece-activity',
    title: 'Piece activity',
    level: 'Intermediate',
    summary: 'Good and bad pieces, open files and outposts.',
    steps: [
      { type: 'text', md: 'Ask which of your pieces does the least, and improve it. Rooks belong on open files and the seventh rank. Knights want outposts: squares in the opponent’s half that no enemy pawn can attack. A bishop blocked by its own pawns is a “bad bishop”.' },
      { type: 'position', fen: '3r2k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', caption: 'The d-file is open and Black owns it. White’s rook on a1 does nothing yet; Rd1 or Rc1 contests the file.' },
      { type: 'quiz', question: 'Which knight is better: one on an outpost on d5 that no pawn can attack, or one on b1 that has not moved?', options: ['The outpost knight', 'The b1 knight — it is safer', 'They are equal', 'It depends only on material'], correct: 0, explanation: 'Material is the same; activity is not. A knight on an outpost controls key squares and can only be removed by trading a piece for it.' },
    ],
  },
  {
    id: 'candidate-moves',
    title: 'Candidate moves and calculation',
    level: 'Intermediate',
    summary: 'Checks, captures, threats — then calculate the opponent’s best reply.',
    steps: [
      { type: 'text', md: 'Before choosing a move, list the **forcing moves** first: checks, captures and threats. They limit the opponent’s replies, so they are easier to calculate. For each candidate, ask: what is the opponent’s *best* answer? Stop calculating a line when the position is quiet.' },
      { type: 'move', fen: '1n2kb1r/p4ppp/4q3/4p1B1/4P3/8/PPP2PPP/2KR4 w k - 0 17', prompt: 'Start with checks.', answers: ['d1d8'], explanation: 'Rd8# — the only check, and it mates. The bishop on g5 covers e7.' },
      { type: 'quiz', question: 'You found a strong-looking capture. What should you check before playing it?', options: ['Whether it is pretty', 'The opponent’s forcing replies, especially checks', 'How much time you used', 'Whether you have played it before'], correct: 1, explanation: 'The most common calculation error is missing the opponent’s check or intermediate move (zwischenzug) in reply.' },
    ],
  },
  {
    id: 'prophylaxis',
    title: 'Prophylaxis',
    level: 'Advanced',
    summary: 'Ask what your opponent wants, then stop it.',
    steps: [
      { type: 'text', md: 'Prophylactic thinking starts with the question: *if it were my opponent’s move, what would they do?* If the answer is a strong plan, a quiet move that prevents it can be worth more than any active move of your own. Typical examples: a pawn move that takes away a knight’s outpost, or a king step off a diagonal before a pin appears.' },
      { type: 'position', fen: 'r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 0 7', caption: 'Black would like ...Bg4 to pin the knight against the queen. White can play h3 first, and also gives the king an escape square.' },
      { type: 'quiz', question: 'What is the first step of prophylactic thinking?', options: ['Find your most aggressive move', 'Work out what your opponent wants to do next', 'Count the material', 'Trade pieces'], correct: 1, explanation: 'You can only prevent a plan you have identified.' },
    ],
  },
  {
    id: 'exchanges',
    title: 'When to trade pieces',
    level: 'Advanced',
    summary: 'Trade when ahead, avoid trades when cramped… and the exceptions.',
    steps: [
      { type: 'text', md: 'Guidelines:\n\n- When you are ahead in material, trade pieces (not pawns): the extra material counts for more on an emptier board.\n- When you have less space, trades relieve the cramp.\n- Trade your bad pieces for the opponent’s good ones.\n- Before trading into a pawn ending, calculate it: king and pawn endings are rarely forgiving.' },
      { type: 'position', fen: '6k1/5ppp/8/8/8/8/1r3PPP/1R4K1 w - - 0 1', caption: 'Even material. The rook trade leaves a king and pawn ending that is a draw; avoid trading only if your rook is the more active one.' },
      { type: 'quiz', question: 'You are a pawn up in a rook ending. Generally, should you trade rooks?', options: ['Yes, a king and pawn ending a pawn up is often winning', 'No, never trade when ahead', 'Only if your king is on the back rank', 'It makes no difference'], correct: 0, explanation: 'Simplifying to a pawn ending with an extra pawn is often decisive — but calculate first: the defending king’s position matters.' },
    ],
  },
  {
    id: 'king-and-pawn',
    title: 'King and pawn endings',
    level: 'Intermediate',
    summary: 'Opposition, key squares and the king on the sixth rank.',
    steps: [
      { type: 'text', md: 'In the endgame the king is a fighting piece. Two ideas decide most king and pawn endings:\n\n- **Opposition**: kings facing each other with one square between. The side *not* to move has the opposition and usually gets its way.\n- **Key squares**: if the attacking king reaches certain squares in front of its pawn, the pawn queens whatever the defender does.' },
      { type: 'move', fen: '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1', prompt: 'Make progress without pushing the pawn yet.', answers: ['e6f6', 'e6d6'], explanation: 'Kf6 (or Kd6) keeps control of the queening path; the pawn advances next with the king’s support.' },
      { type: 'quiz', question: 'White: Ke5, Pe4. Black: Ke7. Who should be to move for Black to draw?', options: ['White', 'Black', 'It does not matter', 'It is lost either way'], correct: 0, explanation: 'Kings on e5 and e7 face each other with one square between. If White must move, Black has the opposition and holds.' },
      { type: 'text', md: 'Practise these in the [Endgame laboratory](#/endgames?id=kpk-opposition-defence).' },
    ],
  },
  {
    id: 'endgame-fundamentals',
    title: 'Endgame fundamentals',
    level: 'Intermediate',
    summary: 'Activate the king, create a passed pawn, and know the key rook positions.',
    steps: [
      { type: 'text', md: 'Three habits for every endgame:\n\n1. Bring the king toward the centre or the pawns.\n2. Count passed pawns and the squares they need to queen.\n3. In rook endings, put the rook **behind** passed pawns — your own or the opponent’s.' },
      { type: 'position', fen: '1K6/1P1k4/8/8/8/8/r7/2R5 w - - 0 1', caption: 'The Lucena position. White wins by using the rook as a shield (“building a bridge”).' },
      { type: 'position', fen: '4k3/R7/1r6/4P3/4K3/8/8/8 b - - 0 1', caption: 'The Philidor position. Black draws by keeping the rook on the sixth rank until the pawn advances.' },
      { type: 'quiz', question: 'Where does a rook belong in an endgame with a passed pawn?', options: ['In front of the pawn', 'Behind the pawn', 'Beside the pawn', 'On the opposite wing'], correct: 1, explanation: 'Behind the pawn the rook gains scope as the pawn advances; in front, it loses scope.' },
      { type: 'text', md: 'Both positions are in the [Endgame laboratory](#/endgames?id=lucena) with step-by-step demonstrations.' },
    ],
  },
  {
    id: 'game-analysis',
    title: 'Analysing your own games',
    level: 'Advanced',
    summary: 'A routine that turns lost games into lessons.',
    steps: [
      { type: 'text', md: 'A useful routine after each serious game:\n\n1. **Before the engine**, write down where you think the game turned and what you were thinking at that moment.\n2. Run the review. Compare your notes with the turning points it marks.\n3. For each mistake, ask *what kind* of mistake it was: missed tactic, loose piece, wrong plan, time trouble. Patterns across many games matter more than any single move.\n4. Turn the mistakes into exercises so you see those positions again later.\n\nChessLab does steps 2–4 for you: review a game, then choose **Train these mistakes**.' },
      { type: 'quiz', question: 'Why look at the game yourself before running the engine?', options: ['To save battery', 'So that you learn what you misjudged, not just what the engine prefers', 'Engines are often wrong', 'It is required by the rules'], correct: 1, explanation: 'The engine tells you the best move; your own notes tell you why you did not find it. That is the part you can train.' },
    ],
  },
];

export function lessonById(id: string): Lesson | undefined {
  return LESSONS.find((l) => l.id === id);
}
