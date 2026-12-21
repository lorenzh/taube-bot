import type { SecurityEvent, SecurityLogEntry } from '@taube-bot/auth/contracts';
import { createSecurityLogRepository } from '@taube-bot/auth/server-data';
import type { Database } from '@taube-bot/platform/db';
import type { Clock } from '@taube-bot/platform/server-kit';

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

export function createSecurityLog({ db, clock }: { db: Database; clock: Clock }): SecurityLog {
  const repository = createSecurityLogRepository(db);
  return {
    record(event, { ipAddress = null, passkeyName = null } = {}) {
      repository.append({ at: clock.now().toISOString(), event, ipAddress, passkeyName });
    },
    latest: (limit) => repository.latest(limit),
  };
}
