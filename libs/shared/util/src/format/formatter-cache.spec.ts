import { describe, expect, it } from 'bun:test';
import { cachedFormatter } from './formatter-cache';

describe('§10.4: Intl formatters are built once per language and options', () => {
  it('returns the formatter built for the same key', () => {
    const first = cachedFormatter('spec|de', () => new Intl.NumberFormat('de'));
    expect(cachedFormatter('spec|de', () => new Intl.NumberFormat('de'))).toBe(first);
  });

  it('builds a new formatter for another key', () => {
    const german = cachedFormatter('spec|de', () => new Intl.NumberFormat('de'));
    expect(cachedFormatter('spec|en', () => new Intl.NumberFormat('en'))).not.toBe(german);
  });
});
