import { createSetupTokenRepository } from '@taube-bot/auth/server-data';
import type { Database } from '@taube-bot/platform/db';
import type { Clock } from '@taube-bot/platform/server-kit';
import { createHash, randomBytes } from 'node:crypto';
import { SETUP_TOKEN_TTL_MS } from '../auth.constants';

const TOKEN_BYTES = 32;

export interface IssuedSetupToken {
  /** The token itself; only its digest is stored. */
  readonly token: string;
  /** UTC, ISO 8601. */
  readonly expiresAt: string;
}

/**
 * Setup tokens of spec §11.4: random, single-use, valid for 30 min. At most one is open;
 * issuing a new one (server start, `taube-bot-admin setup-token`) replaces the old one.
 */
export interface SetupTokens {
  issue(): IssuedSetupToken;
  isValid(token: string): boolean;
  /** Uses up the token; `false` when it is unknown, expired or already used. */
  use(token: string): boolean;
  /** `use` for a token known only by its `setupTokenDigest`. */
  useDigest(tokenDigest: string): boolean;
}

/** What the database keeps of a setup token. */
export function setupTokenDigest(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function createSetupTokens({ db, clock }: { db: Database; clock: Clock }): SetupTokens {
  const repository = createSetupTokenRepository(db);
  const now = () => clock.now().toISOString();
  return {
    issue() {
      const token = randomBytes(TOKEN_BYTES).toString('base64url');
      const expiresAt = new Date(clock.now().getTime() + SETUP_TOKEN_TTL_MS).toISOString();
      repository.replace(setupTokenDigest(token), expiresAt);
      return { token, expiresAt };
    },
    isValid: (token) => repository.isOpen(setupTokenDigest(token), now()),
    use: (token) => repository.take(setupTokenDigest(token), now()),
    useDigest: (tokenDigest) => repository.take(tokenDigest, now()),
  };
}
