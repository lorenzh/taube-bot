import { expect, it } from 'bun:test';
import { RoutineInput } from './index';
it('§7: defaults to catching up once and bounds routine input', () => {
  const input = { name: 'News', schedule: '0 7 * * *', prompt: 'Summarize' };
  expect(RoutineInput.parse(input)).toMatchObject({ catchUp: 'once', enabled: true });
  expect(RoutineInput.safeParse({ ...input, prompt: 'x'.repeat(16001) }).success).toBe(false);
});
