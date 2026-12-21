import { describe, expect, it } from 'bun:test';
import { betterAuthSchema } from '@taube-bot/auth/server-data';
import { createTestDatabase } from '../testing/test-database';
import { pruneVerifications } from './verifications';

const NOW = new Date('2026-03-01T10:00:00.000Z');
const MINUTE = 60_000;

function insertChallenge(db: ReturnType<typeof createTestDatabase>, id: string, expiresAt: Date) {
  db.insert(betterAuthSchema.auth_verification)
    .values({
      id,
      identifier: id,
      value: '{}',
      expiresAt,
      createdAt: expiresAt,
      updatedAt: expiresAt,
    })
    .run();
}

const ids = (db: ReturnType<typeof createTestDatabase>) =>
  db
    .select({ id: betterAuthSchema.auth_verification.id })
    .from(betterAuthSchema.auth_verification)
    .all()
    .map(({ id }) => id);

describe('pruneVerifications', () => {
  it('§11.4: removes passkey challenges that have expired', () => {
    const db = createTestDatabase();
    insertChallenge(db, 'expired', new Date(NOW.getTime() - MINUTE));
    insertChallenge(db, 'open', new Date(NOW.getTime() + MINUTE));

    pruneVerifications(db, { now: NOW, maxOpen: 10 });

    expect(ids(db)).toEqual(['open']);
  });

  it('§11.4: keeps room for a new challenge under the cap, dropping the oldest', () => {
    const db = createTestDatabase();
    insertChallenge(db, 'first', new Date(NOW.getTime() + MINUTE));
    insertChallenge(db, 'second', new Date(NOW.getTime() + 2 * MINUTE));
    insertChallenge(db, 'third', new Date(NOW.getTime() + 3 * MINUTE));

    pruneVerifications(db, { now: NOW, maxOpen: 3 });

    expect(ids(db).sort()).toEqual(['second', 'third']);
  });
});
