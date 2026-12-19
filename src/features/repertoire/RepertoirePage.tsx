import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { Plus } from 'lucide-react';
import { db } from '@/data/db';
import { useDocumentTitle } from '@/app/hooks';
import { Button, Dialog, EmptyState, Field, Input, Loading, PageHeader, Section, Select } from '@/ui/primitives';
import { createRepertoire } from '@/services/repertoire';
import { coverageStats } from '@/domain/repertoire/repertoire';
import { mastery } from '@/domain/srs/sm2';
import { RepertoireTrainer } from './RepertoireTrainer';

export function RepertoirePage() {
  useDocumentTitle('Repertoire');
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [color, setColor] = useState<'w' | 'b'>('w');
  const [training, setTraining] = useState<{ repertoireId: string | null; mode: 'due' | 'all' } | null>(null);
  const data = useLiveQuery(async () => {
    const reps = await db.repertoires.orderBy('updatedAt').reverse().toArray();
    const chapters = await db.chapters.toArray();
    const items = await db.trainingItems.where('kind').equals('repertoire').filter((i) => !i.suspended).toArray();
    const now = Date.now();
    return reps.map((r) => {
      const chs = chapters.filter((c) => c.repertoireId === r.id);
      const its = items.filter((i) => chs.some((c) => c.id === i.refId));
      return { r, chs, stats: coverageStats(r, chs), due: its.filter((i) => i.due <= now).length, total: its.length, mastery: its.length ? its.reduce((s, i) => s + mastery(i.srs), 0) / its.length : null, nextDue: its.length ? Math.min(...its.map((i) => i.due)) : null };
    });
  }, []);

  if (training) return <RepertoireTrainer repertoireId={training.repertoireId} mode={training.mode} onExit={() => setTraining(null)} />;

  const totalDue = data?.reduce((s, x) => s + x.due, 0) ?? 0;
  return (
    <div>
      <PageHeader
        title="Repertoire"
        subtitle="Your opening lines, practised with spaced repetition. Positions you answer well come back less often."
        actions={<>
          <Button disabled={!totalDue} onClick={() => setTraining({ repertoireId: null, mode: 'due' })}>Practise {totalDue} due</Button>
          <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setCreating(true)}>New repertoire</Button>
        </>}
      />
      <div className="px-4 md:px-6">
        {!data ? <Loading /> : data.length === 0 ? (
          <EmptyState title="No repertoire yet" body="Create one for White and one for Black, then add the moves you want to play. You can also import lines from a PGN file." action={<Button variant="primary" onClick={() => setCreating(true)}>New repertoire</Button>} />
        ) : (
          (['w', 'b'] as const).map((c) => {
            const list = data.filter((x) => x.r.color === c);
            if (!list.length) return null;
            return (
              <Section key={c} title={c === 'w' ? 'As White' : 'As Black'}>
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-ink-3"><tr className="border-b border-rule"><th className="py-1 font-normal">Name</th><th className="py-1 text-right font-normal">Chapters</th><th className="py-1 text-right font-normal">Your positions</th><th className="py-1 text-right font-normal">Deepest move</th><th className="py-1 text-right font-normal">Due</th><th className="py-1 text-right font-normal">Mastery</th><th /></tr></thead>
                  <tbody>
                    {list.map(({ r, chs, stats, due, mastery: m, nextDue }) => (
                      <tr key={r.id} className="border-b border-rule">
                        <td className="py-2"><Link to={`/repertoire/${r.id}`} className="font-medium hover:underline">{r.name}</Link></td>
                        <td className="py-2 text-right tabular">{chs.length}</td>
                        <td className="py-2 text-right tabular">{stats.positions}</td>
                        <td className="py-2 text-right tabular">{Math.ceil(stats.maxDepth / 2) || '—'}</td>
                        <td className="py-2 text-right tabular">{due}{!due && nextDue ? <span className="ml-1 text-xs text-ink-3">next {new Date(nextDue).toLocaleDateString()}</span> : null}</td>
                        <td className="py-2 text-right tabular">{m === null ? '—' : `${Math.round(m * 100)}%`}</td>
                        <td className="py-2 text-right">
                          <span className="flex justify-end gap-1">
                            <Button size="sm" disabled={!due} onClick={() => setTraining({ repertoireId: r.id, mode: 'due' })}>Practise due</Button>
                            <Button size="sm" variant="ghost" disabled={!stats.positions} onClick={() => setTraining({ repertoireId: r.id, mode: 'all' })}>Drill all</Button>
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Section>
            );
          })
        )}
      </div>
      <Dialog open={creating} onOpenChange={setCreating} title="New repertoire">
        <div className="flex flex-col gap-3">
          <Field label="Name" htmlFor="rep-name"><Input id="rep-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Queen's Gambit, or Sicilian Najdorf" /></Field>
          <Field label="You play"><Select value={color} onChange={(e) => setColor(e.target.value as 'w' | 'b')}><option value="w">White</option><option value="b">Black</option></Select></Field>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setCreating(false)}>Cancel</Button>
            <Button variant="primary" disabled={!name.trim()} onClick={async () => { const id = await createRepertoire(name.trim(), color); setCreating(false); navigate(`/repertoire/${id}`); }}>Create</Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
