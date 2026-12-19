import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, BarChart, Bar, Legend } from 'recharts';
import { useDocumentTitle } from '@/app/hooks';
import { loadPerformance, type PerfFilter, type PerformanceData } from '@/services/performance';
import { score, wilson, SMALL_SAMPLE, type Wdl } from '@/domain/stats/aggregate';
import { buildTodayPlan } from '@/services/training';
import { CATEGORY_LABEL } from '@/domain/training/pipeline';
import { themeLabel } from '@/services/puzzles';
import { fetchLichessRatingHistory } from '@/services/imports';
import { applyEffects, put } from '@/data/effects';
import { usePrefs } from '@/state/prefs';
import { toast } from '@/state/toast';
import { Button, EmptyState, Figure, Loading, PageHeader, Section, Select, cx } from '@/ui/primitives';

const AXIS = { stroke: 'var(--ink-3)', fontSize: 11, tickLine: false, axisLine: false } as const;
const TIP = { contentStyle: { background: 'var(--surface)', border: '1px solid var(--rule-strong)', borderRadius: 3, fontSize: 12, color: 'var(--ink)' }, labelStyle: { color: 'var(--ink-2)' } };
const SPEED_COLOR: Record<string, string> = { bullet: 'var(--series-1)', blitz: 'var(--series-2)', rapid: 'var(--series-3)', classical: 'var(--series-4)' };

function DataTable({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <details className="mt-1 text-xs">
      <summary className="cursor-pointer text-ink-3">Show the numbers</summary>
      <table className="mt-1 w-full">
        <thead><tr className="border-b border-rule text-left text-ink-3">{head.map((h) => <th key={h} className="py-0.5 font-normal">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i} className="border-b border-rule">{r.map((c, j) => <td key={j} className="py-0.5 tabular">{c}</td>)}</tr>)}</tbody>
      </table>
    </details>
  );
}

function ScoreCell({ w }: { w: Wdl }) {
  const s = score(w);
  if (s === null) return <span className="text-ink-3">—</span>;
  const [lo, hi] = wilson(s, w.n);
  return (
    <span className={cx('tabular', w.n < SMALL_SAMPLE && 'text-ink-3')} title={`95% interval ${Math.round(lo * 100)}–${Math.round(hi * 100)}%`}>
      {Math.round(s * 100)}%<span className="ml-1 text-2xs text-ink-3">±{Math.round(((hi - lo) / 2) * 100)}</span>
    </span>
  );
}

function Chart({ children, height = 200 }: { children: ReactNode; height?: number }) {
  return <div style={{ height }}><ResponsiveContainer width="100%" height="100%">{children as never}</ResponsiveContainer></div>;
}

export function PerformancePage() {
  useDocumentTitle('Performance');
  const [filter, setFilter] = useState<PerfFilter>({ speed: '', months: null });
  const data = useLiveQuery(() => loadPerformance(filter), [filter]);
  const plan = useLiveQuery(() => buildTodayPlan(), []);
  const lichess = usePrefs((s) => s.prefs.usernames.lichess);
  const [fetching, setFetching] = useState(false);

  return (
    <div>
      <PageHeader
        title="Performance"
        subtitle="Computed from your stored games, reviews, puzzles and practice. Small samples are greyed out and every percentage shows its margin."
        actions={
          <>
            <Select value={filter.speed} onChange={(e) => setFilter((f) => ({ ...f, speed: e.target.value as PerfFilter['speed'] }))} aria-label="Speed">
              <option value="">All speeds</option>
              {['bullet', 'blitz', 'rapid', 'classical', 'correspondence', 'unknown'].map((s) => <option key={s} value={s}>{s}</option>)}
            </Select>
            <Select value={filter.months ?? ''} onChange={(e) => setFilter((f) => ({ ...f, months: e.target.value ? Number(e.target.value) : null }))} aria-label="Period">
              <option value="">All time</option>
              <option value="3">Last 3 months</option>
              <option value="12">Last 12 months</option>
            </Select>
          </>
        }
      />
      <div className="px-4 md:px-6">
        {!data ? <Loading label="Computing statistics" /> : <Body data={data} plan={plan ?? null} lichess={lichess} fetching={fetching} onFetch={async () => {
          setFetching(true);
          try {
            const pts = await fetchLichessRatingHistory(lichess);
            await applyEffects([put('ratings', ...pts.map((p) => ({ id: `lichess:${p.speed}:${p.date}`, source: 'lichess', speed: p.speed, date: p.date, rating: p.rating })))]);
            toast(`Stored ${pts.length} Lichess rating points.`, 'success');
          } catch (e) {
            toast((e as Error).message, 'error');
          } finally {
            setFetching(false);
          }
        }} />}
      </div>
    </div>
  );
}

function Body({ data, plan, lichess, fetching, onFetch }: { data: PerformanceData; plan: Awaited<ReturnType<typeof buildTodayPlan>> | null; lichess: string; fetching: boolean; onFetch: () => void }) {
  const ratingSeries = useMemo(() => {
    const speeds = [...new Set(data.sourceRatings.map((r) => r.speed))].filter((s) => SPEED_COLOR[s]);
    const byDate = new Map<number, Record<string, number | string>>();
    for (const r of data.sourceRatings) {
      if (!SPEED_COLOR[r.speed]) continue;
      const row = byDate.get(r.date) ?? { date: r.date };
      row[r.speed] = r.rating;
      byDate.set(r.date, row);
    }
    return { speeds, rows: [...byDate.values()].sort((a, b) => (a.date as number) - (b.date as number)) };
  }, [data.sourceRatings]);

  if (data.games === 0 && data.puzzleRating.length === 0 && data.themes.length === 0)
    return <EmptyState title="Nothing to measure yet" body={<>Import your games and set your usernames in <Link className="text-accent underline" to="/settings">Settings</Link> so ChessLab knows which side you played. Puzzle and practice statistics appear as soon as you start training.</>} action={<Link to="/library" className="text-sm text-accent underline">Open the library</Link>} />;

  const trend = data.accuracyTrend;
  const fmtDate = (d: number) => new Date(d).toISOString().slice(0, 7);
  return (
    <>
      <Section>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-6">
          <Figure label="Your games" value={data.games} detail={`${data.reviewed} reviewed`} />
          <Figure label="Score" value={score(data.overall) === null ? null : `${Math.round(score(data.overall)! * 100)}%`} detail={`${data.overall.wins}W ${data.overall.draws}D ${data.overall.losses}L`} />
          <Figure label="As White" value={score(data.byColor.w) === null ? null : `${Math.round(score(data.byColor.w)! * 100)}%`} detail={`n=${data.byColor.w.n}`} />
          <Figure label="As Black" value={score(data.byColor.b) === null ? null : `${Math.round(score(data.byColor.b)! * 100)}%`} detail={`n=${data.byColor.b.n}`} />
          <Figure label="Practice streak" value={`${data.streak.current} d`} detail={`best ${data.streak.best} d`} />
          <Figure label="Puzzle rating (ChessLab)" value={data.puzzleRating.at(-1)?.rating ?? null} detail={`${data.puzzleRating.length} rated attempts`} />
        </div>
      </Section>

      <div className="grid gap-x-8 lg:grid-cols-2">
        <Section title="Ratings from your imported games" aside={lichess ? <Button size="sm" busy={fetching} onClick={onFetch}>Fetch Lichess rating history</Button> : 'Source ratings, per speed'}>
          {ratingSeries.rows.length < 2 ? <p className="text-sm text-ink-2">Not enough rated games with dates. Ratings come from the WhiteElo/BlackElo headers of your games.</p> : (
            <>
              <Chart>
                <LineChart data={ratingSeries.rows} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid stroke="var(--rule)" vertical={false} />
                  <XAxis dataKey="date" type="number" domain={['dataMin', 'dataMax']} tickFormatter={fmtDate} {...AXIS} />
                  <YAxis domain={['auto', 'auto']} {...AXIS} />
                  <Tooltip {...TIP} labelFormatter={(v) => new Date(v as number).toLocaleDateString()} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  {ratingSeries.speeds.map((s) => <Line key={s} dataKey={s} stroke={SPEED_COLOR[s]} strokeWidth={2} dot={false} connectNulls isAnimationActive={false} />)}
                </LineChart>
              </Chart>
              <p className="text-xs text-ink-3">These are ratings recorded by Lichess, Chess.com or the PGN source. They are different systems and are never combined.</p>
            </>
          )}
        </Section>

        <Section title="ChessLab puzzle rating" aside="Glicko-2 against source puzzle ratings">
          {data.puzzleRating.length < 2 ? <p className="text-sm text-ink-2">Solve rated puzzles to see a history.</p> : (
            <Chart>
              <LineChart data={data.puzzleRating} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid stroke="var(--rule)" vertical={false} />
                <XAxis dataKey="at" type="number" domain={['dataMin', 'dataMax']} tickFormatter={(v) => new Date(v).toLocaleDateString()} {...AXIS} />
                <YAxis domain={['auto', 'auto']} {...AXIS} />
                <Tooltip {...TIP} labelFormatter={(v) => new Date(v as number).toLocaleString()} />
                <Line dataKey="rating" stroke="var(--series-single)" strokeWidth={2} dot={false} isAnimationActive={false} />
              </LineChart>
            </Chart>
          )}
        </Section>

        <Section title="Game accuracy by month" aside="Your reviewed games">
          {data.accuracyByMonth.length < 2 ? <p className="text-sm text-ink-2">Review games from at least two different months to see a trend.</p> : (
            <>
              <Chart>
                <LineChart data={data.accuracyByMonth} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid stroke="var(--rule)" vertical={false} />
                  <XAxis dataKey="month" {...AXIS} />
                  <YAxis domain={[0, 100]} {...AXIS} />
                  <Tooltip {...TIP} formatter={(v, _n, p) => [`${v} (n=${(p.payload as { n: number }).n})`, 'Accuracy']} />
                  <Line dataKey="accuracy" stroke="var(--series-single)" strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} />
                </LineChart>
              </Chart>
              <DataTable head={['Month', 'Accuracy', 'Games']} rows={data.accuracyByMonth.map((r) => [r.month, r.accuracy, r.n])} />
            </>
          )}
          <p className="mt-2 text-sm">
            {trend.status === 'insufficient' ? `A trend needs at least ${trend.required} reviewed games; you have ${trend.n}.` : trend.status === 'unclear' ? `Earlier half ${trend.early.toFixed(1)}, later half ${trend.late.toFixed(1)}. The difference (${trend.difference.toFixed(1)}) is within the ±${trend.margin.toFixed(1)} margin, so no clear change yet.` : `Earlier half ${trend.early.toFixed(1)}, later half ${trend.late.toFixed(1)}: ${trend.status === 'improving' ? 'a real improvement' : 'a real decline'} of ${Math.abs(trend.difference).toFixed(1)} (margin ±${trend.margin.toFixed(1)}, n=${trend.n}).`}
          </p>
        </Section>

        <Section title="Accuracy by game phase" aside={`${data.reviewed} reviews`}>
          <table className="w-full text-sm">
            <tbody>
              {data.phase.map((p) => (
                <tr key={p.phase} className="border-b border-rule">
                  <td className="py-1.5 capitalize">{p.phase}</td>
                  <td className="w-1/2 py-1.5">{p.accuracy !== null && <span className="inline-block h-2 rounded-full bg-[color:var(--series-single)]" style={{ width: `${p.accuracy}%` }} />}</td>
                  <td className={cx('py-1.5 text-right tabular', p.n < SMALL_SAMPLE && 'text-ink-3')}>{p.accuracy === null ? '—' : p.accuracy.toFixed(1)}</td>
                  <td className="py-1.5 text-right text-xs text-ink-3 tabular">n={p.n}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      </div>

      <Section title="Results by opening" aside="Top 20 by games played; ± is the 95% margin">
        {data.byOpening.length === 0 ? <p className="text-sm text-ink-2">No games yet.</p> : (
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-ink-3"><tr className="border-b border-rule"><th className="py-1 font-normal">Opening</th><th className="py-1 text-right font-normal">Games</th><th className="py-1 text-right font-normal">W / D / L</th><th className="py-1 text-right font-normal">Score</th><th className="py-1 text-right font-normal">Accuracy</th></tr></thead>
            <tbody>
              {data.byOpening.map((o) => (
                <tr key={o.name} className={cx('border-b border-rule', o.wdl.n < SMALL_SAMPLE && 'text-ink-2')}>
                  <td className="py-1"><span className="mr-1 text-xs text-ink-3">{o.eco}</span>{o.name}</td>
                  <td className="py-1 text-right tabular">{o.wdl.n}</td>
                  <td className="py-1 text-right tabular">{o.wdl.wins} / {o.wdl.draws} / {o.wdl.losses}</td>
                  <td className="py-1 text-right"><ScoreCell w={o.wdl} /></td>
                  <td className="py-1 text-right tabular">{o.accuracy === null ? '—' : `${o.accuracy.toFixed(1)} (${o.accN})`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-ink-3"><tr className="border-b border-rule"><th className="py-1 font-normal">Speed</th><th className="py-1 text-right font-normal">Games</th><th className="py-1 text-right font-normal">Score</th></tr></thead>
            <tbody>{data.bySpeed.map((s) => <tr key={s.speed} className="border-b border-rule"><td className="py-1 capitalize">{s.speed}</td><td className="py-1 text-right tabular">{s.wdl.n}</td><td className="py-1 text-right"><ScoreCell w={s.wdl} /></td></tr>)}</tbody>
          </table>
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-ink-3"><tr className="border-b border-rule"><th className="py-1 font-normal">Colour</th><th className="py-1 text-right font-normal">Games</th><th className="py-1 text-right font-normal">Score</th></tr></thead>
            <tbody>{(['w', 'b'] as const).map((c) => <tr key={c} className="border-b border-rule"><td className="py-1">{c === 'w' ? 'White' : 'Black'}</td><td className="py-1 text-right tabular">{data.byColor[c].n}</td><td className="py-1 text-right"><ScoreCell w={data.byColor[c]} /></td></tr>)}</tbody>
          </table>
        </div>
      </Section>

      <div className="grid gap-x-8 lg:grid-cols-2">
        <Section title="Tactical themes" aside="All puzzle attempts">
          {data.themes.length === 0 ? <p className="text-sm text-ink-2">No puzzle attempts yet.</p> : (
            <table className="w-full text-sm">
              <tbody>
                {data.themes.slice(0, 16).map((t) => (
                  <tr key={t.theme} className={cx('border-b border-rule', t.n < SMALL_SAMPLE && 'text-ink-2')}>
                    <td className="py-1">{themeLabel(t.theme)}</td>
                    <td className="py-1 text-right text-xs text-ink-3 tabular">{t.solved}/{t.n}</td>
                    <td className="py-1 text-right tabular">{Math.round((t.solved / t.n) * 100)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Section>
        <Section title="Recurring mistakes" aside={<Link className="text-accent underline" to="/training">Training plan</Link>}>
          {!plan ? <Loading /> : (
            <table className="w-full text-sm">
              <tbody>
                {plan.weaknesses.filter((w) => w.stats.n > 0).map((w) => (
                  <tr key={w.category} className="border-b border-rule">
                    <td className="py-1">{CATEGORY_LABEL[w.category]}</td>
                    <td className="py-1 text-right text-xs text-ink-3 tabular">{w.stats.failures} failed / {w.stats.n}</td>
                    <td className="py-1 text-right tabular">{w.failureRate.status === 'known' ? `${Math.round(w.failureRate.value * 100)}% miss` : <span className="text-xs text-ink-3">too few</span>}</td>
                  </tr>
                ))}
                {plan.weaknesses.every((w) => w.stats.n === 0) && <tr><td className="py-2 text-ink-2">Review your games to collect evidence.</td></tr>}
              </tbody>
            </table>
          )}
        </Section>
        <Section title="Training consistency" aside="Active days per week, last 12 weeks">
          <Chart height={150}>
            <BarChart data={data.weekly} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
              <CartesianGrid stroke="var(--rule)" vertical={false} />
              <XAxis dataKey="week" {...AXIS} />
              <YAxis domain={[0, 7]} ticks={[0, 3, 7]} {...AXIS} />
              <Tooltip {...TIP} cursor={{ fill: 'var(--surface-2)' }} formatter={(v) => [`${v} of 7 days`, 'Active']} />
              <Bar dataKey="activeDays" fill="var(--series-single)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </Chart>
          <p className="text-xs text-ink-3">Missing a day is fine. The streak counts consecutive days with any practice and does not reset until a full day passes without any.</p>
        </Section>
        <Section title="Puzzle solving speed" aside="Median seconds per solved puzzle, without hints">
          {data.puzzleSpeed.length === 0 ? <p className="text-sm text-ink-2">No solved puzzles yet.</p> : (
            <table className="w-full text-sm"><tbody>{data.puzzleSpeed.slice(-6).map((m) => <tr key={m.month} className="border-b border-rule"><td className="py-1">{m.month}</td><td className="py-1 text-right tabular">{m.medianSec} s</td><td className="py-1 text-right text-xs text-ink-3 tabular">n={m.n}</td></tr>)}</tbody></table>
          )}
        </Section>
        <Section title="Time management" aside="Games with clock data">
          {data.time.movesWithClock === 0 ? <p className="text-sm text-ink-2">None of your reviewed games include clock times. Lichess and Chess.com imports usually do.</p> : (
            <div className="text-sm">
              <p>{data.time.movesLowClock} of {data.time.movesWithClock} reviewed moves were played with under 10% of the initial time; {data.time.blundersLowClock} of those were mistakes or blunders{data.time.movesLowClock ? ` (${Math.round((data.time.blundersLowClock / data.time.movesLowClock) * 100)}%)` : ''}.</p>
              <table className="mt-2 w-full"><tbody>{data.time.avgSecByPhase.map((p) => <tr key={p.phase} className="border-b border-rule"><td className="py-1 capitalize">{p.phase}</td><td className="py-1 text-right tabular">{p.sec === null ? '—' : `${p.sec.toFixed(1)} s per move`}</td><td className="py-1 text-right text-xs text-ink-3">n={p.n}</td></tr>)}</tbody></table>
            </div>
          )}
        </Section>
        <Section title="Personal records">
          {data.records.length === 0 ? <p className="text-sm text-ink-2">Records appear as you play, review and train.</p> : (
            <ul className="divide-y divide-rule text-sm">{data.records.map((r) => <li key={r.label} className="flex justify-between gap-2 py-1.5"><span className="text-ink-2">{r.label}</span>{r.link ? <Link to={r.link} className="font-medium text-accent hover:underline">{r.value}</Link> : <span className="font-medium tabular">{r.value}</span>}</li>)}</ul>
          )}
        </Section>
      </div>
    </>
  );
}
