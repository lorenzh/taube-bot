import {
  AUDIT_EVENT_TYPE,
  AuditEvent,
  type AuditEventInput,
  type AuditEventType,
} from '@taube-bot/audit/contracts';
import type { Database } from '@taube-bot/platform/db';
import { and, desc, eq, gte, inArray, isNotNull, lt, notInArray, type SQL } from 'drizzle-orm';
import { auditEvents } from './audit-events.schema';

/** Filters of a list; every field narrows it. `from` is inclusive, `to` exclusive. */
export interface AuditFilter {
  readonly agentId?: string | undefined;
  readonly type?: AuditEventType | undefined;
  readonly vaultEntryId?: string | undefined;
  readonly from?: Date | undefined;
  readonly to?: Date | undefined;
  /** Only events with a smaller ID, that is older ones (cursor). */
  readonly beforeId?: number | undefined;
  readonly limit: number;
}

/** Data access of the audit. There is no update, and deleting exists only for retention. */
export interface AuditRepository {
  insert(event: AuditEventInput, at: Date): AuditEvent;
  /** Newest first. */
  list(filter: AuditFilter): AuditEvent[];
  /** "run-started" events with neither "run-finished" nor "run-interrupted" for their run. */
  findOpenRuns(): AuditEvent[];
  /** Deletes events before `cutoff` and returns how many. */
  deleteBefore(cutoff: Date): number;
}

type Row = typeof auditEvents.$inferSelect;

const RUN_END_TYPES = [AUDIT_EVENT_TYPE.runFinished, AUDIT_EVENT_TYPE.runInterrupted];

function runIdOf({ payload }: AuditEventInput): string | null {
  return 'runId' in payload ? payload.runId : null;
}

/** `runId` is an index column only; the payload holds it as well. */
function toEvent(row: Row): AuditEvent {
  const { id, type, actor, agentId, vaultEntryId, taubeSessionId, link, payload } = row;
  const at = row.at.toISOString();
  return AuditEvent.parse({
    id,
    at,
    type,
    actor,
    agentId,
    vaultEntryId,
    taubeSessionId,
    link,
    payload,
  });
}

function filterConditions(filter: AuditFilter): SQL[] {
  const conditions: (SQL | undefined)[] = [
    filter.agentId === undefined ? undefined : eq(auditEvents.agentId, filter.agentId),
    filter.type === undefined ? undefined : eq(auditEvents.type, filter.type),
    filter.vaultEntryId === undefined
      ? undefined
      : eq(auditEvents.vaultEntryId, filter.vaultEntryId),
    filter.from === undefined ? undefined : gte(auditEvents.at, filter.from),
    filter.to === undefined ? undefined : lt(auditEvents.at, filter.to),
    filter.beforeId === undefined ? undefined : lt(auditEvents.id, filter.beforeId),
  ];
  return conditions.filter((condition) => condition !== undefined);
}

function selectOpenRuns(db: Database): AuditEvent[] {
  const ended = db
    .select({ runId: auditEvents.runId })
    .from(auditEvents)
    .where(and(inArray(auditEvents.type, RUN_END_TYPES), isNotNull(auditEvents.runId)));
  return db
    .select()
    .from(auditEvents)
    .where(
      and(eq(auditEvents.type, AUDIT_EVENT_TYPE.runStarted), notInArray(auditEvents.runId, ended)),
    )
    .orderBy(auditEvents.id)
    .all()
    .map(toEvent);
}

export function createAuditRepository(db: Database): AuditRepository {
  return {
    insert(event, at) {
      const row = db
        .insert(auditEvents)
        .values({ ...event, at, runId: runIdOf(event) })
        .returning()
        .get();
      return toEvent(row);
    },
    list(filter) {
      return db
        .select()
        .from(auditEvents)
        .where(and(...filterConditions(filter)))
        .orderBy(desc(auditEvents.id))
        .limit(filter.limit)
        .all()
        .map(toEvent);
    },
    findOpenRuns: () => selectOpenRuns(db),
    deleteBefore(cutoff) {
      return db
        .delete(auditEvents)
        .where(lt(auditEvents.at, cutoff))
        .returning({ id: auditEvents.id })
        .all().length;
    },
  };
}
