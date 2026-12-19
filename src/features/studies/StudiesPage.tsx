import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { Plus, Star } from 'lucide-react';
import { db } from '@/data/db';
import { applyEffects, put } from '@/data/effects';
import { useDocumentTitle } from '@/app/hooks';
import { newId } from '@/domain/hash';
import { createTree } from '@/domain/tree/moveTree';
import type { StudyRecord } from '@/data/models';
import { Button, Dialog, EmptyState, Field, Input, Loading, PageHeader, Select, Textarea, cx } from '@/ui/primitives';

export async function createStudy(name: string, kind: StudyRecord['kind'], description = ''): Promise<string> {
  const now = Date.now();
  const study: StudyRecord = { id: newId('st'), name, description, kind, tags: [], bookmarked: 0, createdAt: now, updatedAt: now };
  await applyEffects([put('studies', study), put('studyChapters', { id: newId('sc'), studyId: study.id, name: 'Chapter 1', order: 0, tree: createTree(), notes: '', orientation: 'w', links: [], updatedAt: now })]);
  return study.id;
}

export function StudiesPage() {
  useDocumentTitle('Studies');
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<StudyRecord['kind']>('general');
  const [desc, setDesc] = useState('');
  const data = useLiveQuery(async () => {
    const studies = await db.studies.orderBy('updatedAt').reverse().toArray();
    const chapters = await db.studyChapters.toArray();
    return studies.map((s) => ({ s, chapters: chapters.filter((c) => c.studyId === s.id) }));
  }, []);
  const filtered = useMemo(() => {
    const n = q.trim().toLowerCase();
    if (!data) return null;
    if (!n) return data;
    return data.filter(({ s, chapters }) => `${s.name} ${s.description} ${s.tags.join(' ')}`.toLowerCase().includes(n) || chapters.some((c) => `${c.name} ${c.notes}`.toLowerCase().includes(n)));
  }, [data, q]);
  return (
    <div>
      <PageHeader title="Studies" subtitle="Annotated games, position collections and notes, organised in chapters." actions={<Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setOpen(true)}>New study</Button>} />
      <div className="px-4 md:px-6">
        <div className="py-3"><Input className="max-w-sm" placeholder="Search studies, chapters and notes" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search studies" /></div>
        {!filtered ? <Loading /> : data!.length === 0 ? (
          <EmptyState title="No studies yet" body="A study is a notebook: each chapter has a board, a move tree and your own notes. Link chapters to games, puzzles and repertoire lines." action={<Button variant="primary" onClick={() => setOpen(true)}>New study</Button>} />
        ) : filtered.length === 0 ? <p className="text-sm text-ink-2">Nothing matches “{q}”.</p> : (
          <ul className="divide-y divide-rule border-y border-rule">
            {filtered.map(({ s, chapters }) => (
              <li key={s.id} className="flex items-start gap-3 py-3">
                <button type="button" aria-label={s.bookmarked ? 'Remove bookmark' : 'Bookmark'} onClick={() => void applyEffects([{ kind: 'update', table: 'studies', key: s.id, changes: { bookmarked: s.bookmarked ? 0 : 1 } }])}>
                  <Star className={cx('mt-0.5 h-4 w-4', s.bookmarked ? 'fill-inaccuracy text-inaccuracy' : 'text-ink-3')} />
                </button>
                <div className="min-w-0 flex-1">
                  <Link to={`/studies/${s.id}`} className="font-medium hover:underline">{s.name}</Link>
                  <p className="text-xs text-ink-3">{s.kind === 'general' ? 'General' : s.kind[0]!.toUpperCase() + s.kind.slice(1)} · {chapters.length} chapter{chapters.length === 1 ? '' : 's'} · updated {new Date(s.updatedAt).toLocaleDateString()}</p>
                  {s.description && <p className="mt-0.5 text-sm text-ink-2">{s.description}</p>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      <Dialog open={open} onOpenChange={setOpen} title="New study">
        <div className="flex flex-col gap-3">
          <Field label="Name" htmlFor="st-name"><Input id="st-name" value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Kind"><Select value={kind} onChange={(e) => setKind(e.target.value as StudyRecord['kind'])}><option value="general">General</option><option value="opening">Opening</option><option value="tactics">Tactics</option><option value="endgame">Endgame</option></Select></Field>
          <Field label="Description (optional)"><Textarea rows={2} value={desc} onChange={(e) => setDesc(e.target.value)} /></Field>
          <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button variant="primary" disabled={!name.trim()} onClick={async () => navigate(`/studies/${await createStudy(name.trim(), kind, desc.trim())}`)}>Create</Button></div>
        </div>
      </Dialog>
    </div>
  );
}
