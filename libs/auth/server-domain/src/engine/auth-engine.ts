import { passkey } from '@better-auth/passkey';
import {
  BETTER_AUTH_SCHEMA_OPTIONS,
  betterAuthSchema,
  ensureOwnerRow,
  PASSKEY_SCHEMA_OPTIONS,
} from '@taube-bot/auth/server-data';
import type { Database } from '@taube-bot/platform/db';
import type { Clock, Logger } from '@taube-bot/platform/server-kit';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { randomUUID } from 'node:crypto';
import {
  APP_NAME,
  AUTH_BASE_PATH,
  CLIENT_ADDRESS_HEADER,
  SESSION_EXPIRES_IN_S,
  OWNER,
  SESSION_UPDATE_AGE_S,
} from '../auth.constants';
import type { Passkeys } from '../passkeys/passkeys';
import type { SecurityLog } from '../security-log/security-log';
import type { SetupTokens } from '../setup/setup-tokens';
import { registrationOptions } from './registration';
import { securityLogHook } from './security-hooks';
import { linkSessionToPasskey } from './session-passkey';
import { verificationCreateHook } from './verifications';

/**
 * Better Auth endpoints that Taube Bot does not offer: no passwords or email (spec
 * §11.4), and sessions and passkey removal go through own routes that apply its rules.
 */
const DISABLED_PATHS = [
  '/sign-up/email',
  '/sign-in/email',
  '/list-sessions',
  '/revoke-session',
  '/revoke-sessions',
  '/revoke-other-sessions',
  '/passkey/delete-passkey',
];

export interface AuthEngineOptions {
  readonly db: Database;
  readonly clock: Clock;
  /** `PUBLIC_ORIGIN`; its host is the fixed passkey rpID (spec §11.4, L7). */
  readonly publicOrigin: string;
  /** Signs Better Auth's cookies. */
  readonly secret: string;
  readonly setupTokens: SetupTokens;
  readonly securityLog: SecurityLog;
  readonly passkeys: Passkeys;
  readonly logger: Logger;
}

const ownerRow = () => ({ id: randomUUID(), ...OWNER });

function passkeyPlugin({ db, clock, publicOrigin, setupTokens }: AuthEngineOptions) {
  return passkey({
    rpID: new URL(publicOrigin).hostname,
    rpName: APP_NAME,
    origin: publicOrigin,
    schema: PASSKEY_SCHEMA_OPTIONS,
    // Passkeys are the only factor (spec §11.4): every ceremony needs PIN or biometrics.
    authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' },
    registration: registrationOptions({
      setupTokens,
      owner: () => ({ ...ensureOwnerRow(db, ownerRow(), clock.now()), name: OWNER.name }),
    }),
  });
}

export function createBetterAuth(options: AuthEngineOptions) {
  const { db, publicOrigin, secret, logger } = options;
  // Spec §11.5: config allows plain HTTP only for localhost in development and E2E.
  const secure = new URL(publicOrigin).protocol === 'https:';
  return betterAuth({
    appName: APP_NAME,
    baseURL: publicOrigin,
    basePath: AUTH_BASE_PATH,
    secret,
    trustedOrigins: [publicOrigin],
    database: drizzleAdapter(db, { provider: 'sqlite', schema: betterAuthSchema }),
    ...BETTER_AUTH_SCHEMA_OPTIONS,
    session: {
      ...BETTER_AUTH_SCHEMA_OPTIONS.session,
      expiresIn: SESSION_EXPIRES_IN_S,
      updateAge: SESSION_UPDATE_AGE_S,
    },
    disabledPaths: DISABLED_PATHS,
    // The routes limit by the client address they trust (spec §11.5); Better Auth's own
    // limiter would only see what it is told.
    rateLimit: { enabled: false },
    telemetry: { enabled: false },
    advanced: {
      useSecureCookies: secure,
      defaultCookieAttributes: { secure, httpOnly: true, sameSite: 'strict' },
      ipAddress: { ipAddressHeaders: [CLIENT_ADDRESS_HEADER] },
    },
    logger: { level: 'warn', log: (level, message) => logger[level](message) },
    plugins: [passkeyPlugin(options)],
    databaseHooks: {
      session: { create: { before: linkSessionToPasskey } },
      verification: { create: { before: verificationCreateHook(options) } },
    },
    hooks: { after: securityLogHook(options) },
  });
}
