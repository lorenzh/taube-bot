import { expect, it } from 'bun:test';
import { openContext } from '@taube-bot/chat/server-domain';
import { openMemoryDatabase } from '@taube-bot/platform/db';
import { createContextRoutes } from './context';
it('guards owner commands and rejects malformed or oversized input without reflecting it', async () => {
  const api = createContextRoutes({
    store: openContext({
      db: openMemoryDatabase(),
      now: () => new Date(),
      instructions: () => undefined,
    }),
    guard: async (c, next) => {
      if (c.req.header('authorization') !== 'owner') return c.body(null, 401);
      return next();
    },
  });
  const call = (input: string, authorization = 'owner') =>
    api.request('/', { method: 'POST', headers: { authorization }, body: input });
  expect((await call('{}', '')).status).toBe(401);
  const bad = await call('{"action":"saveSettings","text":"synthetic"}');
  expect(bad.status).toBe(400);
  expect(await bad.text()).not.toContain('synthetic');
  expect(bad.headers.get('cache-control')).toBe('no-store');
  expect((await call('x'.repeat(17000))).status).toBe(413);
});
