import { it, expect } from 'vitest';
import { takeCode } from './code';
it('§11.7: discard the code before sending and reject invalid input', () => {
  const input = document.createElement('input');
  const id = crypto.randomUUID();
  input.value = 'sample#example';
  expect(takeCode(input, id)).toEqual({
    action: 'code',
    backend: 'claude',
    code: 'sample#example',
    id,
  });
  expect(input.value).toBe('');
  input.value = 'invalid code';
  expect(takeCode(input, id)).toBeUndefined();
  expect(input.value).toBe('');
});
