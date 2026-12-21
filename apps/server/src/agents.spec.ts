import { afterEach, describe, expect, it } from 'bun:test';
import { createLogger, loadConfig, systemClock } from '@taube-bot/platform/server-kit';
import { openQueue } from '@taube-bot/queue/server-domain';
import { AgentId } from '@taube-bot/shared/contracts';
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

function startServer() {
  dataDir = mkdtempSync(join(tmpdir(), 'taube-bot-server-'));
  const config = loadConfig({ TAUBE_BOT_DATA: dataDir });
  if (!config.ok) throw new Error(config.issues.join('\n'));
  const { db, migration } = startDatabase({ ...config.value, clock: systemClock });
  const queue = openQueue({ db, clock: systemClock });
  const agents = startAgents({
    db,
    dataDir,
    clock: systemClock,
    logger: createLogger({ level: 'error', clock: systemClock, write: () => undefined }),
    guard: allowAll,
    deletionHooks: [queue.onAgentDeleted],
  });
  return { db, migration, queue, agents };
}

describe('startAgents', () => {
  it('§9.1: Taube is there after the first start', async () => {
    const { db, migration, agents } = startServer();

    const response = await createApp({ migration, routes: { [AGENTS_PATH]: agents } }).request(
      AGENTS_PATH,
    );

    expect(await response.json()).toMatchObject([{ id: 'taube', workingMode: 'orchestrator' }]);
    db.$client.close();
  });

  it('§9.1: deleting an agent discards its waiting queue entries', async () => {
    const { db, migration, queue, agents } = startServer();
    const app = createApp({ migration, routes: { [AGENTS_PATH]: agents } });
    await app.request(AGENTS_PATH, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Mira', backend: 'codex' }),
    });
    const mira = AgentId.parse('mira');
    queue.enqueue({ agentId: mira, kind: 'message', content: 'hello' });

    const response = await app.request(`${AGENTS_PATH}/mira`, { method: 'DELETE' });

    expect(response.ok).toBe(true);
    expect(queue.listWaiting(mira)).toEqual([]);
    db.$client.close();
  });
});
