import * as z from 'zod';

/** One signed-in device: a Better Auth session (spec §11.4 "Geräteliste"). */
export const Device = z.object({
  id: z.string(),
  /** UTC, ISO 8601. */
  signedInAt: z.iso.datetime(),
  lastActiveAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
  userAgent: z.string().nullable(),
  ipAddress: z.string().nullable(),
  /** Name of the passkey that signed in, `null` when it has none. */
  passkeyName: z.string().nullable(),
  /** The session of the request that lists the devices. */
  current: z.boolean(),
});
export type Device = z.infer<typeof Device>;
