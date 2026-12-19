import { useLiveQuery } from 'dexie-react-hooks';
import { useNavigate } from 'react-router';
import { db } from '@/data/db';
import { useReviewQueue } from '@/services/review';
import { useDocumentTitle } from '@/app/hooks';
import { Button, EmptyState, Loading, PageHeader, Progress, Section } from '@/ui/primitives';
import { toast } from '@/state/toast';

export function ReviewIndexPage() {
  useDocumentTitle('Game review');
  const navigate = useNavigate();
  const queue = useReviewQueue();
  const reviewed = useLiveQuery(async () => {
    const revs = await db.reviews.orderBy('createdAt').reverse().limit(50).toArray();
    const games = await db.games.bulkGet(revs.map((r) => r.gameId));
    return revs.map((r, i) => ({ r, g: games[i] })).filter((x) => x.g);
  }, []);
  const pending = useLiveQuery(() => db.games.where('analysis').equals('none').reverse().sortBy('dateNum').then((a) => a.filter((g) => g.userColor !== null || true).slice(0, 200)), []);
  const mine = pending?.filter((g) => g.userColor);

  return (
    <div>
      <PageHeader
        title="Game review"
        subtitle="Stockfish checks every move of a game and explains the ones that changed the outcome."
        actions={
          <Button
            variant="primary"
            disabled={!pending?.length}
            onClick={() => {
              const ids = (mine?.length ? mine : pending ?? []).slice(0, 10).map((g) => g.id);
              queue.enqueue(ids);
              toast(`Queued ${ids.length} game${ids.length === 1 ? '' : 's'} for review.`);
            }}
          >
            Review my 10 latest games
          </Button>
        }
      />
      <div className="px-4 md:px-6">
        {queue.current && (
          <Section title="Reviewing now">
            <Progress value={queue.current.done / queue.current.total} label={`${queue.current.done}/${queue.current.total} positions${queue.queue.length ? `, ${queue.queue.length} games waiting` : ''}`} />
            <div className="mt-2 flex gap-2"><Button size="sm" onClick={() => navigate(`/review/${queue.current!.gameId}`)}>Open</Button><Button size="sm" variant="ghost" onClick={queue.cancel}>Stop the queue</Button></div>
          </Section>
        )}
        <Section title="Reviewed games" aside={reviewed ? `${reviewed.length} most recent` : undefined}>
          {!reviewed ? <Loading /> : reviewed.length === 0 ? (
            <EmptyState title="No reviews yet" body="Import or play a game, then review it here. Reviews run locally and can be stopped at any time." action={<Button onClick={() => navigate('/library')}>Open the library</Button>} />
          ) : (
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-ink-3"><tr className="border-b border-rule"><th className="py-1 font-normal">Game</th><th className="py-1 font-normal">Opening</th><th className="py-1 text-right font-normal">White acc.</th><th className="py-1 text-right font-normal">Black acc.</th><th className="py-1 text-right font-normal">Reviewed</th></tr></thead>
              <tbody>
                {reviewed.map(({ r, g }) => (
                  <tr key={r.gameId} className="cursor-pointer border-b border-rule hover:bg-surface" onClick={() => navigate(`/review/${r.gameId}`)}>
                    <td className="py-1.5">{g!.white} – {g!.black} <span className="text-ink-3">{g!.result}</span></td>
                    <td className="py-1.5 text-ink-2">{r.openingName ?? ''}</td>
                    <td className="py-1.5 text-right tabular">{r.accuracy.w?.toFixed(1) ?? '—'}</td>
                    <td className="py-1.5 text-right tabular">{r.accuracy.b?.toFixed(1) ?? '—'}</td>
                    <td className="py-1.5 text-right text-xs text-ink-3">{new Date(r.createdAt).toLocaleDateString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Section>
      </div>
    </div>
  );
}
