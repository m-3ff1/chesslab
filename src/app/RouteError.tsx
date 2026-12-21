import { useEffect } from 'react';
import { Link, useRouteError } from 'react-router';
import { isStaleChunkError, reloadForNewVersion } from './staleChunks';

export function RouteError({ notFound }: { notFound?: boolean }) {
  const err = useRouteError() as Error | undefined;
  const stale = !notFound && isStaleChunkError(err?.message);
  useEffect(() => {
    if (stale) reloadForNewVersion();
  }, [stale]);
  if (stale)
    return (
      <div className="mx-auto max-w-xl px-6 py-16">
        <h1 className="text-lg font-semibold">ChessLab has been updated</h1>
        <p className="mt-2 text-sm text-ink-2">Loading the new version. If this page stays, reload it.</p>
      </div>
    );
  return (
    <div className="mx-auto max-w-xl px-6 py-16">
      <h1 className="text-lg font-semibold">{notFound ? 'This page does not exist' : 'Something broke on this page'}</h1>
      <p className="mt-2 text-sm text-ink-2">
        {notFound
          ? 'The address may be from an older version of ChessLab.'
          : 'Your saved data is not affected. Reload the page; if the problem keeps happening, export a backup from Settings and report the message below.'}
      </p>
      {!notFound && err?.message && <pre className="mt-4 overflow-x-auto rounded-sm bg-surface-2 p-3 text-xs">{err.message}</pre>}
      <div className="mt-6 flex gap-3 text-sm">
        <Link className="text-accent underline" to="/">Go to Today</Link>
        <button type="button" className="text-accent underline" onClick={() => location.reload()}>Reload</button>
      </div>
    </div>
  );
}
