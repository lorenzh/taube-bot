import { realtimeWebSocketHandler } from '@taube-bot/platform/realtime/server';
import { createLogger, loadConfig, systemClock } from '@taube-bot/platform/server-kit';
import { createAgentApp } from './agent-app';
import { createUnavailableApp } from './app';
import { startDatabase } from './database';
import { createHostMemory } from './host-memory';
import { startServerApp } from './server-app';

const config = loadConfig(process.env);
if (!config.ok) {
  console.error(`Invalid configuration:\n${config.issues.map((issue) => `  ${issue}`).join('\n')}`);
  process.exit(1);
}
const { value } = config;
const clock = systemClock;
const logger = createLogger({ level: value.logLevel, clock, write: console.log });

// Migrate before either listener takes a request (spec §10.4).
const { db, migration } = startDatabase({ ...value, clock });
if (migration.ok) {
  logger.info('database migrated', { ...migration.value });
} else {
  const { code, migration: failed, cause, backupFile } = migration;
  logger.error('database migration failed', { code, migration: failed, cause, backupFile });
}

function buildApp() {
  if (!migration.ok) return createUnavailableApp(migration);
  const hostMemoryBytes = createHostMemory({
    launcherUrl: value.launcherUrl,
    secretsDir: value.secretsDir,
    clock,
    logger,
  });
  return startServerApp({ db, config: value, clock, logger, hostMemoryBytes });
}

// App API for nginx (network `edge`), agent API for agent containers (network `agents`).
const appServer = Bun.serve({
  port: value.port,
  fetch: buildApp().fetch,
  websocket: realtimeWebSocketHandler,
});
const agentServer = Bun.serve({
  port: value.agentPort,
  fetch: createAgentApp({ agentSubnet: value.agentSubnet, migration }).fetch,
});

logger.info('taube-bot server listening', {
  appUrl: appServer.url.href,
  agentUrl: agentServer.url.href,
});
