import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check } from 'lucide-react';
import { loadDashboard } from '@/services/dashboard';
import { buildTodayPlan } from '@/services/training';
import { CATEGORY_LABEL } from '@/domain/training/pipeline';
import { useDocumentTitle } from '@/app/hooks';
import { usePrefs } from '@/state/prefs';
import { loadSampleWorkspace } from '@/services/sample';
import { ImportDialog } from '@/features/library/ImportDialog';
import { copyText } from '@/app/files';
import { Button, Figure, Loading, Section, cx } from '@/ui/primitives';
import { toast } from '@/state/toast';

const DAY = 86_400_000;

function mins(s: number) {
  const m = Math.round(s / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

export function DashboardPage() {
  useDocumentTitle('');
  const data = useLiveQuery(() => loadDashboard(), []);
  const plan = useLiveQuery(() => buildTodayPlan(), []);
  const prefs = usePrefs((s) => s.prefs);
  const [importOpen, setImportOpen] = useState(false);
  if (!data) return <div className="px-6"><Loading /></div>;
  if (data.isNew) return <Onboarding onImport={() => setImportOpen(true)} importOpen={importOpen} setImportOpen={setImportOpen} />;
  const backupDue = prefs.backupReminderDays > 0 && data.hasData && (!prefs.lastBackupAt || Date.now() - prefs.lastBackupAt > prefs.backupReminderDays * DAY);
  const topWeak = plan?.weaknesses.filter((w) => w.failureRate.status === 'known').slice(0, 3) ?? [];
  const next = plan?.blocks[0];
  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <div className="px-4 pb-10 md:px-6">
      <header className="flex flex-wrap items-end justify-between gap-3 border-b border-rule pt-5 pb-3">
        <div>
          <p className="text-sm text-ink-3">{today}</p>
          <h1 className="font-serif text-xl font-semibold">{data.practisedToday ? 'You have practised today.' : next ? `Next up: ${next.title.toLowerCase()}.` : 'Ready when you are.'}</h1>
        </div>
        <Link to="/training"><Button variant="primary">Open today’s plan</Button></Link>
      </header>

      {backupDue && (
        <div className="mt-3 flex items-center justify-between gap-3 border-l-2 border-inaccuracy bg-surface px-3 py-2 text-sm">
          <span>{prefs.lastBackupAt ? `Your last backup was ${Math.floor((Date.now() - prefs.lastBackupAt) / DAY)} days ago.` : 'You have not made a backup yet.'} Browser storage can be cleared without warning.</span>
          <Link to="/settings" className="shrink-0 font-medium text-accent hover:underline">Back up now</Link>
        </div>
      )}

      <Section>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          <Figure label="Practice streak" value={`${data.streak.current} day${data.streak.current === 1 ? '' : 's'}`} detail={`best ${data.streak.best}`} />
          <Figure label="Time today" value={mins(data.secondsToday)} detail={`${mins(data.secondsWeek)} this week`} />
          <Figure label="Puzzles today" value={`${data.puzzlesToday.solved}/${data.puzzlesToday.attempts}`} detail={`${data.puzzlesSolved} solved in total`} />
          <Figure label="Puzzle rating" value={data.puzzleRating?.rating ?? null} detail={data.puzzleRating ? `${data.puzzleRating.games} rated attempts` : 'no rated attempts'} />
          <Figure label="Games reviewed" value={`${data.reviewed}`} detail={`of ${data.games} stored`} />
          <Figure label="Repertoire due" value={data.repertoire.total ? `${data.repertoire.due}` : null} detail={data.repertoire.total ? (data.repertoire.due ? `of ${data.repertoire.total} positions` : `next ${new Date(data.repertoire.next!).toLocaleDateString()}`) : 'no repertoire yet'} />
        </div>
      </Section>

      <div className="grid gap-x-10 lg:grid-cols-[1.3fr_1fr]">
        <div>
          <Section title="Today’s training plan" aside={plan ? `about ${plan.blocks.reduce((s, b) => s + b.minutes, 0)} minutes` : undefined}>
            {!plan ? <Loading /> : (
              <ol className="divide-y divide-rule">
                {plan.blocks.map((b, i) => (
                  <li key={i} className="py-2">
                    <p className="text-sm"><span className="mr-2 text-ink-3 tabular">{i + 1}.</span><span className="font-medium">{b.title}</span></p>
                    <p className="ml-5 text-xs text-ink-2">{b.reason}</p>
                  </li>
                ))}
              </ol>
            )}
          </Section>
          <Section title="Daily puzzle" aside="The same puzzle for every ChessLab user today">
            <p className="text-sm">{data.dailySolved === true ? 'Solved. A new one appears tomorrow.' : data.dailySolved === false ? 'Attempted but not solved yet.' : 'Not attempted yet.'} <Link to="/puzzles?mode=daily" className="text-accent hover:underline">{data.dailySolved ? 'See it again' : 'Solve it'}</Link></p>
          </Section>
          <Section title="Recent games" aside={<Link to="/library" className="text-accent hover:underline">Library</Link>}>
            {data.recentGames.length === 0 ? <p className="text-sm text-ink-2">No games yet. <button type="button" className="text-accent underline" onClick={() => setImportOpen(true)}>Import games</button> or <Link to="/play" className="text-accent underline">play one</Link>.</p> : (
              <ul className="divide-y divide-rule text-sm">
                {data.recentGames.map((g) => (
                  <li key={g.id} className="flex items-baseline justify-between gap-2 py-1.5">
                    <Link to={g.reviewed ? `/review/${g.id}` : `/analysis?game=${g.id}`} className="min-w-0 truncate hover:underline"><span className={cx(g.userColor === 'w' && 'font-medium')}>{g.white}</span> – <span className={cx(g.userColor === 'b' && 'font-medium')}>{g.black}</span> <span className="text-ink-3">{g.result}</span></Link>
                    <span className="shrink-0 text-xs text-ink-3">{g.reviewed ? 'reviewed' : <Link to={`/review/${g.id}`} className="text-accent hover:underline">review</Link>}</span>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>
        <div>
          <Section title="Recurring weaknesses" aside={<Link to="/performance" className="text-accent hover:underline">Performance</Link>}>
            {topWeak.length === 0 ? <p className="text-sm text-ink-2">Not enough evidence yet. Reviewed games and puzzles build this up.</p> : (
              <ul className="divide-y divide-rule text-sm">
                {topWeak.map((w) => <li key={w.category} className="flex justify-between gap-2 py-1.5"><span>{CATEGORY_LABEL[w.category]}</span><span className="text-xs text-ink-3 tabular">{w.failureRate.status === 'known' && `${Math.round(w.failureRate.value * 100)}% missed, n=${w.stats.n}`}</span></li>)}
              </ul>
            )}
          </Section>
          <Section title="This week" aside="compared with the week before">
            <table className="w-full text-sm tabular">
              <tbody>
                {[['Puzzles', data.week.puzzles, data.week.prevPuzzles], ['Game reviews', data.week.reviews, data.week.prevReviews], ['Minutes practised', data.week.minutes, data.week.prevMinutes]].map(([l, a, b]) => (
                  <tr key={l as string} className="border-b border-rule"><td className="py-1">{l}</td><td className="py-1 text-right font-medium">{a}</td><td className="py-1 text-right text-xs text-ink-3">{b}</td></tr>
                ))}
              </tbody>
            </table>
            <Button className="mt-2" size="sm" variant="ghost" onClick={() => copyText(`My ChessLab week: ${data.week.puzzles} puzzles, ${data.week.reviews} game reviews, ${data.week.minutes} minutes of practice. Streak: ${data.streak.current} days.${data.puzzleRating ? ` Puzzle rating ${data.puzzleRating.rating} (ChessLab).` : ''}`)}>Copy a summary to share</Button>
          </Section>
          <Section title="Learning">
            <p className="text-sm">Academy: {data.lessons.done} of {data.lessons.total} lessons read. {data.lessons.nextId && <Link to={`/academy/${data.lessons.nextId}`} className="text-accent hover:underline">Continue</Link>}</p>
            {data.studies.length > 0 && <ul className="mt-2 text-sm">{data.studies.map((s) => <li key={s.id}><Link to={`/studies/${s.id}`} className="hover:underline">{s.name}</Link> <span className="text-xs text-ink-3">{new Date(s.updatedAt).toLocaleDateString()}</span></li>)}</ul>}
          </Section>
          <Section title="Milestones">
            <ul className="text-sm">{data.milestones.map((m) => <li key={m.label} className={cx('flex items-center gap-2 py-0.5', m.done ? 'text-ink' : 'text-ink-3')}><Check className={cx('h-3.5 w-3.5', m.done ? 'text-good' : 'opacity-0')} aria-hidden />{m.label}{m.done && <span className="sr-only"> (done)</span>}</li>)}</ul>
          </Section>
        </div>
      </div>
      <ImportDialog open={importOpen} onOpenChange={setImportOpen} />
    </div>
  );
}

function Onboarding({ onImport, importOpen, setImportOpen }: { onImport: () => void; importOpen: boolean; setImportOpen: (o: boolean) => void }) {
  const navigate = useNavigate();
  return (
    <div className="mx-auto max-w-3xl px-6 py-10">
      <h1 className="font-serif text-2xl font-semibold leading-tight">Your games, your training, on your device.</h1>
      <p className="mt-3 max-w-[62ch] text-md text-ink-2">ChessLab analyses your games with Stockfish running in this browser, turns your mistakes into exercises and schedules them for review. Nothing is uploaded and there is no account.</p>
      <ol className="mt-8 divide-y divide-rule border-y border-rule">
        <li className="flex flex-wrap items-center justify-between gap-3 py-4">
          <div><p className="font-medium">1. Bring in your games</p><p className="text-sm text-ink-2">From Lichess or Chess.com by username, or from a PGN file.</p></div>
          <Button variant="primary" onClick={onImport}>Import games</Button>
        </li>
        <li className="flex flex-wrap items-center justify-between gap-3 py-4">
          <div><p className="font-medium">2. Review a game</p><p className="text-sm text-ink-2">Every move is checked; mistakes come with an explanation you can verify.</p></div>
          <Button onClick={() => navigate('/review')}>Game review</Button>
        </li>
        <li className="flex flex-wrap items-center justify-between gap-3 py-4">
          <div><p className="font-medium">3. Or start with a puzzle</p><p className="text-sm text-ink-2">Today’s puzzle is the same for everyone using ChessLab.</p></div>
          <Button onClick={() => navigate('/puzzles?mode=daily')}>Daily puzzle</Button>
        </li>
      </ol>
      <p className="mt-6 text-sm text-ink-2">
        Want to look around first? <button type="button" className="text-accent underline" onClick={async () => { const r = await loadSampleWorkspace(); toast(`Loaded ${r.games} sample games. They are marked as samples and can be removed in Settings.`, 'success'); }}>Load the sample workspace</button> — five classic games and a short study. Or <Link to="/play" className="text-accent underline">play the computer</Link>.
      </p>
      <ImportDialog open={importOpen} onOpenChange={setImportOpen} />
    </div>
  );
}
