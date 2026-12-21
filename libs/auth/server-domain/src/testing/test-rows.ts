// Test helper; not part of the public API. Rows as Better Auth would write them.
import { betterAuthSchema } from '@taube-bot/auth/server-data';
import type { Database } from '@taube-bot/platform/db';
import { OWNER } from '../auth.constants';

const SESSION_DAYS_MS = 30 * 86_400_000;

export function insertUser(db: Database): string {
  const id = 'user-owner';
  const now = new Date('2026-03-01T10:00:00.000Z');
  db.insert(betterAuthSchema.auth_user)
    .values({ id, ...OWNER, emailVerified: false, createdAt: now, updatedAt: now })
    .run();
  return id;
}

export function insertPasskey(
  db: Database,
  row: { id: string; userId: string; credentialId: string; name: string },
): void {
  db.insert(betterAuthSchema.auth_passkey)
    .values({
      id: row.id,
      name: row.name,
      userId: row.userId,
      credentialID: row.credentialId,
      publicKey: 'synthetic-public-key',
      counter: 0,
      deviceType: 'singleDevice',
      backedUp: false,
    })
    .run();
}

export function insertSession(
  db: Database,
  row: { id: string; userId: string; credentialId: string; createdAt: Date },
): void {
  db.insert(betterAuthSchema.auth_session)
    .values({
      id: row.id,
      token: `token-${row.id}`,
      userId: row.userId,
      passkeyCredentialId: row.credentialId,
      createdAt: row.createdAt,
      updatedAt: row.createdAt,
      expiresAt: new Date(row.createdAt.getTime() + SESSION_DAYS_MS),
    })
    .run();
}
