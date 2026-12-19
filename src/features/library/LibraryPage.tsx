import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Download, FileUp, Microscope, Star, Trash2, ClipboardCheck, Tag, SlidersHorizontal, X } from 'lucide-react';
import { db } from '@/data/db';
import { applyEffects, del } from '@/data/effects';
import { useDocumentTitle } from '@/app/hooks';
import { downloadText, fileStamp } from '@/app/files';
import { Button, EmptyState, IconButton, Input, Loading, PageHeader, Select, cx, Dialog, Progress } from '@/ui/primitives';
import { ImportDialog } from './ImportDialog';
import { EMPTY_FILTER, matchesFilter, sortGames, summarize, type GameFilter, type GameSummary, type SortKey, userOutcome } from './filters';
import { useReviewQueue } from '@/services/review';
import { toast } from '@/state/toast';

export function LibraryPage() {
  useDocumentTitle('Library');
  const navigate = useNavigate();
  const [filter, setFilter] = useState<GameFilter>(EMPTY_FILTER);
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'date', dir: -1 });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [importOpen, setImportOpen] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [tagOpen, setTagOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const queue = useReviewQueue();

  const all = useLiveQuery(async () => {
    const out: GameSummary[] = [];
    await db.games.each((g) => out.push(summarize(g)));
    return out;
  }, []);
  const rows = useMemo(() => (all ? sortGames(all.filter((g) => matchesFilter(g, filter)), sort.key, sort.dir) : null), [all, filter, sort]);
  const collections = useMemo(() => [...new Set((all ?? []).flatMap((g) => g.collections))].sort(), [all]);
  const tags = useMemo(() => [...new Set((all ?? []).flatMap((g) => g.tags))].sort(), [all]);

  const parent = useRef<HTMLDivElement>(null);
  const virt = useVirtualizer({ count: rows?.length ?? 0, getScrollElement: () => parent.current, estimateSize: () => 36, overscan: 12 });

  const active = Object.entries(filter).filter(([k, v]) => k !== 'text' && v !== '' && v !== null && v !== false).length;
  const setF = <K extends keyof GameFilter>(k: K, v: GameFilter[K]) => setFilter((f) => ({ ...f, [k]: v }));
  const sel = [...selected].filter((id) => rows?.some((r) => r.id === id));

  const exportPgn = async (ids: string[]) => {
    const games = await db.games.bulkGet(ids);
    const text = games.filter(Boolean).map((g) => g!.pgn.trim()).join('\n\n');
    downloadText(`chesslab-games-${fileStamp()}.pgn`, `${text}\n`, 'application/x-chess-pgn');
  };

  const header = (key: SortKey, label: string, cls = '') => (
    <button type="button" className={cx('text-left hover:text-ink', cls, sort.key === key && 'text-ink')} onClick={() => setSort((s) => ({ key, dir: s.key === key ? (s.dir === 1 ? -1 : 1) : key === 'date' || key === 'accuracy' ? -1 : 1 }))}>
      {label}
      {sort.key === key ? (sort.dir === 1 ? ' ↑' : ' ↓') : ''}
    </button>
  );

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Library"
        subtitle={all ? `${all.length} game${all.length === 1 ? '' : 's'} stored in this browser${rows && rows.length !== all.length ? ` · ${rows.length} shown` : ''}` : undefined}
        actions={
          <>
            <Button icon={<FileUp className="h-4 w-4" />} variant="primary" onClick={() => setImportOpen(true)}>Import games</Button>
          </>
        }
      />
      {queue.current && (
        <div className="flex items-center gap-3 border-b border-rule bg-surface px-4 py-2 text-sm md:px-6">
          <span className="shrink-0">Reviewing game{queue.queue.length ? ` (${queue.queue.length} more queued)` : ''}</span>
          <div className="flex-1"><Progress value={queue.current.done / queue.current.total} label={`${queue.current.done}/${queue.current.total} positions`} /></div>
          <Button size="sm" onClick={queue.cancel}>Stop</Button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2 border-b border-rule px-4 py-2 md:px-6">
        <Input className="w-56" placeholder="Search players or openings" value={filter.text} onChange={(e) => setF('text', e.target.value)} aria-label="Search games" />
        <Select value={filter.result} onChange={(e) => setF('result', e.target.value as GameFilter['result'])} aria-label="Result">
          <option value="">Any result</option>
          <option value="win">My wins</option>
          <option value="loss">My losses</option>
          <option value="draw">My draws</option>
          <option value="1-0">1-0</option>
          <option value="0-1">0-1</option>
          <option value="1/2-1/2">½-½</option>
        </Select>
        <Select value={filter.speed} onChange={(e) => setF('speed', e.target.value as GameFilter['speed'])} aria-label="Time control">
          <option value="">Any speed</option>
          {['bullet', 'blitz', 'rapid', 'classical', 'correspondence', 'unknown'].map((s) => (
            <option key={s} value={s}>{s[0]!.toUpperCase() + s.slice(1)}</option>
          ))}
        </Select>
        <Button icon={<SlidersHorizontal className="h-4 w-4" />} onClick={() => setShowFilters((v) => !v)} aria-expanded={showFilters}>
          More filters{active > 0 ? ` (${active})` : ''}
        </Button>
        {(active > 0 || filter.text) && <Button variant="ghost" icon={<X className="h-4 w-4" />} onClick={() => setFilter(EMPTY_FILTER)}>Clear</Button>}
        <div className="ml-auto flex items-center gap-1">
          {sel.length > 0 && <span className="mr-1 text-xs text-ink-2">{sel.length} selected</span>}
          <IconButton label="Review selected games" disabled={!sel.length} onClick={() => { queue.enqueue(sel); toast(`Queued ${sel.length} game${sel.length === 1 ? '' : 's'} for review.`); }}><ClipboardCheck className="h-4 w-4" /></IconButton>
          <IconButton label="Tag or add to collection" disabled={!sel.length} onClick={() => setTagOpen(true)}><Tag className="h-4 w-4" /></IconButton>
          <IconButton label={sel.length ? 'Export selected as PGN' : 'Export shown games as PGN'} disabled={!rows?.length} onClick={() => void exportPgn(sel.length ? sel : rows!.map((r) => r.id))}><Download className="h-4 w-4" /></IconButton>
          <IconButton label="Delete selected" disabled={!sel.length} onClick={() => setConfirmDelete(true)}><Trash2 className="h-4 w-4" /></IconButton>
        </div>
      </div>
      {showFilters && (
        <div className="grid grid-cols-2 gap-3 border-b border-rule bg-surface px-4 py-3 text-sm sm:grid-cols-3 md:px-6 lg:grid-cols-6">
          <label className="flex flex-col gap-1 text-xs text-ink-2">Opponent<Input value={filter.opponent} onChange={(e) => setF('opponent', e.target.value)} /></label>
          <label className="flex flex-col gap-1 text-xs text-ink-2">My colour
            <Select value={filter.color} onChange={(e) => setF('color', e.target.value as GameFilter['color'])}><option value="">Either</option><option value="w">White</option><option value="b">Black</option></Select>
          </label>
          <label className="flex flex-col gap-1 text-xs text-ink-2">ECO starts with<Input value={filter.eco} onChange={(e) => setF('eco', e.target.value)} placeholder="B90" /></label>
          <label className="flex flex-col gap-1 text-xs text-ink-2">Opening name<Input value={filter.opening} onChange={(e) => setF('opening', e.target.value)} placeholder="Sicilian" /></label>
          <label className="flex flex-col gap-1 text-xs text-ink-2">From<Input type="date" value={filter.from} onChange={(e) => setF('from', e.target.value)} /></label>
          <label className="flex flex-col gap-1 text-xs text-ink-2">To<Input type="date" value={filter.to} onChange={(e) => setF('to', e.target.value)} /></label>
          <label className="flex flex-col gap-1 text-xs text-ink-2">My rating ≥<Input type="number" value={filter.minRating ?? ''} onChange={(e) => setF('minRating', e.target.value ? Number(e.target.value) : null)} /></label>
          <label className="flex flex-col gap-1 text-xs text-ink-2">My rating ≤<Input type="number" value={filter.maxRating ?? ''} onChange={(e) => setF('maxRating', e.target.value ? Number(e.target.value) : null)} /></label>
          <label className="flex flex-col gap-1 text-xs text-ink-2">My accuracy ≥<Input type="number" value={filter.minAccuracy ?? ''} onChange={(e) => setF('minAccuracy', e.target.value ? Number(e.target.value) : null)} /></label>
          <label className="flex flex-col gap-1 text-xs text-ink-2">My accuracy ≤<Input type="number" value={filter.maxAccuracy ?? ''} onChange={(e) => setF('maxAccuracy', e.target.value ? Number(e.target.value) : null)} /></label>
          <label className="flex flex-col gap-1 text-xs text-ink-2">My mistakes ≥<Input type="number" value={filter.minMistakes ?? ''} onChange={(e) => setF('minMistakes', e.target.value ? Number(e.target.value) : null)} /></label>
          <label className="flex flex-col gap-1 text-xs text-ink-2">Analysis
            <Select value={filter.analysis} onChange={(e) => setF('analysis', e.target.value as GameFilter['analysis'])}><option value="">Any</option><option value="done">Reviewed</option><option value="none">Not reviewed</option><option value="queued">Queued</option><option value="failed">Failed</option></Select>
          </label>
          <label className="flex flex-col gap-1 text-xs text-ink-2">Collection
            <Select value={filter.collection} onChange={(e) => setF('collection', e.target.value)}><option value="">Any</option>{collections.map((c) => <option key={c} value={c}>{c}</option>)}</Select>
          </label>
          <label className="flex flex-col gap-1 text-xs text-ink-2">Tag
            <Select value={filter.tag} onChange={(e) => setF('tag', e.target.value)}><option value="">Any</option>{tags.map((c) => <option key={c} value={c}>{c}</option>)}</Select>
          </label>
          <label className="flex items-center gap-2 self-end pb-1.5 text-xs text-ink-2"><input type="checkbox" checked={filter.favorite} onChange={(e) => setF('favorite', e.target.checked)} /> Favourites only</label>
          <label className="flex items-center gap-2 self-end pb-1.5 text-xs text-ink-2"><input type="checkbox" checked={filter.mine} onChange={(e) => setF('mine', e.target.checked)} /> My games only</label>
        </div>
      )}

      {!rows ? (
        <div className="px-6"><Loading label="Reading your library" /></div>
      ) : all!.length === 0 ? (
        <div className="px-4 md:px-6">
          <EmptyState
            title="Your library is empty"
            body={<>Import a PGN file, or fetch your public games from Lichess or Chess.com. Everything stays in this browser. Games you play in ChessLab are saved here automatically.</>}
            action={<><Button variant="primary" onClick={() => setImportOpen(true)}>Import games</Button><Button onClick={() => navigate('/settings#sample')}>Load the sample workspace</Button></>}
          />
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="grid grid-cols-[28px_20px_1fr_1fr_52px] items-center gap-2 border-b border-rule px-4 py-1.5 text-xs text-ink-3 md:grid-cols-[28px_20px_1.2fr_1.2fr_52px_92px_1.4fr_72px_64px] md:px-6">
            <input type="checkbox" aria-label="Select all shown" checked={rows.length > 0 && sel.length === rows.length} onChange={(e) => setSelected(e.target.checked ? new Set(rows.map((r) => r.id)) : new Set())} />
            <span />
            {header('white', 'White')}
            {header('black', 'Black')}
            <span>Result</span>
            <span className="hidden md:block">{header('date', 'Date')}</span>
            <span className="hidden md:block">Opening</span>
            <span className="hidden md:block">Speed</span>
            <span className="hidden md:block">{header('accuracy', 'Accuracy')}</span>
          </div>
          <div ref={parent} className="min-h-0 flex-1 overflow-y-auto">
            {rows.length === 0 && <p className="px-6 py-6 text-sm text-ink-2">No games match these filters.</p>}
            <div style={{ height: virt.getTotalSize(), position: 'relative' }}>
              {virt.getVirtualItems().map((vi) => {
                const g = rows[vi.index]!;
                const oc = userOutcome(g);
                const acc = g.userColor === 'w' ? g.accuracyWhite : g.userColor === 'b' ? g.accuracyBlack : null;
                return (
                  <div
                    key={g.id}
                    style={{ position: 'absolute', top: 0, left: 0, right: 0, height: vi.size, transform: `translateY(${vi.start}px)` }}
                    className="grid cursor-pointer grid-cols-[28px_20px_1fr_1fr_52px] items-center gap-2 border-b border-rule px-4 text-sm hover:bg-surface md:grid-cols-[28px_20px_1.2fr_1.2fr_52px_92px_1.4fr_72px_64px] md:px-6"
                    onClick={() => navigate(g.analysis === 'done' ? `/review/${g.id}` : `/analysis?game=${g.id}`)}
                  >
                    <input type="checkbox" aria-label={`Select ${g.white} vs ${g.black}`} checked={selected.has(g.id)} onClick={(e) => e.stopPropagation()} onChange={(e) => setSelected((s) => { const n = new Set(s); if (e.target.checked) n.add(g.id); else n.delete(g.id); return n; })} />
                    <button type="button" aria-label={g.favorite ? 'Remove from favourites' : 'Add to favourites'} onClick={(e) => { e.stopPropagation(); void db.games.update(g.id, { favorite: g.favorite ? 0 : 1 }); }}>
                      <Star className={cx('h-3.5 w-3.5', g.favorite ? 'fill-inaccuracy text-inaccuracy' : 'text-ink-3')} />
                    </button>
                    <span className={cx('truncate', g.userColor === 'w' && 'font-medium')}>{g.white}{g.whiteElo ? <span className="ml-1 text-xs text-ink-3 tabular">{g.whiteElo}</span> : null}</span>
                    <span className={cx('truncate', g.userColor === 'b' && 'font-medium')}>{g.black}{g.blackElo ? <span className="ml-1 text-xs text-ink-3 tabular">{g.blackElo}</span> : null}</span>
                    <span className={cx('tabular', oc === 'win' && 'text-good', oc === 'loss' && 'text-blunder')}>{g.result === '1/2-1/2' ? '½-½' : g.result}</span>
                    <span className="hidden text-xs text-ink-2 tabular md:block">{g.date.replace(/\.\?\?/g, '')}</span>
                    <span className="hidden truncate text-xs text-ink-2 md:block">{g.eco && <span className="mr-1 text-ink">{g.eco}</span>}{g.opening}</span>
                    <span className="hidden text-xs text-ink-2 md:block">{g.speed === 'unknown' ? '' : g.speed}</span>
                    <span className="hidden text-xs tabular md:block">
                      {g.analysis === 'done' ? (acc !== null ? `${acc.toFixed(1)}` : `${g.accuracyWhite?.toFixed(0)}/${g.accuracyBlack?.toFixed(0)}`) : g.analysis === 'queued' ? <span className="text-ink-3">queued</span> : g.analysis === 'failed' ? <span className="text-blunder">failed</span> : ''}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="flex items-center gap-2 border-t border-rule px-4 py-1.5 text-xs text-ink-3 md:px-6">
            <Microscope className="h-3.5 w-3.5" aria-hidden /> Click a game to open it. Reviewed games open in Game review; others open in Analysis.
          </div>
        </div>
      )}

      <ImportDialog open={importOpen} onOpenChange={setImportOpen} />
      <TagDialog open={tagOpen} onOpenChange={setTagOpen} ids={sel} />
      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete} title={`Delete ${sel.length} game${sel.length === 1 ? '' : 's'}?`} description="Their reviews and opening-index entries are deleted too. This cannot be undone unless you have a backup.">
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirmDelete(false)}>Cancel</Button>
          <Button
            variant="danger"
            onClick={async () => {
              const posKeys = await db.positions.where('gameId').anyOf(sel).primaryKeys();
              const obs = await db.observations.where('refId').anyOf(sel).primaryKeys();
              const r = await applyEffects([del('games', ...sel), del('reviews', ...sel), del('positions', ...posKeys), del('observations', ...obs)]);
              setConfirmDelete(false);
              setSelected(new Set());
              toast(r.ok ? `Deleted ${sel.length} game${sel.length === 1 ? '' : 's'}.` : `Delete failed: ${r.error}`, r.ok ? 'success' : 'error');
            }}
          >
            Delete
          </Button>
        </div>
      </Dialog>
    </div>
  );
}

function TagDialog({ open, onOpenChange, ids }: { open: boolean; onOpenChange: (o: boolean) => void; ids: string[] }) {
  const [tag, setTag] = useState('');
  const [collection, setCollection] = useState('');
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={`Organise ${ids.length} game${ids.length === 1 ? '' : 's'}`}>
      <div className="flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-xs text-ink-2">Add tag<Input value={tag} onChange={(e) => setTag(e.target.value.slice(0, 40))} placeholder="e.g. tournament" /></label>
        <label className="flex flex-col gap-1 text-xs text-ink-2">Add to collection<Input value={collection} onChange={(e) => setCollection(e.target.value.slice(0, 60))} placeholder="e.g. Club championship 2026" /></label>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button
            variant="primary"
            disabled={!tag.trim() && !collection.trim()}
            onClick={async () => {
              await db.games.where('id').anyOf(ids).modify((g) => {
                if (tag.trim() && !g.tags.includes(tag.trim())) g.tags.push(tag.trim());
                if (collection.trim() && !g.collections.includes(collection.trim())) g.collections.push(collection.trim());
              });
              onOpenChange(false);
              setTag('');
              setCollection('');
            }}
          >
            Apply
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
