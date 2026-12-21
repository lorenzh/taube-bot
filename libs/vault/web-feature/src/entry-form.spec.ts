import { describe, expect, it } from 'vitest';
import { formatFields, openFields, splitNames, takeValues, auditParams } from './entry-form';
describe('§5.2: rules and write-only fields', () => {
  it('preserves public field values containing equals signs and rejects duplicate names', () => {
    expect(openFields('login=abc=def')).toEqual({ login: 'abc=def' });
    expect(openFields('login=me\nlogin=you')).toBeNull();
    expect(openFields('missing')).toBeNull();
    expect(openFields('')).toEqual({});
    const multiline = { address: 'line 1\r\nline 2\\name' };
    expect(openFields(formatFields(multiline))).toEqual(multiline);
    expect(splitNames('git, curl  gh')).toEqual(['git', 'curl', 'gh']);
  });
  it('§5.1: clears password controls and skips blank replacements', () => {
    const form = document.createElement('form');
    for (const name of ['pat', 'token']) {
      const input = document.createElement('input');
      input.type = 'password';
      input.name = name;
      form.append(input);
      if (name === 'pat') input.value = '  sample  ';
    }
    expect(takeValues(form)).toEqual({ pat: '  sample  ' });
    expect(new FormData(form).get('pat')).toBe('');
  });
  it('§6: keeps filters on the next page and omits empty ones', () => {
    expect(auditParams({ agentId: 'example', type: '', cursor: '25' })).toEqual({
      agentId: 'example',
      cursor: '25',
    });
  });
});
