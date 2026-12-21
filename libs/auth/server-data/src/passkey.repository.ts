import type { Database } from '@taube-bot/platform/db';
import { count, eq } from 'drizzle-orm';
import { auth_passkey, auth_session } from './better-auth.schema';

export interface StoredPasskey {
  readonly id: string;
  readonly name: string | null;
  readonly userId: string;
  readonly credentialId: string;
}

export interface PasskeyRepository {
  count(): number;
  findById(id: string): StoredPasskey | undefined;
  findByCredentialId(credentialId: string): StoredPasskey | undefined;
  /** Deletes the passkey and every session it signed in, in one transaction. */
  deleteWithSessions(passkey: StoredPasskey): void;
}

const columns = {
  id: auth_passkey.id,
  name: auth_passkey.name,
  userId: auth_passkey.userId,
  credentialId: auth_passkey.credentialID,
};

export function createPasskeyRepository(db: Database): PasskeyRepository {
  const select = () => db.select(columns).from(auth_passkey);
  return {
    count: () => db.select({ value: count() }).from(auth_passkey).get()?.value ?? 0,
    findById: (id) => select().where(eq(auth_passkey.id, id)).get(),
    findByCredentialId: (credentialId) =>
      select().where(eq(auth_passkey.credentialID, credentialId)).get(),
    deleteWithSessions(passkey) {
      db.transaction((tx) => {
        tx.delete(auth_session)
          .where(eq(auth_session.passkeyCredentialId, passkey.credentialId))
          .run();
        tx.delete(auth_passkey).where(eq(auth_passkey.id, passkey.id)).run();
      });
    },
  };
}
