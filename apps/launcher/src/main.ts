import {
  LAUNCHER_SECRET_FILE,
  loadLauncherConfig,
  MIN_SECRET_LENGTH,
  parseSecret,
} from '@taube-bot/launcher/server-domain';
import { createLogger, systemClock } from '@taube-bot/platform/server-kit';
import { join } from 'node:path';
import { createLauncherApp } from './launcher-app';

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const config = loadLauncherConfig(process.env);
if (!config.ok) {
  fail(`Invalid configuration:\n${config.issues.map((issue) => `  ${issue}`).join('\n')}`);
}
const { value } = config;
const secretPath = join(value.secretsDir, LAUNCHER_SECRET_FILE);
const secret = parseSecret(
  await Bun.file(secretPath)
    .text()
    .catch(() => ''),
);
if (secret === undefined) {
  fail(`Missing shared secret or shorter than ${MIN_SECRET_LENGTH} characters: ${secretPath}`);
}
const logger = createLogger({ level: value.logLevel, clock: systemClock, write: console.log });

// Exec output and events stream for as long as a turn runs; no idle timeout.
const server = Bun.serve({
  port: value.port,
  idleTimeout: 0,
  fetch: createLauncherApp({ config: value, secret, logger }).fetch,
});

logger.info('taube-bot launcher listening', {
  url: server.url.href,
  dockerSocket: value.dockerSocket,
  dataDir: value.dataDir,
});
