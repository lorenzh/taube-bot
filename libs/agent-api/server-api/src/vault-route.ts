import { AGENT_API_LIMITS, AGENT_API_PATH } from '@taube-bot/agent-api/contracts';
import type { AgentApiService } from '@taube-bot/agent-api/server-domain';
import {
  AgentCreateEntryInput,
  AgentUpdateEntryInput,
  EntryName,
} from '@taube-bot/vault/contracts';
import type { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { tooLarge } from './error-status';
import { answer, readBody, readInput, type AgentApiEnv } from './route-helpers';

const CREATED = 201;
const VAULT = AGENT_API_PATH.vault;

/**
 * `ta vault list|get|create|update`: an agent's own entries without any secret value. No
 * route here sets, reads or releases a value (spec §5.1 rule 3 and 4).
 */
export function addVaultRoutes(routes: Hono<AgentApiEnv>, { vault }: AgentApiService): void {
  const limit = bodyLimit({ maxSize: AGENT_API_LIMITS.vaultBodyBytes, onError: tooLarge });
  routes.get(VAULT, (c) => answer(c, vault.list(c.get('agentId'))));
  routes.get(`${VAULT}/:name`, (c) => {
    const name = readInput(EntryName, c.req.param('name'));
    return answer(c, name.ok ? vault.get(c.get('agentId'), name.value) : name);
  });
  routes.post(VAULT, limit, async (c) => {
    const input = await readBody(c, AgentCreateEntryInput);
    return answer(c, input.ok ? vault.create(c.get('agentId'), input.value) : input, CREATED);
  });
  routes.patch(`${VAULT}/:name`, limit, async (c) => {
    const name = readInput(EntryName, c.req.param('name'));
    const input = await readBody(c, AgentUpdateEntryInput);
    if (!name.ok || !input.ok) return answer(c, name.ok ? input : name);
    return answer(c, vault.update(c.get('agentId'), name.value, input.value));
  });
}
