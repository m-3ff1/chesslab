import { useEffect } from 'react';
import { useLocation } from 'react-router';
import { useDocumentTitle } from '@/app/hooks';
import { PageHeader, Section } from '@/ui/primitives';
import { PROJECT, fundingLinks } from '@/config/project';
import { CLASS_THRESHOLDS, ACCURACY_DECAY } from '@/domain/eval/accuracy';
import { WIN_K } from '@/domain/eval/score';
import { HALF_LIFE_DAYS, MIN_OBSERVATIONS } from '@/domain/training/pipeline';
import { PIECE_SETS } from '@/board/themes';

export function AboutPage() {
  useDocumentTitle('About');
  const loc = useLocation();
  useEffect(() => {
    if (loc.hash) document.getElementById(loc.hash.slice(1))?.scrollIntoView();
  }, [loc.hash]);
  const funding = fundingLinks();
  return (
    <div>
      <PageHeader title="About ChessLab" subtitle={`Version ${__APP_VERSION__}. Free software under the GNU General Public License, version 3 or later.`} />
      <div className="prose-note px-4 pb-10 md:px-6">
        <Section title="Privacy">
          <p>ChessLab has no server and no accounts. Your games, notes, repertoires and statistics are stored in your browser (IndexedDB) and never leave your device unless you export them. There is no analytics, tracking, advertising or telemetry.</p>
          <p>Because the data lives in the browser, clearing site data or the browser’s own storage cleanup can delete it. Use Settings → Back up regularly.</p>
        </Section>
        <Section title="Network requests">
          <p>ChessLab contacts other services only when you use a feature that needs them:</p>
          <table>
            <tbody>
              <tr><td>Lichess games and rating history</td><td>lichess.org/api — only when you import games or fetch rating history. Sends the username you typed.</td></tr>
              <tr><td>Chess.com games</td><td>api.chess.com — only when you import. Sends the username you typed.</td></tr>
              <tr><td>Endgame tablebase</td><td>tablebase.lichess.ovh — in the endgame lab, for positions with up to seven pieces. Sends the position (FEN).</td></tr>
              <tr><td>Lichess opening database</td><td>explorer.lichess.ovh — only when you open that tab in the explorer. Sends the position.</td></tr>
            </tbody>
          </table>
          <p>The app itself, the Stockfish engine, opening names and puzzle packs are served from the same site as the app. Requests are sent without cookies or referrer.</p>
        </Section>
        <Section title="How the numbers are calculated">
          <div id="metrics" />
          <h3>Expected score</h3>
          <p>An engine evaluation in centipawns is turned into White’s expected score with a logistic curve: <code>50 + 50 · (2 / (1 + e^(−{WIN_K}·cp)) − 1)</code>. A forced mate counts as 100% or 0%. Evaluations are always stored from White’s point of view; mate scores are kept separate from centipawns.</p>
          <h3>Move classification</h3>
          <p>Each move is judged by how much expected score it gave up compared with the position before it: best (engine move or ≤ {CLASS_THRESHOLDS.best}%), excellent (≤ {CLASS_THRESHOLDS.excellent}%), good (≤ {CLASS_THRESHOLDS.good}%), inaccuracy (≤ {CLASS_THRESHOLDS.inaccuracy}%), mistake (≤ {CLASS_THRESHOLDS.mistake}%), blunder (more). Forced moves have only one legal option; book moves keep the game inside a named opening line (lichess-org/chess-openings).</p>
          <h3>ChessLab accuracy</h3>
          <p>Per move: <code>100 · e^(−loss / {ACCURACY_DECAY})</code>, where loss is the expected score given up. A game’s accuracy is the average of the arithmetic and harmonic means of its move accuracies (book and forced moves excluded), so one blunder is not hidden by many easy moves. This is ChessLab’s own metric. It is not Chess.com’s or Lichess’s accuracy and the numbers are not comparable with theirs.</p>
          <h3>Average centipawn loss</h3>
          <p>The drop in evaluation from the mover’s side, floored at zero, with mates capped at ±1000.</p>
          <h3>Puzzle rating</h3>
          <p>Glicko-2 (Glickman 2012), with each puzzle treated as an opponent at its source rating and deviation. Hints make an attempt unrated. It is a ChessLab-only number, not a Lichess, Chess.com or FIDE rating, and it is never combined with your game ratings.</p>
          <h3>Spaced repetition</h3>
          <p>SM-2 (Woźniak 1990): intervals of 1 day, 6 days, then the previous interval times the ease factor. A miss returns the card after 10 minutes and resets its interval. Answer speed sets the grade (under 4 s easy, under 15 s good, otherwise hard; a hint caps it at hard). Mastery is shown as <code>1 − e^(−interval/30)</code>, a scheduling estimate rather than a probability.</p>
          <h3>Weaknesses and the training plan</h3>
          <p>Every reviewed move, puzzle and drill produces observations such as “missed a fork” or “held a worse position”. Observations are weighted by age with a {HALF_LIFE_DAYS}-day half-life, grouped into areas, and turned into a miss rate with a Beta(1, 1) prior. Areas with fewer than {MIN_OBSERVATIONS} observations are reported as “not enough data” instead of being estimated. Each plan item links to the games and puzzles behind it.</p>
          <h3>Trends and samples</h3>
          <p>Score percentages show a 95% Wilson interval. An accuracy “improvement” is only reported when the later half of your reviewed games differs from the earlier half by more than a 95% margin; otherwise the page says the change is unclear.</p>
          <h3>Computer levels</h3>
          <p>Levels set Stockfish’s Skill Level option and search limit. ChessLab does not translate them into Elo ratings.</p>
        </Section>
        <Section title="Licences and attribution">
          <div id="licenses" />
          <ul>
            <li><strong>Stockfish</strong> 19 (GPL-3.0), compiled to WebAssembly by the stockfish.js project (Chess.com, LLC and contributors; GPL-3.0). Source: github.com/official-stockfish/Stockfish and github.com/nmrugg/stockfish.js. The engine licence is shipped as engine/COPYING.txt.</li>
            <li><strong>chessground</strong> board (GPL-3.0-or-later), lichess.org.</li>
            <li><strong>chess.js</strong> (BSD-2-Clause) for move legality.</li>
            <li><strong>Piece sets</strong>: {PIECE_SETS.map((p) => `${p.name} by ${p.author} (${p.license})`).join('; ')}. Obtained from the lichess-org/lila repository.</li>
            <li><strong>Opening names</strong>: lichess-org/chess-openings (CC0-1.0).</li>
            <li><strong>Puzzles</strong>: Lichess puzzle database (CC0). The bundled 1,200-puzzle subset was extracted by the Chess37 project (MIT) and re-verified with Stockfish for ChessLab.</li>
            <li><strong>Sample games</strong>: 19th- and 20th-century game scores, which are historical facts.</li>
            <li>Fonts: Instrument Sans and Source Serif 4 (SIL Open Font License 1.1).</li>
          </ul>
          <p>The full list, with every bundled npm package, is in THIRD_PARTY_NOTICES.md in the source repository.{PROJECT.repositoryUrl && <> Source code: <a href={PROJECT.repositoryUrl} target="_blank" rel="noopener noreferrer">{PROJECT.repositoryUrl}</a>.</>}</p>
        </Section>
        <Section title="Support development">
          <div id="support" />
          <p>ChessLab is free and every feature stays free. Donations pay for development time; they do not unlock anything.</p>
          {funding.length ? (
            <ul>{funding.map((f) => <li key={f.url}><a href={f.url} target="_blank" rel="noopener noreferrer">{f.label}</a></li>)}</ul>
          ) : (
            <p className="text-ink-3">This copy of ChessLab has no donation links configured.</p>
          )}
          {PROJECT.issuesUrl && <p>Found a bug? <a href={PROJECT.issuesUrl} target="_blank" rel="noopener noreferrer">Report it</a>.</p>}
        </Section>
      </div>
    </div>
  );
}
