/**
 * After a new version is deployed, a tab that is still running the old one
 * can ask for a code chunk that no longer exists. When that happens, load
 * the new version once instead of showing an error. The guard stops a reload
 * loop if the chunk is missing for some other reason.
 */
const KEY = 'chesslab:chunk-reload';
const WINDOW_MS = 30_000;

export function isStaleChunkError(message: string | undefined): boolean {
  return Boolean(message && /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(message));
}

/** Reloads the page if it hasn't just done so. Returns whether it reloaded. */
export function reloadForNewVersion(): boolean {
  try {
    const last = Number(sessionStorage.getItem(KEY) ?? 0);
    if (Date.now() - last < WINDOW_MS) return false;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    return false;
  }
  window.location.reload();
  return true;
}

export function installStaleChunkRecovery() {
  window.addEventListener('vite:preloadError', (e) => {
    if (reloadForNewVersion()) e.preventDefault();
  });
}
