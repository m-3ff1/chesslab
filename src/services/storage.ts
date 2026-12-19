export interface StorageReport {
  persisted: boolean | null;
  usage: number | null;
  quota: number | null;
  supported: boolean;
}

/** Asks the browser to exempt ChessLab's data from automatic eviction and reports what it actually granted. */
export async function requestPersistence(): Promise<boolean | null> {
  try {
    if (!navigator.storage?.persist) return null;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return null;
  }
}

export async function storageReport(): Promise<StorageReport> {
  const s = navigator.storage;
  if (!s) return { persisted: null, usage: null, quota: null, supported: false };
  const [persisted, est] = await Promise.all([s.persisted?.().catch(() => null) ?? null, s.estimate?.().catch(() => null) ?? null]);
  return { persisted, usage: est?.usage ?? null, quota: est?.quota ?? null, supported: true };
}

export function formatBytes(n: number | null): string {
  if (n === null) return 'unknown';
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
}
