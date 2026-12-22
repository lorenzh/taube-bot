import type { Database } from '@taube-bot/platform/db';
import { and, count, eq } from 'drizzle-orm';
import { auth_passkey, auth_session } from './better-auth.schema';

export interface StoredPasskey {
  readonly id: string;
  readonly name: string | null;
  readonly userId: string;
  readonly credentialId: string;
}

export interface PasskeyRepository {
  allowedCredentials(userId: string): { id: string }[];
  credential(credentialId: string): typeof auth_passkey.$inferSelect | undefined;
  advanceCounter(id: string, previous: number, next: number): boolean;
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
    allowedCredentials: (userId) =>
      db
        .select({ id: auth_passkey.credentialID })
        .from(auth_passkey)
        .where(eq(auth_passkey.userId, userId))
        .all(),
    credential: (credentialId) =>
      db.select().from(auth_passkey).where(eq(auth_passkey.credentialID, credentialId)).get(),
    advanceCounter: (id, previous, next) =>
      db
        .update(auth_passkey)
        .set({ counter: next })
        .where(and(eq(auth_passkey.id, id), eq(auth_passkey.counter, previous)))
        .returning({ id: auth_passkey.id })
        .get() !== undefined,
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
