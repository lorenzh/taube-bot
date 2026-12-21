import { expect, it } from 'bun:test';
import { openMemoryDatabase } from '@taube-bot/platform/db';
import { searchRoutes } from './search';

it('§11.2: requires the owner session for queries and history', async () => {
  const api = searchRoutes(openMemoryDatabase(), async (c) => c.body(null, 401));
  expect((await api.request('/', { method: 'POST' })).status).toBe(401);
  expect((await api.request('/2')).status).toBe(401);
});

it('§11.2: rejects invalid or oversized input before querying', async () => {
  const api = searchRoutes(openMemoryDatabase(), async (_, next) => next());
  for (const q of ['', ' ', 'x'.repeat(161), '\0', '*']) {
    const response = await api.request('/', { method: 'POST', body: JSON.stringify({ q }) });
    expect(response.status).toBe(400);
  }
  expect((await api.request('/x')).status).toBe(400);
});
