import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { usePrefs } from '@/state/prefs';
import { BOARD_THEMES, PIECE_SETS, pieceUrl, boardImage } from '@/board/themes';
import { useDocumentTitle } from '@/app/hooks';
import { Button, Dialog, Field, Input, PageHeader, Section, Select, Switch, cx, ErrorNote } from '@/ui/primitives';
import { detectCapabilities } from '@/engine/capabilities';
import { currentEngineConfig, getEngine, restartEngine } from '@/engine/pool';
import { REVIEW_LIMITS } from '@/data/prefs';
import { storageReport, requestPersistence, formatBytes, type StorageReport } from '@/services/storage';
import { createBackup, readBackup, previewMerge, restoreBackup, TABLE_GROUPS, toCsv, type MergePreview, type ParsedBackup, type RestoreMode } from '@/data/backup';
import { downloadBlob, downloadText, fileStamp } from '@/app/files';
import { db, TABLES } from '@/data/db';
import { applyEffects } from '@/data/effects';
import { loadSampleWorkspace, removeSampleWorkspace } from '@/services/sample';
import { redetectUserGames } from '@/services/imports';
import { toast } from '@/state/toast';
import type { EngineStatus } from '@/engine/types';

export function SettingsPage() {
  useDocumentTitle('Settings');
  const prefs = usePrefs((s) => s.prefs);
  const update = usePrefs((s) => s.update);
  const loc = useLocation();
  useEffect(() => {
    if (loc.hash) document.getElementById(loc.hash.slice(1))?.scrollIntoView();
  }, [loc.hash]);

  return (
    <div>
      <PageHeader title="Settings" subtitle={<>Stored in this browser only. <Link to="/about" className="text-accent underline">Privacy, metrics and licences</Link></>} />
      <div className="grid gap-x-10 px-4 md:px-6 xl:grid-cols-2">
        <div>
          <Section title="Appearance">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Theme">
                <Select value={prefs.theme} onChange={(e) => update({ theme: e.target.value as 'system' })}>
                  <option value="arcade">Arcade night</option>
                  <option value="system">Classic, following the system</option>
                  <option value="light">Classic light</option>
                  <option value="dark">Classic dark</option>
                </Select>
              </Field>
              <Field label={`Piece animation: ${prefs.animationMs} ms`}>
                <input type="range" min={0} max={500} step={20} value={prefs.animationMs} onChange={(e) => update({ animationMs: Number(e.target.value) })} aria-label="Animation speed" />
              </Field>
            </div>
            <div className="mt-3 text-xs text-ink-2">Board</div>
            <div className="mt-1 flex flex-wrap gap-2">
              {BOARD_THEMES.map((t) => (
                <button key={t.id} type="button" aria-pressed={prefs.boardTheme === t.id} onClick={() => update({ boardTheme: t.id })} className={cx('flex flex-col items-center gap-1 rounded-sm border p-1.5 text-xs', prefs.boardTheme === t.id ? 'border-accent bg-accent-soft' : 'border-rule')}>
                  <span className="block h-12 w-12" style={{ backgroundImage: boardImage(t), backgroundSize: '200% 200%' }} />
                  {t.name}
                </button>
              ))}
            </div>
            <div className="mt-3 text-xs text-ink-2">Pieces</div>
            <div className="mt-1 flex flex-wrap gap-2">
              {PIECE_SETS.map((p) => (
                <button key={p.id} type="button" aria-pressed={prefs.pieceSet === p.id} onClick={() => update({ pieceSet: p.id })} title={`${p.author}, ${p.license}`} className={cx('flex flex-col items-center gap-1 rounded-sm border p-1.5 text-xs', prefs.pieceSet === p.id ? 'border-accent bg-accent-soft' : 'border-rule')}>
                  <span className="flex"><img src={pieceUrl(p.id, 'w', 'n')} alt="" className="h-8 w-8" /><img src={pieceUrl(p.id, 'b', 'q')} alt="" className="h-8 w-8" /></span>
                  {p.name}
                </button>
              ))}
            </div>
            <div className="mt-3 grid grid-cols-1 gap-x-6 sm:grid-cols-2">
              <Switch label="Board coordinates" checked={prefs.showCoordinates} onChange={(v) => update({ showCoordinates: v })} />
              <Switch label="Show legal moves" checked={prefs.showLegalMoves} onChange={(v) => update({ showLegalMoves: v })} />
              <Switch label="Always promote to a queen" checked={prefs.autoQueen} onChange={(v) => update({ autoQueen: v })} />
              <Switch label="Evaluation bar" checked={prefs.showEvalBar} onChange={(v) => update({ showEvalBar: v })} />
              <Switch label="Engine arrows" checked={prefs.showBestArrow} onChange={(v) => update({ showBestArrow: v })} />
            </div>
          </Section>

          <Section title="Coach and effects" aside="Rewards for good moves and solved puzzles">
            <div className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
              <Field label="Effects" hint="Reduced keeps labels and sounds without particles or motion. Your system's reduce-motion setting also turns particles off.">
                <Select value={prefs.effects} onChange={(e) => update({ effects: e.target.value as typeof prefs.effects })}>
                  <option value="full">Full: particles, flashes and labels</option>
                  <option value="reduced">Reduced: labels only</option>
                  <option value="off">Off</option>
                </Select>
              </Field>
              <div className="flex flex-col gap-1 pt-5">
                <Switch label="Sound effects" checked={prefs.sound} onChange={(v) => update({ sound: v })} />
                <Switch label="Live move coach" checked={prefs.coach} onChange={(v) => update({ coach: v })} />
              </div>
            </div>
            <p className="mt-2 text-xs text-ink-3">The coach rates each move you play against the computer or on the analysis board, using Stockfish at depth 13 in a separate worker. You earn XP for practice and never lose it. How grades and XP are worked out is in docs/METRICS.md.</p>
          </Section>

          <Section title="Your accounts" aside="Used only to tell which side you played">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Lichess username"><Input value={prefs.usernames.lichess} onChange={(e) => update((p) => ({ usernames: { ...p.usernames, lichess: e.target.value.trim() } }))} /></Field>
              <Field label="Chess.com username"><Input value={prefs.usernames.chesscom} onChange={(e) => update((p) => ({ usernames: { ...p.usernames, chesscom: e.target.value.trim() } }))} /></Field>
              <Field label="Other names you appear as in PGN files" hint="Comma separated, e.g. a name from tournament PGNs.">
                <Input defaultValue={prefs.usernames.other.join(', ')} onBlur={(e) => update((p) => ({ usernames: { ...p.usernames, other: e.target.value.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 10) } }))} />
              </Field>
            </div>
            <Button className="mt-3" size="sm" onClick={async () => toast(`Updated ${await redetectUserGames()} games.`, 'success')}>Re-detect my games</Button>
          </Section>

          <EngineSection />

          <Section title="Training">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Daily session length">
                <Select value={prefs.training.dailyMinutes} onChange={(e) => update((p) => ({ training: { ...p.training, dailyMinutes: Number(e.target.value) as 15 } }))}>
                  {[5, 15, 30, 60].map((m) => <option key={m} value={m}>{m} minutes</option>)}
                </Select>
              </Field>
              <Field label="Backup reminder" hint="0 turns the reminder off.">
                <Select value={prefs.backupReminderDays} onChange={(e) => update({ backupReminderDays: Number(e.target.value) })}>
                  {[0, 7, 14, 30, 90].map((d) => <option key={d} value={d}>{d === 0 ? 'Off' : `Every ${d} days`}</option>)}
                </Select>
              </Field>
            </div>
          </Section>
        </div>
        <div>
          <DataSection />
        </div>
      </div>
    </div>
  );
}

function EngineSection() {
  const prefs = usePrefs((s) => s.prefs);
  const update = usePrefs((s) => s.update);
  const caps = detectCapabilities();
  const cfg = currentEngineConfig();
  const [status, setStatus] = useState<EngineStatus>({ state: 'idle' });
  useEffect(() => getEngine('analysis').subscribe(setStatus), []);
  return (
    <Section title="Engine" aside={status.state === 'ready' ? status.name : status.state === 'failed' ? 'failed to start' : status.state === 'loading' ? 'loading…' : 'not loaded yet'}>
      <dl className="mb-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-ink-3">Build in use</dt><dd>Stockfish 19 lite, {cfg.flavor === 'lite' ? `multi-threaded (${cfg.threads} threads)` : 'single-threaded'}</dd>
        <dt className="text-ink-3">WebAssembly</dt><dd>{caps.wasm ? 'available' : 'not available — the engine cannot run in this browser'}</dd>
        <dt className="text-ink-3">Multi-threading</dt><dd>{caps.threadsAvailable ? `available, ${caps.hardwareConcurrency} logical cores` : 'unavailable: the page is not cross-origin isolated (GitHub Pages cannot send the required headers)'}</dd>
      </dl>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Threads" hint={caps.threadsAvailable ? undefined : 'Only used when the page is cross-origin isolated.'}>
          <Select disabled={!caps.threadsAvailable} value={prefs.engine.threads} onChange={(e) => update((p) => ({ engine: { ...p.engine, threads: Number(e.target.value) } }))}>
            {Array.from({ length: Math.max(1, caps.hardwareConcurrency) }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
          </Select>
        </Field>
        <Field label="Hash memory">
          <Select value={prefs.engine.hashMb} onChange={(e) => update((p) => ({ engine: { ...p.engine, hashMb: Number(e.target.value) } }))}>
            {[16, 32, 64, 128, 256].map((n) => <option key={n} value={n}>{n} MB</option>)}
          </Select>
        </Field>
        <Field label="Default analysis lines">
          <Select value={prefs.engine.multipv} onChange={(e) => update((p) => ({ engine: { ...p.engine, multipv: Number(e.target.value) } }))}>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}</Select>
        </Field>
        <Field label={`Analysis depth: ${prefs.engine.analysisDepth}`}>
          <input type="range" min={10} max={36} value={prefs.engine.analysisDepth} onChange={(e) => update((p) => ({ engine: { ...p.engine, analysisDepth: Number(e.target.value) } }))} aria-label="Analysis depth" />
        </Field>
        <Field label="Game review strength">
          <Select value={prefs.review.preset} onChange={(e) => update({ review: { preset: e.target.value as 'standard' } })}>
            {Object.entries(REVIEW_LIMITS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </Select>
        </Field>
      </div>
      <Button className="mt-3" size="sm" onClick={() => { restartEngine('analysis'); restartEngine('batch'); restartEngine('play'); toast('Engines restarted.'); }}>Restart engines</Button>
    </Section>
  );
}

function DataSection() {
  const prefs = usePrefs((s) => s.prefs);
  const update = usePrefs((s) => s.update);
  const [report, setReport] = useState<StorageReport | null>(null);
  const [groups, setGroups] = useState<string[]>(TABLE_GROUPS.map((g) => g.id));
  const [busy, setBusy] = useState(false);
  const [parsed, setParsed] = useState<ParsedBackup | null>(null);
  const [preview, setPreview] = useState<MergePreview[] | null>(null);
  const [mode, setMode] = useState<RestoreMode>('merge-keep');
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [wipe, setWipe] = useState(false);
  const [wipeText, setWipeText] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const sampleCount = useLiveQuery(() => db.games.where('sample').equals(1).count(), []);
  const refresh = () => void storageReport().then(setReport);
  useEffect(refresh, []);

  const backup = async () => {
    setBusy(true);
    try {
      const { blob, manifest } = await createBackup(groups);
      downloadBlob(`chesslab-backup-${fileStamp()}.zip`, blob);
      if (groups.length === TABLE_GROUPS.length) update({ lastBackupAt: Date.now() });
      toast(`Backup created: ${Object.values(manifest.tables).reduce((s, t) => s + t.count, 0)} records.`, 'success');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Section title="Storage" aside={report?.supported ? `${formatBytes(report.usage)} used of ${formatBytes(report.quota)} available` : undefined}>
        <p className="text-sm text-ink-2">Everything ChessLab stores lives in this browser’s IndexedDB. Clearing site data, private-browsing mode or the browser’s own storage cleanup can delete it. Keep backups.</p>
        <p className="mt-2 text-sm">
          Persistent storage: <span className="font-medium">{report?.persisted === true ? 'granted — the browser will not evict this data automatically' : report?.persisted === false ? 'not granted — the browser may evict data under storage pressure' : 'not supported by this browser'}</span>
        </p>
        {report?.persisted === false && <Button className="mt-2" size="sm" onClick={async () => { const r = await requestPersistence(); toast(r ? 'Persistent storage granted.' : 'The browser declined. It may grant it later, for example after installing the app.'); refresh(); }}>Request persistent storage</Button>}
        {prefs.lastBackupAt && <p className="mt-2 text-xs text-ink-3">Last full backup: {new Date(prefs.lastBackupAt).toLocaleString()}</p>}
      </Section>

      <Section title="Back up">
        <fieldset className="grid grid-cols-1 gap-1 text-sm sm:grid-cols-2">
          <legend className="sr-only">What to include</legend>
          {TABLE_GROUPS.map((g) => (
            <label key={g.id} className="flex items-center gap-2"><input type="checkbox" checked={groups.includes(g.id)} onChange={(e) => setGroups((x) => (e.target.checked ? [...x, g.id] : x.filter((y) => y !== g.id)))} /> {g.label}</label>
          ))}
        </fieldset>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="primary" busy={busy} disabled={!groups.length} onClick={() => void backup()}>{groups.length === TABLE_GROUPS.length ? 'Download full backup' : 'Download selected data'}</Button>
          <Button onClick={async () => { const gs = await db.games.toArray(); downloadText(`chesslab-games-${fileStamp()}.pgn`, gs.map((g) => g.pgn.trim()).join('\n\n') + '\n', 'application/x-chess-pgn'); }}>All games as PGN</Button>
          <Button onClick={async () => { const all = await Promise.all(TABLES.filter((t) => t !== 'engineCache').map(async (t) => [t, await db.table(t).toArray()] as const)); downloadText(`chesslab-export-${fileStamp()}.json`, JSON.stringify({ format: 'chesslab-json-export', exportedAt: new Date().toISOString(), tables: Object.fromEntries(all) }), 'application/json'); }}>Everything as JSON</Button>
          <Button onClick={async () => {
            const gs = await db.games.toArray();
            downloadText(`chesslab-games-${fileStamp()}.csv`, toCsv(gs.map((g) => ({ date: g.date, white: g.white, black: g.black, result: g.result, white_elo: g.whiteElo, black_elo: g.blackElo, eco: g.eco, opening: g.opening, speed: g.speed, my_colour: g.userColor ?? '', accuracy_white: g.accuracyWhite?.toFixed(1) ?? '', accuracy_black: g.accuracyBlack?.toFixed(1) ?? '', my_mistakes: g.mistakeCount ?? '' }))), 'text/csv');
          }}>Game statistics as CSV</Button>
          <Button onClick={async () => { const at = await db.puzzleAttempts.toArray(); downloadText(`chesslab-puzzles-${fileStamp()}.csv`, toCsv(at.map((a) => ({ date: new Date(a.at).toISOString(), puzzle: a.puzzleId, mode: a.mode, solved: a.success, seconds: (a.timeMs / 1000).toFixed(1), hint: a.hintUsed, puzzle_rating: a.puzzleRating, rating_after: a.ratingAfter?.toFixed(0) ?? '' }))), 'text/csv'); }}>Puzzle history as CSV</Button>
        </div>
        <p className="mt-2 text-xs text-ink-3">Backups are .zip archives with a manifest and a SHA-256 checksum per table. The engine cache is not included; it rebuilds itself.</p>
      </Section>

      <Section title="Restore">
        <p className="text-sm text-ink-2">Choose a ChessLab backup. It is checked and summarised before anything changes.</p>
        <input ref={fileRef} type="file" accept=".zip,application/zip" className="hidden" onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          setRestoreError(null);
          try {
            const p = await readBackup(f);
            setParsed(p);
            setPreview(await previewMerge(p));
          } catch (err) {
            setRestoreError((err as Error).message);
          }
        }} />
        <Button className="mt-2" onClick={() => fileRef.current?.click()}>Choose a backup file</Button>
        {restoreError && <div className="mt-2"><ErrorNote title="This backup cannot be restored" body={restoreError} /></div>}
      </Section>

      <Section title="Sample workspace">
        <p className="text-sm text-ink-2">Five classic games (1851–1956) and a short study, clearly marked as samples. They let you try reviews and the explorer before importing your own games.</p>
        <div className="mt-2 flex gap-2" id="sample">
          <Button disabled={!!sampleCount} onClick={async () => { const r = await loadSampleWorkspace(); toast(`Loaded ${r.games} sample games and a sample study.`, 'success'); }}>Load the sample workspace</Button>
          <Button variant="ghost" disabled={!sampleCount} onClick={async () => toast(`Removed ${await removeSampleWorkspace()} sample games and the sample study.`)}>Remove it</Button>
        </div>
      </Section>

      <Section title="Delete everything">
        <p className="text-sm text-ink-2">Deletes every game, review, repertoire, study and setting from this browser.</p>
        <Button className="mt-2" variant="danger" onClick={() => setWipe(true)}>Delete all ChessLab data…</Button>
      </Section>

      <Dialog open={!!parsed} onOpenChange={(o) => !o && (setParsed(null), setPreview(null))} title="Restore backup" description={parsed ? `${parsed.manifest.app}, created ${new Date(parsed.manifest.createdAt).toLocaleString()} (schema ${parsed.manifest.schemaVersion})` : undefined} wide>
        {parsed && preview && (
          <div className="flex flex-col gap-3 text-sm">
            {parsed.warnings.map((w) => <p key={w} className="text-inaccuracy">{w}</p>)}
            <table className="w-full">
              <thead className="text-left text-xs text-ink-3"><tr className="border-b border-rule"><th className="py-1 font-normal">Table</th><th className="py-1 text-right font-normal">In backup</th><th className="py-1 text-right font-normal">New</th><th className="py-1 text-right font-normal">Identical</th><th className="py-1 text-right font-normal">Different</th></tr></thead>
              <tbody>{preview.map((p) => <tr key={p.table} className="border-b border-rule tabular"><td className="py-1">{p.table}</td><td className="py-1 text-right">{p.incoming}</td><td className="py-1 text-right">{p.added}</td><td className="py-1 text-right">{p.identical}</td><td className={cx('py-1 text-right', p.conflicting > 0 && 'text-inaccuracy')}>{p.conflicting}</td></tr>)}</tbody>
            </table>
            <fieldset className="flex flex-col gap-1">
              <legend className="mb-1 text-xs text-ink-3">How to apply</legend>
              <label className="flex items-start gap-2"><input type="radio" name="mode" checked={mode === 'merge-keep'} onChange={() => setMode('merge-keep')} /> <span><span className="font-medium">Merge, keep my current versions.</span> Adds new records; records that differ stay as they are now.</span></label>
              <label className="flex items-start gap-2"><input type="radio" name="mode" checked={mode === 'merge-incoming'} onChange={() => setMode('merge-incoming')} /> <span><span className="font-medium">Merge, prefer the backup.</span> Adds new records and overwrites the ones that differ.</span></label>
              <label className="flex items-start gap-2"><input type="radio" name="mode" checked={mode === 'replace'} onChange={() => setMode('replace')} /> <span><span className="font-medium">Replace.</span> Empties the tables in this backup first. Download a backup of your current data before using this.</span></label>
            </fieldset>
            <div className="flex justify-between gap-2">
              <Button onClick={() => void backup()}>Back up current data first</Button>
              <span className="flex gap-2">
                <Button variant="ghost" onClick={() => setParsed(null)}>Cancel</Button>
                <Button variant={mode === 'replace' ? 'danger' : 'primary'} busy={busy} onClick={async () => {
                  setBusy(true);
                  try {
                    const r = await restoreBackup(parsed, mode);
                    toast(`Restored ${r.written} records. Reloading…`, 'success');
                    setTimeout(() => location.reload(), 900);
                  } catch (e) {
                    toast((e as Error).message, 'error');
                  } finally {
                    setBusy(false);
                    setParsed(null);
                  }
                }}>Restore</Button>
              </span>
            </div>
          </div>
        )}
      </Dialog>
      <Dialog open={wipe} onOpenChange={setWipe} title="Delete all ChessLab data?" description="This cannot be undone. Type delete to confirm.">
        <Input value={wipeText} onChange={(e) => setWipeText(e.target.value)} aria-label="Type delete to confirm" />
        <div className="mt-3 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setWipe(false)}>Cancel</Button>
          <Button variant="danger" disabled={wipeText.trim().toLowerCase() !== 'delete'} onClick={async () => { await applyEffects(TABLES.map((t) => ({ kind: 'clear' as const, table: t }))); localStorage.clear(); location.reload(); }}>Delete everything</Button>
        </div>
      </Dialog>
    </>
  );
}
