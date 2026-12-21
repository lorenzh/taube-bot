import { afterEach, describe, expect, it } from 'bun:test';
import { createLogger, loadConfig, systemClock } from '@taube-bot/platform/server-kit';
import type { MiddlewareHandler } from 'hono';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AGENTS_PATH, startAgents } from './agents';
import { createApp } from './app';
import { startDatabase } from './database';

const allowAll: MiddlewareHandler = (_c, next) => next();
let dataDir: string | undefined;

afterEach(() => {
  if (dataDir !== undefined) rmSync(dataDir, { recursive: true, force: true });
});

describe('startAgents', () => {
  it('§9.1: Taube is there after the first start', async () => {
    dataDir = mkdtempSync(join(tmpdir(), 'taube-bot-server-'));
    const config = loadConfig({ TAUBE_BOT_DATA: dataDir });
    if (!config.ok) throw new Error(config.issues.join('\n'));
    const { db, migration } = startDatabase({ ...config.value, clock: systemClock });
    const agents = startAgents({
      db,
      dataDir,
      clock: systemClock,
      logger: createLogger({ level: 'error', clock: systemClock, write: () => undefined }),
      guard: allowAll,
    });

    const response = await createApp({ migration, routes: { [AGENTS_PATH]: agents } }).request(
      AGENTS_PATH,
    );

    expect(await response.json()).toMatchObject([{ id: 'taube', workingMode: 'orchestrator' }]);
    db.$client.close();
  });
});
