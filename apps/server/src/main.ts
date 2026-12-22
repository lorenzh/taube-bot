import {
  createLauncherClient,
  LAUNCHER_CLIENT_ERROR,
  loadLauncherSecret,
} from '@taube-bot/platform/launcher-client';
import { realtimeWebSocketHandler } from '@taube-bot/platform/realtime/server';
import { createLogger, loadConfig, systemClock } from '@taube-bot/platform/server-kit';
import { createAgentApp } from './agent-app';
import { createUnavailableApp } from './app';
import { startDatabase } from './database';
import { monitorLauncher } from './launcher-health';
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

// Without the secret (dev mode, e2e) the server runs, but no agent container starts; the chat
// state says so. A secret file that exists but cannot be used is a broken installation.
const secret = await loadLauncherSecret(value.secretsDir);
if (!secret.ok && secret.code === LAUNCHER_CLIENT_ERROR.secretMissing) {
  logger.warn('launcher secret missing: agent containers do not start', { code: secret.code });
} else if (!secret.ok) {
  logger.error('launcher secret unreadable or invalid: agent containers do not start', {
    code: secret.code,
  });
}
const launcher = secret.ok
  ? createLauncherClient({ baseUrl: value.launcherUrl, secret: secret.value, clock })
  : undefined;

// Without a migrated database only the health check and a 503 on every agent call answer.
const started = migration.ok
  ? startServerApp({ db, config: value, clock, logger, ...(launcher && { launcher }) })
  : { app: createUnavailableApp(migration), agentApi: undefined };

if (launcher && 'notify' in started && started.notify) {
  monitorLauncher({ launcher, clock, logger, notify: started.notify });
}

// App API for nginx (network `edge`), agent API for agent containers (network `agents`).
const appServer = Bun.serve({
  idleTimeout: 125,
  port: value.port,
  fetch: started.app.fetch,
  websocket: realtimeWebSocketHandler,
});
const agentServer = Bun.serve({
  idleTimeout: 125,
  port: value.agentPort,
  fetch: createAgentApp({
    agentSubnet: value.agentSubnet,
    migration,
    ...(started.agentApi && { routes: started.agentApi }),
  }).fetch,
});

logger.info('taube-bot server listening', {
  appUrl: appServer.url.href,
  agentUrl: agentServer.url.href,
});
