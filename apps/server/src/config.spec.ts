import { describe, expect, it } from 'bun:test';
import { DEFAULT_PORT, readPort } from './config';

describe('readPort', () => {
  it('uses PORT when it is set', () => {
    expect(readPort({ PORT: '9090' })).toBe(9090);
  });

  it('falls back to the default port when PORT is unset', () => {
    expect(readPort({})).toBe(DEFAULT_PORT);
  });
});
