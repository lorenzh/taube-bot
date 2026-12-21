import type { BetterAuthOptions } from 'better-auth';

/** Table names of Better Auth, prefixed so they cannot clash with other domains (e.g. chat sessions). */
export const AUTH_TABLES = {
  user: 'auth_user',
  session: 'auth_session',
  account: 'auth_account',
  verification: 'auth_verification',
  passkey: 'auth_passkey',
} as const;

/**
 * Options of Better Auth that shape its tables. The server's Better Auth instance and the
 * CLI that generates `better-auth.schema.ts` both use them, so schema and runtime agree.
 */
export const BETTER_AUTH_SCHEMA_OPTIONS = {
  user: { modelName: AUTH_TABLES.user },
  session: {
    modelName: AUTH_TABLES.session,
    additionalFields: {
      // Spec §11.4: removing a passkey ends the sessions it created.
      passkeyCredentialId: { type: 'string', required: false, input: false },
    },
  },
  account: { modelName: AUTH_TABLES.account },
  verification: { modelName: AUTH_TABLES.verification },
} as const satisfies BetterAuthOptions;

/** `schema` option of the passkey plugin. */
export const PASSKEY_SCHEMA_OPTIONS = { passkey: { modelName: AUTH_TABLES.passkey } } as const;
