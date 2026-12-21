import type { SecurityLogEntry } from '@taube-bot/auth/contracts';
import type { Database } from '@taube-bot/platform/db';
import { desc, lt, lte } from 'drizzle-orm';
import { authSecurityLog } from './security-log.schema';

export type NewSecurityLogEntry = Omit<SecurityLogEntry, 'id'>;

export interface SecurityLogRepository {
  append(entry: NewSecurityLogEntry): void;
  /** Newest first. */
  latest(limit: number): SecurityLogEntry[];
  /** Deletes entries before `cutoff` (ISO 8601) and all but the newest `maxEntries` by ID. */
  prune(cutoff: string, maxEntries: number): void;
}

export function createSecurityLogRepository(db: Database): SecurityLogRepository {
  const newest = (limit: number) =>
    db
      .select()
      .from(authSecurityLog)
      .orderBy(desc(authSecurityLog.at), desc(authSecurityLog.id))
      .limit(limit);
  return {
    append(entry) {
      db.insert(authSecurityLog).values(entry).run();
    },
    latest: (limit) => newest(limit).all(),
    // Both deletes walk an index (`at`, the primary key); a scan per entry would block the
    // event loop once a stream of failed logins keeps the log at its cap.
    prune(cutoff, maxEntries) {
      db.transaction((tx) => {
        tx.delete(authSecurityLog).where(lt(authSecurityLog.at, cutoff)).run();
        const newestDropped = tx
          .select({ id: authSecurityLog.id })
          .from(authSecurityLog)
          .orderBy(desc(authSecurityLog.id))
          .limit(1)
          .offset(maxEntries)
          .get();
        if (newestDropped === undefined) return;
        tx.delete(authSecurityLog).where(lte(authSecurityLog.id, newestDropped.id)).run();
      });
    },
  };
}
