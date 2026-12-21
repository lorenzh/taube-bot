import * as z from 'zod';

/** Events of the security log (spec §11.4); kept apart from the audit (spec §6). */
export const SECURITY_EVENTS = [
  'login',
  'login-failed',
  'registration-failed',
  'passkey-added',
  'passkey-removed',
  'setup-token-issued',
] as const;

export const SecurityEvent = z.enum(SECURITY_EVENTS);
export type SecurityEvent = z.infer<typeof SecurityEvent>;

export const SecurityLogEntry = z.object({
  id: z.number().int(),
  /** UTC, ISO 8601. */
  at: z.iso.datetime(),
  event: SecurityEvent,
  ipAddress: z.string().nullable(),
  passkeyName: z.string().nullable(),
});
export type SecurityLogEntry = z.infer<typeof SecurityLogEntry>;
