import { LAUNCHER_PORT } from '@taube-bot/platform/launcher-contracts';
import { LOG_LEVELS } from '@taube-bot/platform/server-kit';
import * as z from 'zod';

export const DEFAULT_DATA_DIR = '/srv/taube-bot';
export const DEFAULT_SECRETS_DIR = '/etc/taube-bot/secrets';
export const DEFAULT_DOCKER_SOCKET = '/var/run/docker.sock';
/** File in the secrets directory with the secret shared with the server (spec §3.1). */
export const LAUNCHER_SECRET_FILE = 'launcher.secret';
const MAX_PORT = 65_535;

const absolutePath = z.string().startsWith('/', 'must be an absolute path');

/** Keys are the names of the environment variables, so issues name the variable to fix. */
const envSchema = z
  .object({
    TAUBE_BOT_DATA: absolutePath.default(DEFAULT_DATA_DIR),
    TAUBE_BOT_SECRETS: absolutePath.default(DEFAULT_SECRETS_DIR),
    DOCKER_SOCKET: absolutePath.default(DEFAULT_DOCKER_SOCKET),
    PORT: z.coerce.number().int().min(1).max(MAX_PORT).default(LAUNCHER_PORT),
    LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
  })
  .transform((env) => ({
    dataDir: env.TAUBE_BOT_DATA,
    secretsDir: env.TAUBE_BOT_SECRETS,
    dockerSocket: env.DOCKER_SOCKET,
    port: env.PORT,
    logLevel: env.LOG_LEVEL,
  }));

export type LauncherConfig = z.output<typeof envSchema>;

export type LauncherConfigResult =
  | { readonly ok: true; readonly value: LauncherConfig }
  | { readonly ok: false; readonly issues: readonly string[] };

/**
 * Reads the launcher's environment once at start. `TAUBE_BOT_DATA` is the path of
 * `DATA` on the host, because Docker resolves bind sources there; the launcher
 * itself does not mount `DATA`.
 */
export function loadLauncherConfig(
  env: Readonly<Record<string, string | undefined>>,
): LauncherConfigResult {
  const set = Object.fromEntries(Object.entries(env).filter(([, value]) => value !== ''));
  const parsed = envSchema.safeParse(set);
  if (parsed.success) return { ok: true, value: parsed.data };
  return {
    ok: false,
    issues: parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`),
  };
}

/** At least 32 characters, e.g. `openssl rand -hex 32` gives 64. */
export const MIN_SECRET_LENGTH = 32;

/**
 * The shared secret is one line; a trailing newline from `echo` or an editor is
 * dropped. A secret shorter than 32 characters counts as none.
 */
export function parseSecret(fileContent: string): string | undefined {
  const secret = fileContent.trim();
  return secret.length < MIN_SECRET_LENGTH ? undefined : secret;
}
