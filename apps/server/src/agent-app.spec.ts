import { describe, expect, it } from 'bun:test';
import { DB_ERROR, type MigrationOutcome } from '@taube-bot/platform/db';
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
    expect(await response.json()).toEqual({ status: 'error', code: 'db.migration-failed' });
  });
});
