import { expect, it } from 'bun:test';
import { LoginCommand } from './index';
it('§11.7: the owner can only submit a single code to a specific Claude session', () => {
  const input = {
    action: 'code',
    backend: 'claude',
    id: crypto.randomUUID(),
    code: 'test-123#example',
  };
  expect(LoginCommand.safeParse(input).success).toBe(true);
  for (const change of [
    { code: 'a\nb' },
    { code: '\x1b[A' },
    { backend: 'grok' },
    { argv: ['sh'] },
    { id: '' },
  ]) {
    expect(LoginCommand.safeParse({ ...input, ...change }).success).toBe(false);
  }
});
