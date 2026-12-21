import { describe, expect, it } from 'bun:test';
import { createHtmlPolicy } from './html-policy';

describe('createHtmlPolicy', () => {
  it('§10.4: registers a Trusted Types policy whose createHTML sanitizes', () => {
    const created: string[] = [];
    const factory = {
      createPolicy: (name: string, rules: { createHTML?(input: string): string }) => {
        created.push(name);
        return { createHTML: (input: string) => ({ trusted: rules.createHTML?.(input) }) };
      },
    };

    const policy = createHtmlPolicy('taube-bot-markdown', (html) => `clean(${html})`, factory);

    expect(created).toEqual(['taube-bot-markdown']);
    expect(policy.createHTML('<b>')).toEqual({ trusted: 'clean(<b>)' });
  });

  it('returns the sanitized string where the browser has no Trusted Types', () => {
    const policy = createHtmlPolicy('x', (html) => html.toUpperCase(), undefined);

    expect(policy.createHTML('ab')).toBe('AB');
  });
});
