import { it, expect } from 'bun:test';
import { createTestAgentApi, RESEARCH } from '@taube-bot/agent-api/server-domain/testing';
import { createLogger } from '@taube-bot/platform/server-kit';
import { createTestVault } from '@taube-bot/vault/server-domain/testing';
import { createAgentApiRoutes } from './agent-api-routes';
it('derives memory scope from the verified token and rejects forged or excessive inputs', async () => {
  const t = createTestAgentApi(createTestVault());
  const calls: string[] = [];
  const logger = createLogger({ clock: t.world.clock, level: 'error', write: () => undefined });
  const api = createAgentApiRoutes({
    service: t.service,
    logger,
    memory: (agent, tool) => {
      calls.push(agent + ':' + tool.action);
      return { items: [], error: null, nextOffset: null };
    },
  });
  const headers = {
    authorization: 'Bearer ' + t.tokenOf(RESEARCH),
    'content-type': 'application/json',
  };
  const call = (cmd: unknown) =>
    api.request('/memory', { method: 'POST', headers, body: JSON.stringify(cmd) });
  expect((await call({ action: 'search', query: 'train' })).status).toBe(200);
  expect((await call({ action: 'get', id: 1, agent: 'other' })).status).toBe(400);
  expect((await call({ action: 'save' })).status).toBe(400);
  expect((await call({ action: 'search', query: 'a'.repeat(17000) })).status).toBe(413);
  expect(calls).toEqual(['research:search']);
});
