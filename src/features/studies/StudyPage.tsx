import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { Download, Link2, Plus, Trash2, Pencil, X, ArrowUpToLine } from 'lucide-react';
import { db } from '@/data/db';
import { applyEffects, put, del } from '@/data/effects';
import type { StudyChapterRecord, StudyLink } from '@/data/models';
import { Board } from '@/board/Board';
import { MoveList } from '@/board/MoveList';
import { NavControls } from '@/board/NavControls';
import { useTree } from '@/board/useTree';
import { useBoardKeys, useDocumentTitle } from '@/app/hooks';
import { createTree, isOnMainline, ROOT } from '@/domain/tree/moveTree';
import { validateFen } from '@/domain/chess/position';
import { parseSinglePgn } from '@/domain/pgn/parse';
import { writePgn } from '@/domain/pgn/write';
import { newId } from '@/domain/hash';
import { downloadText } from '@/app/files';
import { SafeMarkdown } from './SafeMarkdown';
import { Button, Dialog, EmptyState, IconButton, Input, Loading, Select, Tabs, Textarea, cx } from '@/ui/primitives';

export function StudyPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const study = useLiveQuery(() => db.studies.get(id), [id]);
  const chapters = useLiveQuery(() => db.studyChapters.where('studyId').equals(id).sortBy('order'), [id]);
  const [chapterId, setChapterId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [editNotes, setEditNotes] = useState(false);
  const [notes, setNotes] = useState('');
  const [linkOpen, setLinkOpen] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const t = useTree();
  const loaded = useRef<string | null>(null);
  useDocumentTitle(study?.name ?? 'Study');
  const chapter = chapters?.find((c) => c.id === chapterId) ?? chapters?.[0] ?? null;

  useEffect(() => {
    if (chapter && loaded.current !== chapter.id) {
      loaded.current = chapter.id;
      t.load(chapter.tree);
      setNotes(chapter.notes);
      setEditNotes(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapter?.id]);

  useEffect(() => {
    if (!chapter || loaded.current !== chapter.id || (t.tree === chapter.tree && notes === chapter.notes)) return;
    const h = setTimeout(() => {
      const now = Date.now();
      void applyEffects([put('studyChapters', { ...chapter, tree: t.tree, notes, updatedAt: now }), { kind: 'update', table: 'studies', key: chapter.studyId, changes: { updatedAt: now } }]);
    }, 600);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t.tree, notes]);

  useBoardKeys({ prev: () => t.dispatch({ type: 'prev' }), next: () => t.dispatch({ type: 'next' }), first: () => t.dispatch({ type: 'first' }), last: () => t.dispatch({ type: 'last' }) });

  if (study === undefined || chapters === undefined) return <div className="p-6"><Loading /></div>;
  if (study === null) return <div className="px-6"><EmptyState title="Study not found" action={<Button onClick={() => navigate('/studies')}>All studies</Button>} /></div>;

  const exportPgn = () => {
    const text = chapters.map((c) => writePgn({ Event: `${study.name}: ${c.name}`, Site: 'ChessLab study', Annotator: 'ChessLab' }, c.id === chapter?.id ? t.tree : c.tree, '*')).join('\n');
    downloadText(`${study.name.replace(/[^a-z0-9]+/gi, '-')}.pgn`, text, 'application/x-chess-pgn');
  };

  return (
    <div className="flex h-full min-h-0 flex-col lg:flex-row">
      <aside className="flex shrink-0 flex-col border-b border-rule lg:w-56 lg:border-r lg:border-b-0">
        <div className="border-b border-rule px-3 py-2">
          <div className="text-sm font-semibold">{study.name}</div>
          {study.description && <div className="text-xs text-ink-3">{study.description}</div>}
        </div>
        <ul className="flex gap-1 overflow-x-auto p-2 lg:flex-col">
          {chapters.map((c, i) => (
            <li key={c.id} className="shrink-0">
              {renaming === c.id ? (
                <Input autoFocus defaultValue={c.name} onBlur={(e) => { void applyEffects([{ kind: 'update', table: 'studyChapters', key: c.id, changes: { name: e.target.value.trim() || c.name } }]); setRenaming(null); }} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
              ) : (
                <div className={cx('group flex h-8 items-center gap-1 rounded-sm px-2 text-sm', chapter?.id === c.id ? 'bg-surface-3 font-medium' : 'hover:bg-surface-2')}>
                  <span className="text-xs text-ink-3 tabular">{i + 1}</span>
                  <button type="button" className="min-w-0 flex-1 truncate text-left" onClick={() => setChapterId(c.id)}>{c.name}</button>
                  <span className="hidden gap-0.5 group-hover:flex">
                    <button type="button" aria-label={`Rename ${c.name}`} onClick={() => setRenaming(c.id)}><Pencil className="h-3.5 w-3.5 text-ink-3" /></button>
                    {chapters.length > 1 && <button type="button" aria-label={`Delete ${c.name}`} onClick={() => { void applyEffects([del('studyChapters', c.id)]); setChapterId(null); loaded.current = null; }}><Trash2 className="h-3.5 w-3.5 text-ink-3" /></button>}
                  </span>
                </div>
              )}
            </li>
          ))}
        </ul>
        <div className="mt-auto flex gap-1 border-t border-rule p-2 lg:flex-col">
          <Button size="sm" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => setAdding(true)}>Add chapter</Button>
          <Button size="sm" icon={<Download className="h-3.5 w-3.5" />} onClick={exportPgn}>Export PGN</Button>
          <Button size="sm" variant="danger" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => setConfirmDelete(true)}>Delete study</Button>
        </div>
      </aside>
      {chapter && (
        <>
          <div className="flex flex-col items-center p-2 md:p-4 lg:w-[min(48%,calc(100vh-40px))] lg:shrink-0">
            <div className="w-full max-w-[min(100%,calc(100vh-120px))]">
              <Board fen={t.node.fen} orientation={chapter.orientation === 'b' ? 'black' : 'white'} lastMove={t.node.uci} onMove={t.play} shapes={t.node.shapes} onShapesChange={(s) => t.dispatch({ type: 'shapes', id: t.cursor, shapes: s })} />
            </div>
            <div className="flex w-full max-w-[min(100%,calc(100vh-120px))] items-center justify-between">
              <NavControls onFirst={() => t.dispatch({ type: 'first' })} onPrev={() => t.dispatch({ type: 'prev' })} onNext={() => t.dispatch({ type: 'next' })} onLast={() => t.dispatch({ type: 'last' })} onFlip={() => void applyEffects([{ kind: 'update', table: 'studyChapters', key: chapter.id, changes: { orientation: chapter.orientation === 'b' ? 'w' : 'b' } }])} />
              <Link to={`/analysis?fen=${encodeURIComponent(t.node.fen)}`} className="text-xs text-accent hover:underline">Analyse this position</Link>
            </div>
          </div>
          <div className="flex min-h-[420px] min-w-0 flex-1 flex-col border-rule bg-surface lg:border-l">
            <Tabs
              className="min-h-0 flex-1"
              tabs={[
                {
                  id: 'notes',
                  label: 'Notes',
                  content: (
                    <div className="px-4 py-3">
                      <div className="mb-2 flex justify-end gap-2">
                        <Button size="sm" onClick={() => setEditNotes((v) => !v)}>{editNotes ? 'Preview' : 'Edit notes'}</Button>
                      </div>
                      {editNotes ? (
                        <>
                          <Textarea rows={16} className="font-mono text-xs" value={notes} onChange={(e) => setNotes(e.target.value.slice(0, 100_000))} aria-label="Chapter notes in Markdown" />
                          <p className="mt-1 text-xs text-ink-3">Markdown. Embed a diagram with a fenced block whose language is <code>fen</code>: the first line is the FEN, the second an optional caption. HTML is not rendered.</p>
                        </>
                      ) : notes.trim() ? <SafeMarkdown text={notes} /> : <p className="text-sm text-ink-3">No notes yet.</p>}
                    </div>
                  ),
                },
                {
                  id: 'moves',
                  label: 'Moves',
                  content: (
                    <div className="flex h-full flex-col">
                      <MoveList tree={t.tree} current={t.cursor} onSelect={t.select} className="min-h-[120px] flex-1" />
                      {t.cursor !== ROOT && (
                        <div className="border-t border-rule px-3 py-2">
                          <Textarea rows={2} className="font-serif" placeholder="Comment on this move" value={t.node.comment} onChange={(e) => t.dispatch({ type: 'comment', id: t.cursor, text: e.target.value })} />
                          <div className="mt-2 flex gap-2">
                            {!isOnMainline(t.tree, t.cursor) && <Button size="sm" icon={<ArrowUpToLine className="h-3.5 w-3.5" />} onClick={() => t.dispatch({ type: 'promote', id: t.cursor })}>Promote</Button>}
                            <Button size="sm" variant="danger" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => t.dispatch({ type: 'delete', id: t.cursor })}>Delete from here</Button>
                          </div>
                        </div>
                      )}
                    </div>
                  ),
                },
                {
                  id: 'links',
                  label: `Links${chapter.links.length ? ` (${chapter.links.length})` : ''}`,
                  content: (
                    <div className="px-4 py-3 text-sm">
                      <p className="mb-2 text-xs text-ink-3">Links point to records by id; nothing is copied, so the linked game or puzzle stays the single source.</p>
                      <ul className="divide-y divide-rule">
                        {chapter.links.map((l, i) => (
                          <li key={i} className="flex items-center justify-between gap-2 py-1.5">
                            <Link className="text-accent hover:underline" to={l.type === 'game' ? `/analysis?game=${l.id}${l.ply ? `&ply=${l.ply}` : ''}` : l.type === 'review' ? `/review/${l.id}${l.ply ? `?ply=${l.ply}` : ''}` : l.type === 'puzzle' ? `/puzzles?id=${l.id}` : l.type === 'repertoire' ? `/repertoire/${l.id}` : `/studies/${l.id}`}>{l.label}</Link>
                            <IconButton label="Remove link" size="sm" onClick={() => void applyEffects([put('studyChapters', { ...chapter, links: chapter.links.filter((_, j) => j !== i) })])}><X className="h-3.5 w-3.5" /></IconButton>
                          </li>
                        ))}
                      </ul>
                      <Button className="mt-2" size="sm" icon={<Link2 className="h-3.5 w-3.5" />} onClick={() => setLinkOpen(true)}>Add a link</Button>
                    </div>
                  ),
                },
              ]}
            />
          </div>
        </>
      )}
      <AddChapterDialog open={adding} onOpenChange={setAdding} studyId={study.id} order={chapters.length} onCreated={(cid) => { setChapterId(cid); loaded.current = null; }} />
      {chapter && <LinkDialog open={linkOpen} onOpenChange={setLinkOpen} onAdd={(l) => void applyEffects([put('studyChapters', { ...chapter, links: [...chapter.links, l] })])} />}
      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete} title={`Delete ${study.name}?`} description="All chapters and notes in this study are deleted.">
        <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setConfirmDelete(false)}>Cancel</Button><Button variant="danger" onClick={async () => { await applyEffects([del('studyChapters', ...chapters.map((c) => c.id)), del('studies', study.id)]); navigate('/studies'); }}>Delete</Button></div>
      </Dialog>
    </div>
  );
}

function AddChapterDialog({ open, onOpenChange, studyId, order, onCreated }: { open: boolean; onOpenChange: (o: boolean) => void; studyId: string; order: number; onCreated: (id: string) => void }) {
  const [name, setName] = useState('');
  const [source, setSource] = useState<'empty' | 'fen' | 'pgn' | 'game'>('empty');
  const [text, setText] = useState('');
  const [gameId, setGameId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const games = useLiveQuery(() => db.games.orderBy('importedAt').reverse().limit(200).toArray(), []);
  const create = async () => {
    setError(null);
    let tree = createTree();
    const links: StudyLink[] = [];
    if (source === 'fen') {
      const v = validateFen(text);
      if (!v.valid) return setError(v.error);
      tree = createTree(v.fen);
    } else if (source === 'pgn') {
      const r = parseSinglePgn(text);
      if (!r.ok) return setError(r.error);
      tree = r.game.tree;
    } else if (source === 'game') {
      const g = await db.games.get(gameId);
      if (!g) return setError('Pick a game.');
      const r = parseSinglePgn(g.pgn);
      if (!r.ok) return setError(r.error);
      tree = r.game.tree;
      links.push({ type: 'game', id: g.id, label: `${g.white} – ${g.black}, ${g.date}` });
    }
    const ch: StudyChapterRecord = { id: newId('sc'), studyId, name: name.trim() || `Chapter ${order + 1}`, order, tree, notes: '', orientation: 'w', links, updatedAt: Date.now() };
    await applyEffects([put('studyChapters', ch)]);
    onCreated(ch.id);
    onOpenChange(false);
    setName('');
    setText('');
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Add chapter">
      <div className="flex flex-col gap-3">
        <Input placeholder="Chapter name" value={name} onChange={(e) => setName(e.target.value)} aria-label="Chapter name" />
        <Select value={source} onChange={(e) => setSource(e.target.value as typeof source)} aria-label="Start from">
          <option value="empty">Empty board (starting position)</option>
          <option value="fen">A position (FEN)</option>
          <option value="pgn">A game or line (PGN)</option>
          <option value="game">A game from my library</option>
        </Select>
        {(source === 'fen' || source === 'pgn') && <Textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder={source === 'fen' ? 'FEN' : 'PGN'} />}
        {source === 'game' && (
          <Select value={gameId} onChange={(e) => setGameId(e.target.value)} aria-label="Game">
            <option value="">Choose a game</option>
            {games?.map((g) => <option key={g.id} value={g.id}>{g.white} – {g.black} ({g.date})</option>)}
          </Select>
        )}
        {error && <p className="text-xs text-blunder">{error}</p>}
        <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button><Button variant="primary" onClick={() => void create()}>Add</Button></div>
      </div>
    </Dialog>
  );
}

function LinkDialog({ open, onOpenChange, onAdd }: { open: boolean; onOpenChange: (o: boolean) => void; onAdd: (l: StudyLink) => void }) {
  const [type, setType] = useState<StudyLink['type']>('game');
  const [id, setId] = useState('');
  const options = useLiveQuery(async () => {
    if (type === 'game' || type === 'review') return (await db.games.orderBy('importedAt').reverse().limit(200).toArray()).map((g) => ({ id: g.id, label: `${g.white} – ${g.black}, ${g.date}` }));
    if (type === 'puzzle') return (await db.puzzles.where('bookmarked').equals(1).toArray()).concat(await db.puzzles.where('source').equals('personal').toArray()).map((p) => ({ id: p.id, label: `Puzzle ${p.id.replace(/^li_/, '')} (${p.themes.slice(0, 2).join(', ')})` }));
    if (type === 'repertoire') return (await db.repertoires.toArray()).map((r) => ({ id: r.id, label: r.name }));
    return (await db.studies.toArray()).map((s) => ({ id: s.id, label: s.name }));
  }, [type]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Link a record">
      <div className="flex flex-col gap-3">
        <Select value={type} onChange={(e) => { setType(e.target.value as StudyLink['type']); setId(''); }} aria-label="Record type">
          <option value="game">Game (opens in analysis)</option>
          <option value="review">Game review</option>
          <option value="puzzle">Puzzle (bookmarked or from your games)</option>
          <option value="repertoire">Repertoire</option>
          <option value="chapter">Another study</option>
        </Select>
        <Select value={id} onChange={(e) => setId(e.target.value)} aria-label="Record">
          <option value="">Choose…</option>
          {options?.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </Select>
        {options && options.length === 0 && <p className="text-xs text-ink-3">Nothing of this type to link yet.</p>}
        <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button><Button variant="primary" disabled={!id} onClick={() => { const o = options!.find((x) => x.id === id)!; onAdd({ type: type === 'chapter' ? 'chapter' : type, id, label: o.label }); onOpenChange(false); }}>Add link</Button></div>
      </div>
    </Dialog>
  );
}
