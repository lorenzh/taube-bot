import { describe, expect, it } from 'vitest';
import { canSearch } from './index';

describe('§11.2: search text', () => {
  it('ignores a blank query and accepts non-Latin text', () => {
    expect(canSearch('  ')).toBe(false);
    expect(canSearch('東京')).toBe(true);
    expect(canSearch('*')).toBe(false);
  });
});
