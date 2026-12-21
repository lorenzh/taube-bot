import {
  AUDIT_ERROR,
  AUDIT_EVENT_TYPE,
  AuditEventInput,
  type AuditEvent,
  type AuditErrorCode,
  type AuditListQuery,
  type AuditPage,
} from '@taube-bot/audit/contracts';
import type { AuditRepository } from '@taube-bot/audit/server-data';
import type { Clock } from '@taube-bot/platform/server-kit';
import { err, ok, type Result } from '@taube-bot/shared/contracts';
import { listPage } from './list-page';

/** Spec §6: events are kept one year. */
const RETENTION_YEARS = 1;

/** The same UTC date and time, one retention period earlier. */
function retentionCutoff(now: Date): Date {
  const cutoff = new Date(now);
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - RETENTION_YEARS);
  return cutoff;
}

/** The audit as the server sees it. Agents never reach it (spec §1.1). */
export interface AuditLog {
  /** The only write path: checks the event against its type's schema, then stores it. */
  append(event: AuditEventInput): Result<AuditEvent, AuditErrorCode>;
  /**
   * Server start (spec §2.4 step 6): every run "started" without "finished" gets a
   * "run-interrupted" event. Running it again adds nothing. Returns the new events.
   */
  markInterruptedRuns(): AuditEvent[];
  /** Deletes events older than one year; returns how many. Runs nightly. */
  pruneExpired(): number;
  /** Newest first, one page. */
  list(query: AuditListQuery): AuditPage;
}

export interface AuditLogOptions {
  readonly repository: AuditRepository;
  readonly clock: Clock;
}

function interruptionOf(started: AuditEvent): AuditEventInput | undefined {
  if (started.type !== AUDIT_EVENT_TYPE.runStarted) return undefined;
  const { actor, agentId, vaultEntryId, taubeSessionId, link } = started;
  return {
    type: AUDIT_EVENT_TYPE.runInterrupted,
    actor,
    agentId,
    vaultEntryId,
    taubeSessionId,
    link,
    payload: { runId: started.payload.runId },
  };
}

export function createAuditLog({ repository, clock }: AuditLogOptions): AuditLog {
  const store = (event: AuditEventInput): AuditEvent => repository.insert(event, clock.now());
  return {
    append(event) {
      // Strict schemas: a payload with an unlisted field, such as a secret value, is refused.
      const parsed = AuditEventInput.safeParse(event);
      return parsed.success ? ok(store(parsed.data)) : err(AUDIT_ERROR.invalidEvent);
    },
    markInterruptedRuns() {
      return repository
        .findOpenRuns()
        .map(interruptionOf)
        .filter((event) => event !== undefined)
        .map(store);
    },
    pruneExpired() {
      return repository.deleteBefore(retentionCutoff(clock.now()));
    },
    list(query) {
      return listPage(repository, query);
    },
  };
}
