import { it, expect } from 'bun:test';
import { createTestAgentApi, RESEARCH } from '@taube-bot/agent-api/server-domain/testing';
import { createLogger } from '@taube-bot/platform/server-kit';
import { createTestVault } from '@taube-bot/vault/server-domain/testing';
import { createAgentApiRoutes } from './agent-api-routes';
it('§9.5: subagent summaries use the verified agent and reject unknown filters', async () => {
  const t = createTestAgentApi(createTestVault());
  const calls: string[] = [];
  const logger = createLogger({ clock: t.world.clock, level: 'error', write: () => undefined });
  const api = createAgentApiRoutes({
    service: t.service,
    logger,
    subagents: (agent, status) => {
      calls.push(agent + ':' + status);
      return [];
    },
  });
  const headers = { authorization: 'Bearer ' + t.tokenOf(RESEARCH) };
  expect((await api.request('/subagents?status=finished', { headers })).status).toBe(200);
  expect((await api.request('/subagents?status=invalid', { headers })).status).toBe(400);
  expect(calls).toEqual(['research:finished']);
});
