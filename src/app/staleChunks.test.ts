import { describe, expect, it } from 'vitest';
import { isStaleChunkError } from './staleChunks';

describe('isStaleChunkError', () => {
  it('recognises missing-chunk errors from Chrome, Safari and Firefox', () => {
    expect(isStaleChunkError('Failed to fetch dynamically imported module: https://x/assets/SettingsPage-FZiqotfu.js')).toBe(true);
    expect(isStaleChunkError('Importing a module script failed.')).toBe(true);
    expect(isStaleChunkError('error loading dynamically imported module: https://x/a.js')).toBe(true);
  });
  it('ignores other errors', () => {
    expect(isStaleChunkError("Cannot read properties of undefined (reading 'fen')")).toBe(false);
    expect(isStaleChunkError(undefined)).toBe(false);
  });
});
