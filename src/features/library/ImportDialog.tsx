import { useRef, useState } from 'react';
import { FileUp } from 'lucide-react';
import { Button, Dialog, Field, Input, Progress, Tabs, Textarea, ErrorNote, Unavailable } from '@/ui/primitives';
import { importPgnText, fetchLichessGames, fetchChessComGames, type ImportProgress, type ImportSummary, NetworkUnavailable } from '@/services/imports';
import { usePrefs } from '@/state/prefs';
import { useOnline } from '@/app/hooks';
import { db } from '@/data/db';
import { applyEffects, put } from '@/data/effects';
import { requestPersistence } from '@/services/storage';

const MAX_FILE = 200 * 1024 * 1024;

export function ImportDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const prefs = usePrefs((s) => s.prefs);
  const update = usePrefs((s) => s.update);
  const online = useOnline();
  const [progress, setProgress] = useState<ImportProgress | null>(null);
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [paste, setPaste] = useState('');
  const [lichessUser, setLichessUser] = useState(prefs.usernames.lichess);
  const [lichessMax, setLichessMax] = useState(200);
  const [ccUser, setCcUser] = useState(prefs.usernames.chesscom);
  const [ccMonths, setCcMonths] = useState(3);
  const [drag, setDrag] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);
  const busy = progress !== null && progress.phase !== 'done' && progress.phase !== 'failed';

  const run = async (label: string, source: 'file' | 'paste' | 'lichess' | 'chesscom', getText: () => Promise<string>) => {
    setError(null);
    setSummary(null);
    setProgress({ phase: source === 'lichess' || source === 'chesscom' ? 'fetching' : 'parsing', fraction: null, parsed: 0, added: 0, duplicates: 0 });
    try {
      const text = await getText();
      if (!text.trim()) throw new Error('No games were found.');
      const s = await importPgnText(text, source, label, setProgress);
      setSummary(s);
      void requestPersistence();
    } catch (e) {
      setProgress(null);
      setError(e instanceof NetworkUnavailable ? e.message : e instanceof Error ? e.message : String(e));
    }
  };

  const onFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const list = [...files];
    const total = list.reduce((s, f) => s + f.size, 0);
    if (total > MAX_FILE) {
      setError('These files add up to more than 200 MB. Import them in smaller groups.');
      return;
    }
    void run(list.map((f) => f.name).join(', '), 'file', async () => (await Promise.all(list.map((f) => f.text()))).join('\n\n'));
  };

  const result = summary && (
    <div className="mt-3 border-t border-rule pt-3 text-sm">
      <p className="font-medium">
        Imported {summary.added} new game{summary.added === 1 ? '' : 's'}
        {summary.duplicates ? `; ${summary.duplicates} already in your library` : ''}.
      </p>
      {summary.errors.length > 0 && (
        <details className="mt-1 text-ink-2">
          <summary className="cursor-pointer">{summary.errors.length} game{summary.errors.length === 1 ? '' : 's'} could not be read</summary>
          <ul className="mt-1 max-h-32 overflow-y-auto text-xs">
            {summary.errors.slice(0, 50).map((e) => (
              <li key={e.index}>Game {e.index + 1}: {e.message}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );

  const status = progress && (
    <div className="mt-3">
      <Progress value={progress.phase === 'fetching' ? null : progress.fraction} label={progress.phase === 'fetching' ? 'Downloading…' : progress.phase === 'done' ? 'Done' : `${progress.parsed} read, ${progress.added} new`} />
    </div>
  );

  const offline = !online && <Unavailable title="You are offline" body="Online imports need a connection. File and pasted PGN imports work offline." />;

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!busy) { onOpenChange(o); if (!o) { setProgress(null); setSummary(null); setError(null); } } }} title="Import games" description="Games are parsed in the background and stored only in this browser." wide>
      <Tabs
        tabs={[
          {
            id: 'file',
            label: 'PGN file',
            content: (
              <div className="pt-3">
                <div
                  onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
                  onDragLeave={() => setDrag(false)}
                  onDrop={(e) => { e.preventDefault(); setDrag(false); onFiles(e.dataTransfer.files); }}
                  className={`flex flex-col items-center gap-2 rounded-sm border border-dashed px-4 py-8 text-center text-sm ${drag ? 'border-accent bg-accent-soft' : 'border-rule-strong'}`}
                >
                  <FileUp className="h-5 w-5 text-ink-3" aria-hidden />
                  <p>Drop .pgn files here, or</p>
                  <Button onClick={() => fileRef.current?.click()} disabled={busy}>Choose files</Button>
                  <input ref={fileRef} type="file" accept=".pgn,.txt,application/x-chess-pgn,text/plain" multiple className="hidden" onChange={(e) => onFiles(e.target.files)} />
                  <p className="text-xs text-ink-3">Multi-game files are fine. Up to 200 MB per import. Duplicates are skipped.</p>
                </div>
              </div>
            ),
          },
          {
            id: 'paste',
            label: 'Paste',
            content: (
              <div className="flex flex-col gap-2 pt-3">
                <Textarea rows={8} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="[Event &quot;…&quot;]&#10;&#10;1. e4 e5 2. Nf3 …" aria-label="PGN text" />
                <div><Button variant="primary" disabled={busy || !paste.trim()} onClick={() => run('Pasted PGN', 'paste', async () => paste)}>Import</Button></div>
              </div>
            ),
          },
          {
            id: 'lichess',
            label: 'Lichess',
            content: (
              <div className="flex flex-col gap-3 pt-3">
                {offline}
                <p className="text-sm text-ink-2">Downloads your public games through the Lichess API. No password or account link is needed.</p>
                <div className="grid grid-cols-[1fr_120px] gap-2">
                  <Field label="Lichess username" htmlFor="li-user"><Input id="li-user" value={lichessUser} onChange={(e) => setLichessUser(e.target.value.trim())} autoComplete="off" /></Field>
                  <Field label="Most recent" htmlFor="li-max"><Input id="li-max" type="number" min={1} max={5000} value={lichessMax} onChange={(e) => setLichessMax(Number(e.target.value))} /></Field>
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="primary"
                    disabled={busy || !online || !lichessUser}
                    onClick={() => {
                      update((p) => ({ usernames: { ...p.usernames, lichess: lichessUser } }));
                      abort.current = new AbortController();
                      void run(`Lichess: ${lichessUser}`, 'lichess', async () => {
                        const sinceKey = `lichess-since:${lichessUser.toLowerCase()}`;
                        const since = ((await db.meta.get(sinceKey))?.value as number | undefined) ?? null;
                        const text = await fetchLichessGames(lichessUser, lichessMax, since, abort.current!.signal);
                        await applyEffects([put('meta', { key: sinceKey, value: Date.now() })]);
                        return text;
                      });
                    }}
                  >
                    Import from Lichess
                  </Button>
                  {busy && progress?.phase === 'fetching' && <Button onClick={() => abort.current?.abort()}>Cancel</Button>}
                </div>
                <p className="text-xs text-ink-3">Later imports for the same name only fetch games played since the last import.</p>
              </div>
            ),
          },
          {
            id: 'chesscom',
            label: 'Chess.com',
            content: (
              <div className="flex flex-col gap-3 pt-3">
                {offline}
                <p className="text-sm text-ink-2">Uses the Chess.com Published-Data API, one monthly archive at a time.</p>
                <div className="grid grid-cols-[1fr_120px] gap-2">
                  <Field label="Chess.com username" htmlFor="cc-user"><Input id="cc-user" value={ccUser} onChange={(e) => setCcUser(e.target.value.trim())} autoComplete="off" /></Field>
                  <Field label="Months" htmlFor="cc-months"><Input id="cc-months" type="number" min={1} max={120} value={ccMonths} onChange={(e) => setCcMonths(Number(e.target.value))} /></Field>
                </div>
                <div>
                  <Button
                    variant="primary"
                    disabled={busy || !online || !ccUser}
                    onClick={() => {
                      update((p) => ({ usernames: { ...p.usernames, chesscom: ccUser } }));
                      abort.current = new AbortController();
                      void run(`Chess.com: ${ccUser}`, 'chesscom', () => fetchChessComGames(ccUser, ccMonths, (d, t) => setProgress((p) => p && { ...p, phase: 'fetching', fraction: d / t }), abort.current!.signal));
                    }}
                  >
                    Import from Chess.com
                  </Button>
                </div>
              </div>
            ),
          },
        ]}
      />
      {status}
      {error && <div className="mt-3"><ErrorNote title="Import did not finish" body={error} /></div>}
      {result}
    </Dialog>
  );
}
