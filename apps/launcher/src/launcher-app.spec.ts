import { startFakeDockerEngine } from '@taube-bot/launcher/server-data';
import { createLogger, createManualClock } from '@taube-bot/platform/server-kit';
import { afterAll, describe, expect, it } from 'bun:test';
import { createLauncherApp } from './launcher-app';

const GIB = 1024 * 1024 * 1024;
const fake = startFakeDockerEngine({
  'GET /info': { status: 200, json: { MemTotal: 8 * GIB, NCPU: 4 } },
});
afterAll(() => fake.stop());

describe('createLauncherApp', () => {
  it('§8.4: answers host with MemTotal from the Docker socket, behind the secret', async () => {
    const logger = createLogger({
      level: 'error',
      clock: createManualClock(new Date('2026-01-01T00:00:00Z')),
      write: () => undefined,
    });
    const app = createLauncherApp({
      config: { dataDir: '/srv/taube-bot', dockerSocket: fake.socketPath },
      secret: 'synthetic-launcher-secret',
      logger,
    });

    const response = await app.request('/host', {
      headers: { Authorization: 'Bearer synthetic-launcher-secret' },
    });

    expect(await response.json()).toEqual({
      memTotalBytes: 8 * GIB,
      agentBudgetBytes: 6 * GIB,
      cpus: 4,
    });
  });
});
