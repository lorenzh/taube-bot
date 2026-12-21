import { expect, it } from 'bun:test';
import { createPushRoutes } from './index';
const service = {
  status: () => ({ publicKey: 'test', approvals: false }),
  save: () => true,
  remove: () => undefined,
};
it('§11.6: requires a session for every operation', async () => {
  const app = createPushRoutes(service, async (c) => c.body(null, 401));
  for (const method of ['GET', 'PUT', 'DELETE'])
    expect((await app.request('/', { method })).status).toBe(401);
});
it('§11.6: rejects invalid and oversized subscription bodies', async () => {
  const app = createPushRoutes(service, async (_c, next) => next());
  for (const method of ['PUT', 'DELETE']) {
    expect((await app.request('/', { method, body: '{}' })).status).toBe(400);
    expect((await app.request('/', { method, body: 'x'.repeat(9000) })).status).toBe(413);
  }
});
