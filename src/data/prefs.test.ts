import { describe, expect, it } from 'vitest';
import { DEFAULT_PREFS, parsePrefs } from './prefs';

describe('prefs migration to the Arcade look', () => {
  it('makes Arcade and the Nebula board the defaults', () => {
    expect(DEFAULT_PREFS.theme).toBe('arcade');
    expect(DEFAULT_PREFS.boardTheme).toBe('nebula');
  });
  it('moves settings that were still on the old defaults', () => {
    const p = parsePrefs({ theme: 'system', boardTheme: 'slate', sound: false });
    expect(p).toMatchObject({ theme: 'arcade', boardTheme: 'nebula', sound: false, designVersion: 2 });
  });
  it('keeps an explicit light or dark choice and another board', () => {
    expect(parsePrefs({ theme: 'dark', boardTheme: 'walnut' })).toMatchObject({ theme: 'dark', boardTheme: 'walnut' });
  });
  it('does not migrate twice', () => {
    expect(parsePrefs({ theme: 'system', boardTheme: 'slate', designVersion: 2 })).toMatchObject({ theme: 'system', boardTheme: 'slate' });
  });
});
