import { AgentId, TaubeSessionId, VaultEntryId } from '@taube-bot/shared/contracts';
import * as z from 'zod';
import { AUDIT_EVENT_TYPE, USER_ACTOR } from './event-types.constants';
import {
  ChangedPayload,
  CreatedPayload,
  DeletedPayload,
  EmptyPayload,
  ProposalPayload,
  QueriedPayload,
  RefusedPayload,
  RulesChangedPayload,
  RunFinishedPayload,
  RunInterruptedPayload,
  RunRejectedPayload,
  RunStartedPayload,
  SharedFileChangedPayload,
  ValueSetPayload,
} from './payloads';

/** Who caused the event: the user in the app or an agent. */
export const AuditActor = z.union([z.literal(USER_ACTOR), AgentId]);
export type AuditActor = z.infer<typeof AuditActor>;

/**
 * Where a tap on the event jumps in the app (spec §6): the turn of the main agent, or the
 * card of a known sub-agent, keyed by its Taube session.
 */
export const AuditLink = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('turn'), turnId: z.string().min(1) }),
  z.strictObject({ kind: z.literal('subagent'), taubeSessionId: TaubeSessionId }),
]);
export type AuditLink = z.infer<typeof AuditLink>;

export const AuditEventId = z.number().int().positive();
export type AuditEventId = z.infer<typeof AuditEventId>;

const COMMON_FIELDS = {
  actor: AuditActor,
  /** The agent the event concerns, e.g. the one that ran a command or was assigned. */
  agentId: AgentId.nullable(),
  vaultEntryId: VaultEntryId.nullable(),
  /** From `TAUBE_DISPATCHER`; reported by the container and not checked (L23). */
  taubeSessionId: TaubeSessionId.nullable(),
  link: AuditLink.nullable(),
};

/** One schema per event type, with the extra fields a stored event has. */
function eventUnion<const Extra extends z.ZodRawShape>(extra: Extra) {
  const event = <const Type extends string, const Payload extends z.ZodType>(
    type: Type,
    payload: Payload,
  ) => z.strictObject({ ...COMMON_FIELDS, ...extra, type: z.literal(type), payload });
  return z.discriminatedUnion('type', [
    event(AUDIT_EVENT_TYPE.created, CreatedPayload),
    event(AUDIT_EVENT_TYPE.changed, ChangedPayload),
    event(AUDIT_EVENT_TYPE.rulesChanged, RulesChangedPayload),
    event(AUDIT_EVENT_TYPE.valueSet, ValueSetPayload),
    event(AUDIT_EVENT_TYPE.requestRejected, EmptyPayload),
    event(AUDIT_EVENT_TYPE.assigned, EmptyPayload),
    event(AUDIT_EVENT_TYPE.revoked, EmptyPayload),
    event(AUDIT_EVENT_TYPE.deleted, DeletedPayload),
    event(AUDIT_EVENT_TYPE.refused, RefusedPayload),
    event(AUDIT_EVENT_TYPE.queried, QueriedPayload),
    event(AUDIT_EVENT_TYPE.runStarted, RunStartedPayload),
    event(AUDIT_EVENT_TYPE.runFinished, RunFinishedPayload),
    event(AUDIT_EVENT_TYPE.runInterrupted, RunInterruptedPayload),
    event(AUDIT_EVENT_TYPE.runRejected, RunRejectedPayload),
    event(AUDIT_EVENT_TYPE.proposal, ProposalPayload),
    event(AUDIT_EVENT_TYPE.sharedFileChanged, SharedFileChangedPayload),
  ]);
}

/** An event as the server appends it; the audit adds ID and time. */
export const AuditEventInput = eventUnion({});
export type AuditEventInput = z.infer<typeof AuditEventInput>;

/** A stored event as the app reads it; `at` is UTC (ISO 8601). */
export const AuditEvent = eventUnion({ id: AuditEventId, at: z.iso.datetime() });
export type AuditEvent = z.infer<typeof AuditEvent>;

/** The payload of one event type. */
export type AuditPayload<Type extends AuditEvent['type']> = Extract<
  AuditEvent,
  { type: Type }
>['payload'];

/** `type` of a stored row that no current schema reads, e.g. one written in an older shape. */
export const UNREADABLE_EVENT_TYPE = 'unknown';

/**
 * A stored row that no current event schema reads. The list shows it with its columns
 * instead of failing, so one old row never breaks the audit view.
 */
export const UnreadableAuditEvent = z.strictObject({
  id: AuditEventId,
  at: z.iso.datetime(),
  type: z.literal(UNREADABLE_EVENT_TYPE),
  /** The type the row was stored with. */
  storedType: z.string(),
  actor: z.string(),
  agentId: z.string().nullable(),
  vaultEntryId: z.string().nullable(),
});
export type UnreadableAuditEvent = z.infer<typeof UnreadableAuditEvent>;

/** What the list returns per stored row. */
export const AuditRecord = z.union([AuditEvent, UnreadableAuditEvent]);
export type AuditRecord = z.infer<typeof AuditRecord>;
