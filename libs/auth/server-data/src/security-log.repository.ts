import type { SecurityLogEntry } from '@taube-bot/auth/contracts';
import type { Database } from '@taube-bot/platform/db';
import { desc } from 'drizzle-orm';
import { authSecurityLog } from './security-log.schema';

export type NewSecurityLogEntry = Omit<SecurityLogEntry, 'id'>;

export interface SecurityLogRepository {
  append(entry: NewSecurityLogEntry): void;
  /** Newest first. */
  latest(limit: number): SecurityLogEntry[];
}

export function createSecurityLogRepository(db: Database): SecurityLogRepository {
  return {
    append(entry) {
      db.insert(authSecurityLog).values(entry).run();
    },
    latest: (limit) =>
      db
        .select()
        .from(authSecurityLog)
        .orderBy(desc(authSecurityLog.at), desc(authSecurityLog.id))
        .limit(limit)
        .all(),
  };
}
