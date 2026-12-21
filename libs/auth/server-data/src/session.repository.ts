import type { Database } from '@taube-bot/platform/db';
import { and, asc, eq, gt } from 'drizzle-orm';
import { auth_passkey, auth_session } from './better-auth.schema';

export interface StoredSession {
  readonly id: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly expiresAt: Date;
  readonly userAgent: string | null;
  readonly ipAddress: string | null;
  readonly passkeyName: string | null;
}

export interface SessionRepository {
  /** Sessions of the user that have not expired at `now`, oldest first. */
  listActive(userId: string, now: Date): StoredSession[];
  /** `false` when the user has no such session. */
  delete(userId: string, sessionId: string): boolean;
  deleteAll(userId: string): void;
}

export function createSessionRepository(db: Database): SessionRepository {
  return {
    listActive: (userId, now) =>
      db
        .select({
          id: auth_session.id,
          createdAt: auth_session.createdAt,
          updatedAt: auth_session.updatedAt,
          expiresAt: auth_session.expiresAt,
          userAgent: auth_session.userAgent,
          ipAddress: auth_session.ipAddress,
          passkeyName: auth_passkey.name,
        })
        .from(auth_session)
        .leftJoin(auth_passkey, eq(auth_passkey.credentialID, auth_session.passkeyCredentialId))
        .where(and(eq(auth_session.userId, userId), gt(auth_session.expiresAt, now)))
        .orderBy(asc(auth_session.createdAt))
        .all(),
    delete: (userId, sessionId) =>
      db
        .delete(auth_session)
        .where(and(eq(auth_session.userId, userId), eq(auth_session.id, sessionId)))
        .returning({ id: auth_session.id })
        .all().length > 0,
    deleteAll(userId) {
      db.delete(auth_session).where(eq(auth_session.userId, userId)).run();
    },
  };
}
