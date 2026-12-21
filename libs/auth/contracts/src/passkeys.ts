import * as z from 'zod';

/**
 * One passkey as `GET /api/auth/passkey/list-user-passkeys` of Better Auth lists it. The
 * answer holds more (public key, counter, transports); the app reads only these fields.
 */
export const Passkey = z.object({
  /** ID of the passkey row; the removal route `DELETE /api/auth/passkeys/:id` takes it. */
  id: z.string(),
  name: z.string().nullish(),
  /** UTC, ISO 8601. */
  createdAt: z.iso.datetime(),
});
export type Passkey = z.infer<typeof Passkey>;
