import { AUTH_ERROR } from '@taube-bot/auth/contracts';
import { createPasskeyRepository, type StoredPasskey } from '@taube-bot/auth/server-data';
import type { Database } from '@taube-bot/platform/db';
import { err, ok, type Result } from '@taube-bot/shared/contracts';
import type { SecurityLog } from '../security-log/security-log';

export interface PasskeyRemoval {
  readonly userId: string;
  readonly passkeyId: string;
  readonly ipAddress: string | null;
}

export type RemovePasskeyError = typeof AUTH_ERROR.passkeyNotFound | typeof AUTH_ERROR.lastPasskey;

/** Passkey rules of spec §11.4 that Better Auth does not cover. */
export interface Passkeys {
  count(): number;
  findByCredentialId(credentialId: string): StoredPasskey | undefined;
  /** Removes a passkey and ends the sessions it signed in; never the last one. */
  remove(removal: PasskeyRemoval): Result<void, RemovePasskeyError>;
}

export function createPasskeys({
  db,
  securityLog,
}: {
  db: Database;
  securityLog: SecurityLog;
}): Passkeys {
  const repository = createPasskeyRepository(db);
  return {
    count: () => repository.count(),
    findByCredentialId: (credentialId) => repository.findByCredentialId(credentialId),
    remove({ userId, passkeyId, ipAddress }) {
      const passkey = repository.findById(passkeyId);
      if (passkey?.userId !== userId) return err(AUTH_ERROR.passkeyNotFound);
      if (repository.count() <= 1) return err(AUTH_ERROR.lastPasskey);
      repository.deleteWithSessions(passkey);
      securityLog.record('passkey-removed', { ipAddress, passkeyName: passkey.name });
      return ok(undefined);
    },
  };
}
