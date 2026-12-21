import { describe, expect, it } from 'bun:test';
import { DB_ERROR, type MigrationOutcome } from '@taube-bot/platform/db';
import {
  AGENT_API_BASE_PATH,
  AGENT_API_PATH,
  AgentApiErrorBody,
} from '@taube-bot/agent-api/contracts';
import { createAgentApiRoutes } from '@taube-bot/agent-api/server-api';
import { createTestAgentApi, RESEARCH } from '@taube-bot/agent-api/server-domain/testing';
import { createLogger, createManualClock } from '@taube-bot/platform/server-kit';
import { createTestVault } from '@taube-bot/vault/server-domain/testing';
import { AGENT_HEALTH_PATH, createAgentApp } from './agent-app';

const SUBNET = '172.20.0.0/16';
const MIGRATED: MigrationOutcome = { ok: true, value: { applied: [], backupFile: null } };
const FAILED: MigrationOutcome = {
  ok: false,
  code: DB_ERROR.migrationFailed,
  migration: '0002_synthetic',
  cause: 'SQLITE_ERROR',
  backupFile: '/data/backup/pre-migration-20261220T101530Z.sqlite',
};

const serverAt = (address: string) => ({ requestIP: () => ({ address }) });

describe('createAgentApp', () => {
  it('§8.2: answers the health check for a request from the agents subnet', async () => {
    const app = createAgentApp({ agentSubnet: SUBNET, migration: MIGRATED });

    const response = await app.request(AGENT_HEALTH_PATH, {}, serverAt('172.20.0.7'));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok' });
  });

  it('§8.2: the agent API accepts only requests from the agents subnet', async () => {
    const app = createAgentApp({ agentSubnet: SUBNET, migration: MIGRATED });

    const response = await app.request(AGENT_HEALTH_PATH, {}, serverAt('203.0.113.9'));

    expect(response.status).toBe(403);
  });

  it('§10.4: the agent API answers 503 while a migration failed', async () => {
    const app = createAgentApp({ agentSubnet: SUBNET, migration: FAILED });

    const response = await app.request(AGENT_HEALTH_PATH, {}, serverAt('172.20.0.7'));

    expect(response.status).toBe(503);
    const body: unknown = await response.json();
    expect(body).toEqual({ error: 'The request failed.', code: 'db.migration-failed' });
    expect(AgentApiErrorBody.safeParse(body).success).toBe(true);
  });

  describe('with the agent API', () => {
    const VAULT_URL = `${AGENT_API_BASE_PATH}${AGENT_API_PATH.vault}`;

    function appWithRoutes(migration: MigrationOutcome = MIGRATED) {
      const t = createTestAgentApi(createTestVault());
      const clock = createManualClock(new Date('2026-03-01T10:00:00.000Z'));
      const logger = createLogger({ level: 'error', clock, write: () => undefined });
      const routes = createAgentApiRoutes({ service: t.service, logger });
      const headers = { authorization: `Bearer ${t.tokenOf(RESEARCH)}` };
      return { app: createAgentApp({ agentSubnet: SUBNET, migration, routes }), headers };
    }

    it('§8.2: mounts the routes at /agent/v1 for a caller inside the subnet', async () => {
      const { app, headers } = appWithRoutes();

      const response = await app.request(VAULT_URL, { headers }, serverAt('172.20.0.7'));

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ entries: [] });
    });

    it('§8.2: a caller outside the subnet is refused even with a valid token', async () => {
      const { app, headers } = appWithRoutes();

      const response = await app.request(VAULT_URL, { headers }, serverAt('203.0.113.9'));

      expect(response.status).toBe(403);
    });

    it('§8.2: without a token the answer is 401', async () => {
      const { app } = appWithRoutes();

      const response = await app.request(VAULT_URL, {}, serverAt('172.20.0.7'));

      expect(response.status).toBe(401);
    });

    it('§10.4: while a migration failed, the agent API answers 503 and no route runs', async () => {
      const { app, headers } = appWithRoutes(FAILED);

      const response = await app.request(VAULT_URL, { headers }, serverAt('172.20.0.7'));

      expect(response.status).toBe(503);
    });
  });
});
