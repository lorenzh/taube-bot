import type { Database } from '@taube-bot/platform/db';
import { and, eq, gt } from 'drizzle-orm';
import { authSetupToken } from './setup-token.schema';

export interface SetupTokenRepository {
  /** Stores the digest of a new token and drops any older one. */
  replace(tokenHash: string, expiresAt: string): void;
  /** Whether an unexpired token with this digest exists. */
  isOpen(tokenHash: string, now: string): boolean;
  /** Deletes the token if it is open; `true` only for the one caller that got it. */
  take(tokenHash: string, now: string): boolean;
  /** Drops every token, used or not. */
  clear(): void;
}

export function createSetupTokenRepository(db: Database): SetupTokenRepository {
  const open = (tokenHash: string, now: string) =>
    and(eq(authSetupToken.tokenHash, tokenHash), gt(authSetupToken.expiresAt, now));
  return {
    replace(tokenHash, expiresAt) {
      db.transaction((tx) => {
        tx.delete(authSetupToken).run();
        tx.insert(authSetupToken).values({ tokenHash, expiresAt }).run();
      });
    },
    isOpen: (tokenHash, now) =>
      db.select().from(authSetupToken).where(open(tokenHash, now)).get() !== undefined,
    take: (tokenHash, now) =>
      db
        .delete(authSetupToken)
        .where(open(tokenHash, now))
        .returning({ tokenHash: authSetupToken.tokenHash })
        .all().length > 0,
    clear() {
      db.delete(authSetupToken).run();
    },
  };
}
