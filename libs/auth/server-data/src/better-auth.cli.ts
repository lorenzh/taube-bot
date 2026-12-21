// Entry for the Better Auth CLI only (`bun run auth:generate`); the server builds its own
// instance in `@taube-bot/auth/server-domain` from the same schema options.
import { passkey } from '@better-auth/passkey';
import { betterAuth } from 'better-auth';
import { BETTER_AUTH_SCHEMA_OPTIONS, PASSKEY_SCHEMA_OPTIONS } from './better-auth-schema-options';

export const auth = betterAuth({
  ...BETTER_AUTH_SCHEMA_OPTIONS,
  plugins: [passkey({ schema: PASSKEY_SCHEMA_OPTIONS })],
});
