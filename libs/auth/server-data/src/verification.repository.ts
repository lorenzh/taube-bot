import type { Database } from '@taube-bot/platform/db';
import { asc, count, inArray, lte } from 'drizzle-orm';
import { auth_verification } from './better-auth.schema';

/**
 * Better Auth stores one row per passkey challenge and deletes it only when the ceremony
 * completes. Pruning keeps anonymous requests from growing the table without bound.
 */
export function pruneVerificationRows(
  db: Database,
  { now, maxOpen }: { now: Date; maxOpen: number },
) {
  db.transaction((tx) => {
    tx.delete(auth_verification).where(lte(auth_verification.expiresAt, now)).run();
    const open = tx.select({ value: count() }).from(auth_verification).get()?.value ?? 0;
    const excess = open - maxOpen + 1;
    if (excess <= 0) return;
    const oldest = tx
      .select({ id: auth_verification.id })
      .from(auth_verification)
      .orderBy(asc(auth_verification.expiresAt))
      .limit(excess)
      .all()
      .map(({ id }) => id);
    tx.delete(auth_verification).where(inArray(auth_verification.id, oldest)).run();
  });
}
