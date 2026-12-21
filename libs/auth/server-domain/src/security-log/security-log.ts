import type { SecurityEvent, SecurityLogEntry } from '@taube-bot/auth/contracts';
import { createSecurityLogRepository } from '@taube-bot/auth/server-data';
import type { Database } from '@taube-bot/platform/db';
import type { Clock } from '@taube-bot/platform/server-kit';
import { SECURITY_LOG_MAX_ENTRIES, SECURITY_LOG_RETENTION_MS } from '../auth.constants';

export interface SecurityEventDetails {
  readonly ipAddress?: string | null;
  readonly passkeyName?: string | null;
}

/** Security log of spec §11.4: login, failed attempt, passkey added or removed. */
export interface SecurityLog {
  record(event: SecurityEvent, details?: SecurityEventDetails): void;
  /** Newest first. */
  latest(limit: number): SecurityLogEntry[];
}

export interface SecurityLogOptions {
  readonly db: Database;
  readonly clock: Clock;
  /** Hard cap on the rows, so a flood of failed attempts cannot fill the disk. */
  readonly maxEntries?: number;
}

export function createSecurityLog({
  db,
  clock,
  maxEntries = SECURITY_LOG_MAX_ENTRIES,
}: SecurityLogOptions): SecurityLog {
  const repository = createSecurityLogRepository(db);
  return {
    record(event, { ipAddress = null, passkeyName = null } = {}) {
      const now = clock.now();
      repository.append({ at: now.toISOString(), event, ipAddress, passkeyName });
      const cutoff = new Date(now.getTime() - SECURITY_LOG_RETENTION_MS).toISOString();
      repository.prune(cutoff, maxEntries);
    },
    latest: (limit) => repository.latest(limit),
  };
}
