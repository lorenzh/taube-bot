import { eq } from 'drizzle-orm';
import type { Backend } from '@taube-bot/logins/contracts';
import type { Database } from '@taube-bot/platform/db';
import { logins } from './logins.schema';
type Change = Partial<Omit<typeof logins.$inferInsert, 'backend'>>;
export function loginRecords(db: Database) {
  const save = (backend: Backend, patch: Change) =>
    db
      .insert(logins)
      .values({ backend, ...patch })
      .onConflictDoUpdate({ target: logins.backend, set: patch })
      .run();
  return {
    read: (backend: Backend) => db.select().from(logins).where(eq(logins.backend, backend)).get(),
    save,
    prefer: (backend: Backend) =>
      db.transaction(() => {
        db.update(logins).set({ preferred: false }).run();
        save(backend, { preferred: true });
      }),
  };
}
export type LoginRecords = ReturnType<typeof loginRecords>;
