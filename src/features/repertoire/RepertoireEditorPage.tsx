import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowUpToLine, Download, FileUp, Plus, Trash2, Pencil } from 'lucide-react';
import { db } from '@/data/db';
import { applyEffects, put, del } from '@/data/effects';
import type { RepertoireChapterRecord } from '@/data/models';
import { Board } from '@/board/Board';
import { MoveList } from '@/board/MoveList';
import { NavControls } from '@/board/NavControls';
import { useTree } from '@/board/useTree';
import { useBoardKeys, useDocumentTitle } from '@/app/hooks';
import { createTree, pathTo, ROOT, isOnMainline } from '@/domain/tree/moveTree';
import { positionKey, sideToMove } from '@/domain/chess/position';
import { findGaps, transpositions, repertoirePositions } from '@/domain/repertoire/repertoire';
import { loadOpeningBook, identifyOpening, type OpeningBook } from '@/domain/openings/openings';
import { positionHash } from '@/data/ingest';
import { newId } from '@/domain/hash';
import { saveChapterTree, importRepertoirePgn, exportRepertoirePgn, deleteRepertoire, syncItems } from '@/services/repertoire';
import { downloadText } from '@/app/files';
import { Button, Dialog, EmptyState, IconButton, Input, Loading, Tabs, Textarea, cx } from '@/ui/primitives';
import { RepertoireTrainer } from './RepertoireTrainer';
import { toast } from '@/state/toast';

export function RepertoireEditorPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const rep = useLiveQuery(() => db.repertoires.get(id), [id]);
  const chapters = useLiveQuery(() => db.chapters.where('repertoireId').equals(id).sortBy('order'), [id]);
  const [chapterId, setChapterId] = useState<string | null>(null);
  const [book, setBook] = useState<OpeningBook | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [pgnText, setPgnText] = useState('');
  const [renaming, setRenaming] = useState<string | null>(null);
  const [drill, setDrill] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const t = useTree();
  const [orientation, setOrientation] = useState<'white' | 'black'>('white');
  const loadedFor = useRef<string | null>(null);
  const [saving, setSaving] = useState(false);
  useDocumentTitle(rep ? rep.name : 'Repertoire');

  useEffect(() => {
    loadOpeningBook().then(setBook, () => setBook(null));
  }, []);
  useEffect(() => {
    if (rep) setOrientation(rep.color === 'w' ? 'white' : 'black');
  }, [rep]);
  const chapter = chapters?.find((c) => c.id === chapterId) ?? chapters?.[0] ?? null;
  useEffect(() => {
    if (chapter && loadedFor.current !== chapter.id) {
      loadedFor.current = chapter.id;
      t.load(chapter.tree);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapter?.id]);

  // Debounced auto-save of the edited tree.
  useEffect(() => {
    if (!chapter || loadedFor.current !== chapter.id) return;
    if (t.tree === chapter.tree) return;
    setSaving(true);
    const h = setTimeout(() => {
      void saveChapterTree(chapter, t.tree).then(() => setSaving(false));
    }, 600);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t.tree]);

  // Opponent replies from the user's own games, for every opponent-to-move node.
  const gameReplies = useLiveQuery(async () => {
    if (!rep || !chapters) return new Map<string, Map<string, number>>();
    const keys = new Map<string, string>();
    for (const ch of chapters) for (const n of Object.values(ch.tree.nodes)) if (sideToMove(n.fen) !== rep.color) keys.set(positionHash(n.fen), positionKey(n.fen));
    const rows = await db.positions.where('key').anyOf([...keys.keys()]).toArray();
    const m = new Map<string, Map<string, number>>();
    for (const r of rows) {
      if (!r.move || (r.userColor && r.userColor === r.sideToMove)) continue;
      const pk = keys.get(r.key)!;
      const inner = m.get(pk) ?? new Map<string, number>();
      inner.set(r.move, (inner.get(r.move) ?? 0) + 1);
      m.set(pk, inner);
    }
    return m;
  }, [rep, chapters]);

  const liveChapters = useMemo(() => (chapters && chapter ? chapters.map((c) => (c.id === chapter.id ? { ...c, tree: t.tree } : c)) : []), [chapters, chapter, t.tree]);
  const gaps = useMemo(() => (rep && gameReplies ? findGaps(rep, liveChapters, book, gameReplies) : []), [rep, liveChapters, book, gameReplies]);
  const transp = useMemo(() => (chapter ? transpositions(liveChapters, t.node.fen, { chapterId: chapter.id, nodeId: t.cursor }) : []), [liveChapters, chapter, t.node.fen, t.cursor]);
  const positions = useMemo(() => (rep ? repertoirePositions(rep, liveChapters).length : 0), [rep, liveChapters]);
  const opening = useMemo(() => (book ? identifyOpening(book, pathTo(t.tree, t.cursor).map((x) => t.tree.nodes[x]!.fen)) : null), [book, t.tree, t.cursor]);

  useBoardKeys({ prev: () => t.dispatch({ type: 'prev' }), next: () => t.dispatch({ type: 'next' }), first: () => t.dispatch({ type: 'first' }), last: () => t.dispatch({ type: 'last' }), flip: () => setOrientation((o) => (o === 'white' ? 'black' : 'white')) });

  if (rep === undefined || chapters === undefined) return <div className="p-6"><Loading /></div>;
  if (rep === null) return <div className="px-6"><EmptyState title="Repertoire not found" action={<Button onClick={() => navigate('/repertoire')}>All repertoires</Button>} /></div>;
  if (drill) return <RepertoireTrainer repertoireId={rep.id} mode="all" onExit={() => setDrill(false)} />;

  const myTurn = sideToMove(t.node.fen) === rep.color;
  const addChapter = async () => {
    const ch: RepertoireChapterRecord = { id: newId('ch'), repertoireId: rep.id, name: `Chapter ${chapters.length + 1}`, order: chapters.length, tree: createTree(), updatedAt: Date.now() };
    await applyEffects([put('chapters', ch)]);
    setChapterId(ch.id);
  };

  return (
    <div className="flex h-full min-h-0 flex-col lg:flex-row">
      <aside className="flex shrink-0 flex-col border-b border-rule lg:w-52 lg:border-r lg:border-b-0">
        <div className="flex items-center justify-between border-b border-rule px-3 py-2">
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold">{rep.name}</div>
            <div className="text-xs text-ink-3">{rep.color === 'w' ? 'White' : 'Black'} · {positions} positions</div>
          </div>
          <IconButton label="Add chapter" size="sm" onClick={() => void addChapter()}><Plus className="h-4 w-4" /></IconButton>
        </div>
        <ul className="flex gap-1 overflow-x-auto p-2 lg:flex-col lg:overflow-y-auto">
          {chapters.map((c) => (
            <li key={c.id} className="shrink-0">
              {renaming === c.id ? (
                <Input autoFocus defaultValue={c.name} onBlur={(e) => { void applyEffects([{ kind: 'update', table: 'chapters', key: c.id, changes: { name: e.target.value.trim() || c.name } }]); setRenaming(null); }} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
              ) : (
                <div className={cx('group flex h-8 items-center justify-between gap-1 rounded-sm px-2 text-sm', chapter?.id === c.id ? 'bg-surface-3 font-medium' : 'hover:bg-surface-2')}>
                  <button type="button" className="min-w-0 flex-1 truncate text-left" onClick={() => setChapterId(c.id)}>{c.name}</button>
                  <span className="hidden gap-0.5 group-hover:flex">
                    <button type="button" aria-label={`Rename ${c.name}`} onClick={() => setRenaming(c.id)}><Pencil className="h-3.5 w-3.5 text-ink-3" /></button>
                    {chapters.length > 1 && <button type="button" aria-label={`Delete ${c.name}`} onClick={async () => { await applyEffects([del('chapters', c.id)]); await syncItems(rep.id); setChapterId(null); loadedFor.current = null; }}><Trash2 className="h-3.5 w-3.5 text-ink-3" /></button>}
                  </span>
                </div>
              )}
            </li>
          ))}
        </ul>
        <div className="mt-auto hidden flex-col gap-1 border-t border-rule p-2 lg:flex">
          <Button size="sm" icon={<FileUp className="h-3.5 w-3.5" />} onClick={() => setImportOpen(true)}>Import PGN</Button>
          <Button size="sm" icon={<Download className="h-3.5 w-3.5" />} onClick={async () => downloadText(`${rep.name.replace(/[^a-z0-9]+/gi, '-')}.pgn`, await exportRepertoirePgn(rep.id), 'application/x-chess-pgn')}>Export PGN</Button>
          <Button size="sm" variant="danger" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => setConfirmDelete(true)}>Delete repertoire</Button>
        </div>
      </aside>
      <div className="flex flex-col items-center p-2 md:p-4 lg:w-[min(50%,calc(100vh-40px))] lg:shrink-0">
        <div className="w-full max-w-[min(100%,calc(100vh-120px))]">
          <Board fen={t.node.fen} orientation={orientation} lastMove={t.node.uci} onMove={t.play} shapes={t.node.shapes} onShapesChange={(s) => t.dispatch({ type: 'shapes', id: t.cursor, shapes: s })} />
        </div>
        <div className="flex w-full max-w-[min(100%,calc(100vh-120px))] items-center justify-between">
          <NavControls onFirst={() => t.dispatch({ type: 'first' })} onPrev={() => t.dispatch({ type: 'prev' })} onNext={() => t.dispatch({ type: 'next' })} onLast={() => t.dispatch({ type: 'last' })} onFlip={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))} />
          <span className="text-xs text-ink-3">{saving ? 'Saving…' : 'Saved'}</span>
        </div>
      </div>
      <div className="flex min-h-[380px] min-w-0 flex-1 flex-col border-rule bg-surface lg:border-l">
        <div className="border-b border-rule px-3 py-2 text-sm">
          <p>{myTurn ? (t.node.children.length ? 'Your move here is the first one listed; promote a variation to make it your main choice.' : 'Your turn: play the move you want in this position.') : 'Opponent to move: add the replies you want to be ready for.'}</p>
          <p className="mt-0.5 text-xs text-ink-3">{opening ? `${opening.entry.eco} ${opening.entry.name}` : t.node.ply === 0 ? 'Starting position' : ''}</p>
          {transp.length > 0 && <p className="mt-1 text-xs text-accent">Transposition: this position also occurs in {[...new Set(transp.map((x) => x.chapterName))].join(', ')}. Practice treats it as one position.</p>}
        </div>
        <Tabs
          className="min-h-0 flex-1"
          tabs={[
            {
              id: 'moves',
              label: 'Moves',
              content: (
                <div className="flex h-full flex-col">
                  <MoveList tree={t.tree} current={t.cursor} onSelect={t.select} className="min-h-[120px] flex-1" empty="No moves yet. Play the first move on the board." />
                  {t.cursor !== ROOT && (
                    <div className="border-t border-rule px-3 py-2">
                      <Textarea rows={2} className="font-serif" placeholder="Note on this move (plans, typical mistakes, why you play it)" value={t.node.comment} onChange={(e) => t.dispatch({ type: 'comment', id: t.cursor, text: e.target.value })} />
                      <div className="mt-2 flex flex-wrap gap-2">
                        {!isOnMainline(t.tree, t.cursor) && <Button size="sm" icon={<ArrowUpToLine className="h-3.5 w-3.5" />} onClick={() => t.dispatch({ type: 'promote', id: t.cursor })}>Make main choice</Button>}
                        <Button size="sm" variant="danger" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => t.dispatch({ type: 'delete', id: t.cursor })}>Delete from here</Button>
                      </div>
                    </div>
                  )}
                </div>
              ),
            },
            {
              id: 'gaps',
              label: `Gaps${gaps.length ? ` (${gaps.length})` : ''}`,
              content: (
                <div className="px-3 py-3 text-sm">
                  <p className="mb-2 text-xs text-ink-3">Opponent moves your repertoire does not answer yet, from the opening book and from your own games. Click one to add it at that position.</p>
                  {gaps.length === 0 ? <p className="text-ink-2">No gaps found.</p> : (
                    <ul className="divide-y divide-rule">
                      {gaps.slice(0, 60).map((g, i) => {
                        const ch = liveChapters.find((c) => c.id === g.chapterId)!;
                        const path = pathTo(ch.tree, g.nodeId).slice(1).map((x) => ch.tree.nodes[x]!.san).join(' ');
                        return (
                          <li key={i}>
                            <button
                              type="button"
                              className="flex w-full items-baseline justify-between gap-2 py-1.5 text-left hover:bg-surface-2"
                              onClick={() => {
                                if (ch.id !== chapter?.id) {
                                  setChapterId(ch.id);
                                  loadedFor.current = null;
                                  toast(`Switched to ${ch.name}. Click the gap again to add it.`);
                                  return;
                                }
                                t.select(g.nodeId);
                                t.play(g.move);
                              }}
                            >
                              <span className="notation min-w-0 truncate"><span className="text-ink-3">{path || 'start'} </span><span className="font-semibold">{g.san}</span></span>
                              <span className="shrink-0 text-xs text-ink-3">{g.yourGames ? `${g.yourGames} in your games` : ''}{g.yourGames && g.bookLines ? ', ' : ''}{g.bookLines ? `${g.bookLines} book line${g.bookLines === 1 ? '' : 's'}` : ''}</span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              ),
            },
            {
              id: 'practice',
              label: 'Practice',
              content: (
                <div className="flex flex-col gap-2 px-3 py-3 text-sm">
                  <p>Drill every position in this repertoire, due ones first. Mistakes come back later in the same session.</p>
                  <div><Button variant="primary" disabled={!positions} onClick={() => setDrill(true)}>Drill {positions} positions</Button></div>
                </div>
              ),
            },
          ]}
        />
      </div>
      <Dialog open={importOpen} onOpenChange={setImportOpen} title="Import lines from PGN" description="Each game becomes a chapter, variations included.">
        <Textarea rows={8} value={pgnText} onChange={(e) => setPgnText(e.target.value)} placeholder="Paste PGN" />
        <div className="mt-3 flex items-center justify-between gap-2">
          <label className="cursor-pointer text-sm text-accent hover:underline">
            Choose a file
            <input type="file" accept=".pgn,.txt" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setPgnText(await f.text()); }} />
          </label>
          <Button variant="primary" disabled={!pgnText.trim()} onClick={async () => { const r = await importRepertoirePgn(rep.id, pgnText); toast(`Added ${r.chapters} chapter${r.chapters === 1 ? '' : 's'}${r.errors ? `; ${r.errors} could not be read` : ''}.`, 'success'); setImportOpen(false); setPgnText(''); }}>Import</Button>
        </div>
      </Dialog>
      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete} title={`Delete ${rep.name}?`} description="All chapters and their practice history are deleted.">
        <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setConfirmDelete(false)}>Cancel</Button><Button variant="danger" onClick={async () => { await deleteRepertoire(rep.id); navigate('/repertoire'); }}>Delete</Button></div>
      </Dialog>
    </div>
  );
}
