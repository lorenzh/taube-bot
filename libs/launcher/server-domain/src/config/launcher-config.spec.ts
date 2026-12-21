import { describe, expect, it } from 'bun:test';
import { parseSecret } from './launcher-config';

describe('parseSecret', () => {
  it('§8.1: refuses a shared secret shorter than 32 characters', () => {
    expect(parseSecret('synthetic-short-secret\n')).toBeUndefined();
  });

  it('§8.1: accepts a secret of 64 hex characters with a trailing newline', () => {
    const secret = 'a1'.repeat(32);

    expect(parseSecret(`${secret}\n`)).toBe(secret);
  });
});
