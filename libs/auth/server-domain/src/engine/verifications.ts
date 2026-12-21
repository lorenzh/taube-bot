import { pruneVerificationRows } from '@taube-bot/auth/server-data';
import type { Database } from '@taube-bot/platform/db';
import type { Clock } from '@taube-bot/platform/server-kit';
import type { Verification } from 'better-auth';
import * as z from 'zod';
import { MAX_OPEN_CHALLENGES } from '../auth.constants';
import { setupTokenDigest } from '../setup/setup-tokens';

const DIGEST_PREFIX = 'sha256:';

/** The passkey plugin's registration challenge; it copies the `context` query into it. */
const RegistrationChallenge = z.looseObject({
  type: z.literal('registration'),
  context: z.string(),
});

/** Drops expired passkey challenges and makes room for one more under `maxOpen`. */
export function pruneVerifications(db: Database, options: { now: Date; maxOpen: number }): void {
  pruneVerificationRows(db, options);
}

/** A registration challenge with the setup token replaced by its digest. */
export function hideSetupToken(value: string): string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return value;
  }
  const challenge = RegistrationChallenge.safeParse(parsed);
  if (!challenge.success) return value;
  const context = `${DIGEST_PREFIX}${setupTokenDigest(challenge.data.context)}`;
  return JSON.stringify({ ...challenge.data, context });
}

/** The digest `hideSetupToken` stored; `undefined` for anything else. */
export function hiddenSetupTokenDigest(context: string): string | undefined {
  return context.startsWith(DIGEST_PREFIX) ? context.slice(DIGEST_PREFIX.length) : undefined;
}

/**
 * Runs before Better Auth stores a challenge (spec §11.4): anonymous option requests must
 * not grow the table without bound, and an abandoned ceremony must not leave the plain
 * setup token in the database.
 */
export function verificationCreateHook({ db, clock }: { db: Database; clock: Clock }) {
  return async (verification: Verification & Record<string, unknown>) => {
    pruneVerifications(db, { now: clock.now(), maxOpen: MAX_OPEN_CHALLENGES });
    return { data: { ...verification, value: hideSetupToken(verification.value) } };
  };
}
