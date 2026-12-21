import { LAUNCHER_PORT } from '@taube-bot/platform/launcher-contracts';
import { ipRestriction } from 'hono/ip-restriction';
import { join } from 'node:path';
import * as z from 'zod';
import { SERVER_KIT_ERROR, type ServerKitErrorCode } from '../error-codes.constants';
import { LOG_LEVELS } from '../logging/logger';

export const DEFAULT_DATA_DIR = '/srv/taube-bot';
export const DEFAULT_SECRETS_DIR = '/etc/taube-bot/secrets';
export const DEFAULT_PORT = 8080;
export const DEFAULT_AGENT_PORT = 8081;
/** The launcher in the network `control` (spec §8.1). */
export const DEFAULT_LAUNCHER_URL = `http://launcher:${LAUNCHER_PORT}`;
/**
 * `migrations/` of the repository, seen from this file, for runs from source. The compiled
 * server binary has no source tree, so production must set `TAUBE_BOT_MIGRATIONS`.
 */
const SOURCE_MIGRATIONS_DIR = join(import.meta.dir, '../../../../../migrations');
const MAX_PORT = 65_535;
/** The app's dev server (`bun run dev`, E2E); production must set `PUBLIC_ORIGIN`. */
export const DEFAULT_PUBLIC_ORIGIN = 'http://localhost:4200';

const absolutePath = z.string().startsWith('/', 'must be an absolute path');
const port = z.coerce.number().int().min(1).max(MAX_PORT);

/** Hono's middleware parses the CIDR and throws on an invalid one. */
function isCidr(value: string): boolean {
  try {
    ipRestriction(() => '', { allowList: [value] });
    return value.includes('/');
  } catch {
    return false;
  }
}

/** An origin such as `https://bot.example.com` or `http://launcher:9000`; no path. */
const httpOrigin = z
  .url({ protocol: /^https?$/ })
  .refine((value) => {
    const url = new URL(value);
    return url.pathname === '/' && url.search === '' && url.hash === '';
  }, 'must be an origin without a path')
  .transform((value) => new URL(value).origin);

/** Variables without a default that production must set. */
const PRODUCTION_REQUIRED = [
  'AGENT_SUBNET',
  'EDGE_SUBNET',
  'TAUBE_BOT_MIGRATIONS',
  'PUBLIC_ORIGIN',
] as const;

const cidr = z.string().refine(isCidr, 'not a CIDR such as 172.20.0.0/16');

/** Spec §11.5: cookies are `Secure`; only a local dev or E2E server may run on plain HTTP. */
function isSecureOrigin(origin: string, environment: string): boolean {
  const url = new URL(origin);
  return (
    url.protocol === 'https:' || (url.hostname === 'localhost' && environment !== 'production')
  );
}

/** Keys are the names of the environment variables, so issues name the variable to fix. */
const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    TAUBE_BOT_DATA: absolutePath.default(DEFAULT_DATA_DIR),
    TAUBE_BOT_SECRETS: absolutePath.default(DEFAULT_SECRETS_DIR),
    TAUBE_BOT_MIGRATIONS: absolutePath.optional(),
    /** Built web app (`dist/apps/web/browser`); unset in dev mode, where the app's dev server serves it. */
    TAUBE_BOT_WEB: absolutePath.optional(),
    PORT: port.default(DEFAULT_PORT),
    AGENT_PORT: port.default(DEFAULT_AGENT_PORT),
    AGENT_SUBNET: cidr.optional(),
    EDGE_SUBNET: cidr.optional(),
    PUBLIC_ORIGIN: httpOrigin.optional(),
    LAUNCHER_URL: httpOrigin.default(DEFAULT_LAUNCHER_URL),
    LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
  })
  .superRefine((env, context) => {
    for (const name of PRODUCTION_REQUIRED) {
      if (env.NODE_ENV === 'production' && env[name] === undefined) {
        context.addIssue({ code: 'custom', path: [name], message: 'required in production' });
      }
    }
    if (env.PUBLIC_ORIGIN !== undefined && !isSecureOrigin(env.PUBLIC_ORIGIN, env.NODE_ENV)) {
      context.addIssue({
        code: 'custom',
        path: ['PUBLIC_ORIGIN'],
        message: 'must use https unless it is http://localhost outside production',
      });
    }
    if (env.PORT === env.AGENT_PORT) {
      context.addIssue({ code: 'custom', path: ['AGENT_PORT'], message: 'must differ from PORT' });
    }
  })
  .transform((env) => ({
    environment: env.NODE_ENV,
    dataDir: env.TAUBE_BOT_DATA,
    secretsDir: env.TAUBE_BOT_SECRETS,
    migrationsDir: env.TAUBE_BOT_MIGRATIONS ?? SOURCE_MIGRATIONS_DIR,
    ...(env.TAUBE_BOT_WEB === undefined ? {} : { webDir: env.TAUBE_BOT_WEB }),
    port: env.PORT,
    agentPort: env.AGENT_PORT,
    launcherUrl: env.LAUNCHER_URL,
    // Left out when unset: the optional keys must not exist with the value `undefined`.
    ...(env.AGENT_SUBNET === undefined ? {} : { agentSubnet: env.AGENT_SUBNET }),
    ...(env.EDGE_SUBNET === undefined ? {} : { edgeSubnet: env.EDGE_SUBNET }),
    publicOrigin: env.PUBLIC_ORIGIN ?? DEFAULT_PUBLIC_ORIGIN,
    logLevel: env.LOG_LEVEL,
  }));

export type ServerConfig = z.output<typeof envSchema>;

export interface ConfigError {
  readonly ok: false;
  readonly code: ServerKitErrorCode;
  /** One line per invalid variable, such as `PORT: Too big`. */
  readonly issues: readonly string[];
}

export type ConfigResult = { readonly ok: true; readonly value: ServerConfig } | ConfigError;

/** A variable that is set to the empty string counts as not set. */
function withoutEmptyValues(env: Readonly<Record<string, string | undefined>>) {
  return Object.fromEntries(Object.entries(env).filter(([, value]) => value !== ''));
}

/**
 * Reads and checks the environment once at start (spec §3.1, §8.2). The result
 * holds the typed configuration or, for an invalid value, the issues to print
 * before the server stops.
 */
export function loadConfig(env: Readonly<Record<string, string | undefined>>): ConfigResult {
  const parsed = envSchema.safeParse(withoutEmptyValues(env));
  if (parsed.success) {
    return { ok: true, value: parsed.data };
  }
  return {
    ok: false,
    code: SERVER_KIT_ERROR.configInvalid,
    issues: parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`),
  };
}
