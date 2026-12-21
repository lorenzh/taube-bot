import {
  AUDIT_ERROR,
  AUDIT_EVENT_TYPE,
  AuditEventInput,
  type AuditEvent,
  type AuditErrorCode,
  type AuditListQuery,
  type AuditPage,
  type AuditRecord,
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

type ChangedEventInput = Extract<AuditEventInput, { type: 'changed' }>;

/** Every event but "changed", which goes through `appendEntryChange`. */
export type AppendableEventInput = Exclude<AuditEventInput, { type: 'changed' }>;

/** The audit as the server sees it. Agents never reach it (spec §1.1). */
export interface AuditLog {
  /**
   * Checks the event against its type's strict schema and size limits, then stores it.
   * An unlisted field or an oversized command refuses the whole event; nothing is cut.
   */
  append(event: AppendableEventInput): Result<AuditEvent, AuditErrorCode>;
  /**
   * Stores a "changed" event of a vault entry. `secretFields` are the entry's secret field
   * names; a change that names one is refused, so a secret value cannot enter the audit
   * as a field's old or new value (spec §5.4).
   */
  appendEntryChange(
    event: ChangedEventInput,
    secretFields: readonly string[],
  ): Result<AuditEvent, AuditErrorCode>;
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

/** Takes any input, so a "changed" event that reached `append` through a cast is seen. */
function isChange(event: AuditEventInput): boolean {
  return event.type === AUDIT_EVENT_TYPE.changed;
}

/** Unreadable rows are skipped: their run cannot be named. */
function interruptionOf(started: AuditRecord): AuditEventInput | undefined {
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
  const validateAndStore = (event: AuditEventInput): Result<AuditEvent, AuditErrorCode> => {
    const parsed = AuditEventInput.safeParse(event);
    return parsed.success ? ok(store(parsed.data)) : err(AUDIT_ERROR.invalidEvent);
  };
  return {
    append(event) {
      // The types already exclude "changed"; this guards against a cast at runtime, since
      // only appendEntryChange knows the entry's secret field names.
      return isChange(event) ? err(AUDIT_ERROR.invalidEvent) : validateAndStore(event);
    },
    appendEntryChange(event, secretFields) {
      const namesSecret = event.payload.changes.some(({ field }) => secretFields.includes(field));
      return namesSecret ? err(AUDIT_ERROR.secretFieldChange) : validateAndStore(event);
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
