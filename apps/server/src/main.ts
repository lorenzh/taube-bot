import { createLogger, loadConfig, systemClock } from '@taube-bot/platform/server-kit';
import { openQueue } from '@taube-bot/queue/server-domain';
import type { Hono, MiddlewareHandler } from 'hono';
import { createAgentApp } from './agent-app';
import { AGENTS_PATH, startAgents } from './agents';
import { createApp } from './app';
import { startDatabase } from './database';

const config = loadConfig(process.env);
if (!config.ok) {
  console.error(`Invalid configuration:\n${config.issues.map((issue) => `  ${issue}`).join('\n')}`);
  process.exit(1);
}
const { value } = config;
const logger = createLogger({ level: value.logLevel, clock: systemClock, write: console.log });

// Migrate before either listener takes a request (spec §10.4).
const { db, migration } = startDatabase({ ...value, clock: systemClock });
if (migration.ok) {
  logger.info('database migrated', { ...migration.value });
} else {
  const { code, migration: failed, cause, backupFile } = migration;
  logger.error('database migration failed', { code, migration: failed, cause, backupFile });
}

// Placeholder until authentication exists: the session check replaces it for every domain route.
const sessionGuard: MiddlewareHandler = (_c, next) => next();

const queue = openQueue({ db, clock: systemClock });

const routes: Record<string, Hono> = migration.ok
  ? {
      [AGENTS_PATH]: startAgents({
        db,
        dataDir: value.dataDir,
        clock: systemClock,
        logger,
        guard: sessionGuard,
        deletionHooks: [queue.onAgentDeleted],
      }),
    }
  : {};

// App API for nginx (network `edge`), agent API for agent containers (network `agents`).
const appServer = Bun.serve({ port: value.port, fetch: createApp({ migration, routes }).fetch });
const agentServer = Bun.serve({
  port: value.agentPort,
  fetch: createAgentApp({ agentSubnet: value.agentSubnet, migration }).fetch,
});

logger.info('taube-bot server listening', {
  appUrl: appServer.url.href,
  agentUrl: agentServer.url.href,
});
