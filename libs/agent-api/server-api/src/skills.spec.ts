import { it, expect } from 'bun:test';
import { createTestAgentApi, RESEARCH } from '@taube-bot/agent-api/server-domain/testing';
import { createLogger } from '@taube-bot/platform/server-kit';
import { createTestVault } from '@taube-bot/vault/server-domain/testing';
import { createAgentApiRoutes } from './agent-api-routes';
it('derives skills scope from the verified token and rejects forged or excessive inputs', async () => {
  const t = createTestAgentApi(createTestVault());
  const calls: string[] = [];
  const logger = createLogger({ clock: t.world.clock, level: 'error', write: () => undefined });
  const api = createAgentApiRoutes({
    service: t.service,
    logger,
    skills: async (agent, tool) => {
      calls.push(agent + ':' + tool.action);
      return { hits: [] };
    },
  });
  const headers = {
    authorization: 'Bearer ' + t.tokenOf(RESEARCH),
    'content-type': 'application/json',
  };
  const call = (cmd: unknown) =>
    api.request('/skills', { method: 'POST', headers, body: JSON.stringify(cmd) });
  expect((await call({ action: 'search', query: 'train' })).status).toBe(200);
  expect((await call({ action: 'list', agent: 'other' })).status).toBe(400);
  expect((await call({ action: 'approve' })).status).toBe(400);
  expect((await call({ action: 'search', query: 'a'.repeat(17000) })).status).toBe(413);
  expect(calls).toEqual(['research:search']);
});
