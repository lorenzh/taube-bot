import { it, expect } from 'bun:test';
import { createTestAgentApi, RESEARCH } from '@taube-bot/agent-api/server-domain/testing';
import { createLogger } from '@taube-bot/platform/server-kit';
import { createTestVault } from '@taube-bot/vault/server-domain/testing';
import { createAgentApiRoutes } from './agent-api-routes';
it('scopes live output by the verified agent and rejects unsafe data', async () => {
  const t = createTestAgentApi(createTestVault());
  const calls: string[] = [];
  const logger = createLogger({ clock: t.world.clock, level: 'error', write: () => undefined });
  const api = createAgentApiRoutes({
    service: t.service,
    logger,
    live: (agent, event) => {
      calls.push(agent + ':' + event.text);
      return false;
    },
  });
  const event = { runId: crypto.randomUUID(), action: 'output', text: '3 pass\n' };
  const call = (cmd: unknown, token = t.tokenOf(RESEARCH)) =>
    api.request('/live', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: JSON.stringify(cmd),
    });
  expect((await call(event, 'wrong')).status).toBe(401);
  expect((await call({ ...event, agent: 'other' })).status).toBe(400);
  expect((await call({ ...event, text: 'secret=generated' })).status).toBe(400);
  expect((await call({ ...event, text: '1 pass\n'.repeat(600) })).status).toBe(400);
  expect((await call({ ...event, text: 'a'.repeat(33000) })).status).toBe(413);
  const answer = await call(event);
  expect(await answer.json()).toEqual({ accepted: false });
  expect(answer.headers.get('cache-control')).toBe('no-store');
  expect(calls).toEqual(['research:3 pass\n']);
});
