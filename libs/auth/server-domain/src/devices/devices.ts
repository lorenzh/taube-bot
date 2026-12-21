import { AUTH_ERROR, type Device } from '@taube-bot/auth/contracts';
import { createSessionRepository, type StoredSession } from '@taube-bot/auth/server-data';
import type { Database } from '@taube-bot/platform/db';
import type { Clock } from '@taube-bot/platform/server-kit';
import { err, ok, type Result } from '@taube-bot/shared/contracts';

/** Signed-in devices of spec §11.4: list, sign out one, sign out all. */
export interface Devices {
  /** `currentSessionId` marks the device that asks. */
  list(userId: string, currentSessionId: string): Device[];
  signOut(userId: string, sessionId: string): Result<void, typeof AUTH_ERROR.deviceNotFound>;
  signOutAll(userId: string): void;
}

function toDevice(session: StoredSession, currentSessionId: string): Device {
  return {
    id: session.id,
    signedInAt: session.createdAt.toISOString(),
    lastActiveAt: session.updatedAt.toISOString(),
    expiresAt: session.expiresAt.toISOString(),
    userAgent: session.userAgent,
    ipAddress: session.ipAddress,
    passkeyName: session.passkeyName,
    current: session.id === currentSessionId,
  };
}

export function createDevices({ db, clock }: { db: Database; clock: Clock }): Devices {
  const sessions = createSessionRepository(db);
  return {
    list: (userId, currentSessionId) =>
      sessions
        .listActive(userId, clock.now())
        .map((session) => toDevice(session, currentSessionId)),
    signOut: (userId, sessionId) =>
      sessions.delete(userId, sessionId) ? ok(undefined) : err(AUTH_ERROR.deviceNotFound),
    signOutAll: (userId) => sessions.deleteAll(userId),
  };
}
