import type { Database } from '@taube-bot/platform/db';
import { eq } from 'drizzle-orm';
import { auth_user } from './better-auth.schema';

export interface OwnerRow {
  readonly id: string;
  readonly name: string;
  readonly email: string;
}

/**
 * The owner row, created on first use. Insert-or-ignore on the unique email, then a read:
 * two first registrations at once get the same row instead of a constraint error.
 */
export function ensureOwnerRow(db: Database, owner: OwnerRow, now: Date): { id: string } {
  db.insert(auth_user)
    .values({ ...owner, emailVerified: false, createdAt: now, updatedAt: now })
    .onConflictDoNothing({ target: auth_user.email })
    .run();
  const row = db
    .select({ id: auth_user.id })
    .from(auth_user)
    .where(eq(auth_user.email, owner.email))
    .get();
  if (row === undefined) throw new Error('owner row missing after insert');
  return row;
}
