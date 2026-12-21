import { createAuditRepository } from '@taube-bot/audit/server-data';
import { createAuditLog } from '@taube-bot/audit/server-domain';
import { createLogger, loadConfig, systemClock } from '@taube-bot/platform/server-kit';
import { createAgentApp } from './agent-app';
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
  // Spec §2.4 step 6: vault runs that the last stop cut off.
  const audit = createAuditLog({ repository: createAuditRepository(db), clock: systemClock });
  logger.info('audit runs marked interrupted', { count: audit.markInterruptedRuns().length });
} else {
  const { code, migration: failed, cause, backupFile } = migration;
  logger.error('database migration failed', { code, migration: failed, cause, backupFile });
}

// App API for nginx (network `edge`), agent API for agent containers (network `agents`).
const appServer = Bun.serve({ port: value.port, fetch: createApp({ migration }).fetch });
const agentServer = Bun.serve({
  port: value.agentPort,
  fetch: createAgentApp({ agentSubnet: value.agentSubnet, migration }).fetch,
});

logger.info('taube-bot server listening', {
  appUrl: appServer.url.href,
  agentUrl: agentServer.url.href,
});
