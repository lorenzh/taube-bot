import type { SecurityLogEntry } from '@taube-bot/auth/contracts';
import type { Database } from '@taube-bot/platform/db';
import { desc, lt, notInArray } from 'drizzle-orm';
import { authSecurityLog } from './security-log.schema';

export type NewSecurityLogEntry = Omit<SecurityLogEntry, 'id'>;

export interface SecurityLogRepository {
  append(entry: NewSecurityLogEntry): void;
  /** Newest first. */
  latest(limit: number): SecurityLogEntry[];
  /** Deletes entries before `cutoff` (ISO 8601) and all but the newest `maxEntries`. */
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
    prune(cutoff, maxEntries) {
      db.transaction((tx) => {
        tx.delete(authSecurityLog).where(lt(authSecurityLog.at, cutoff)).run();
        const kept = newest(maxEntries)
          .all()
          .map(({ id }) => id);
        tx.delete(authSecurityLog).where(notInArray(authSecurityLog.id, kept)).run();
      });
    },
  };
}
