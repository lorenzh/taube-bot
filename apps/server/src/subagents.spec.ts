import { expect, it } from 'bun:test';
import { routesFor } from './subagents';
it('§9.5: rejects malformed sub-agent routes before reading data or issuing a stop', async () => {
  const api = routesFor(
    {
      detail: async () => {
        throw Error('unexpected history');
      },
      list: () => {
        throw Error('unexpected list');
      },
      stop: async () => {
        throw Error('unexpected stop');
      },
    },
    async (_, next) => next(),
  );
  for (const url of ['/bad!', '/research/%20', '/research?offset=-1', '/research?offset=abc'])
    expect((await api.request(url)).status).toBe(400);
  expect((await api.request('/research/%20/stop', { method: 'POST' })).status).toBe(400);
});
