// Synthetic events for the audit tests; not part of the public API.
import {
  AUDIT_EVENT_TYPE,
  USER_ACTOR,
  VaultRunId,
  type AuditEventInput,
} from '@taube-bot/audit/contracts';
import { createAuditRepository, openMigratedTestDatabase } from '@taube-bot/audit/server-data';
import { createManualClock, type ManualClock } from '@taube-bot/platform/server-kit';
import { AgentId, TaubeSessionId, VaultEntryId } from '@taube-bot/shared/contracts';
import { createAuditLog, type AuditLog } from './audit-log';

export const START = new Date('2026-03-01T10:00:00.000Z');
export const RESEARCH = AgentId.parse('research');
export const MAIL = AgentId.parse('mail');
export const GITHUB = VaultEntryId.parse('entry-github');
export const SESSION = TaubeSessionId.parse('session-0001');

export interface TestAudit {
  readonly audit: AuditLog;
  readonly clock: ManualClock;
}

export function createTestAudit(): TestAudit {
  const clock = createManualClock(START);
  const repository = createAuditRepository(openMigratedTestDatabase());
  return { audit: createAuditLog({ repository, clock }), clock };
}

const runFields = (agentId: AgentId) =>
  ({
    actor: agentId,
    agentId,
    vaultEntryId: GITHUB,
    taubeSessionId: SESSION,
    link: { kind: 'turn', turnId: 'turn-1' },
  }) as const;

export function runStarted(runId: string, agentId: AgentId = RESEARCH): AuditEventInput {
  return {
    ...runFields(agentId),
    type: AUDIT_EVENT_TYPE.runStarted,
    payload: {
      runId: VaultRunId.parse(runId),
      argv: ['gh', 'pr', 'list'],
      cwd: '/workspace',
      env: [{ variable: 'GH_TOKEN', entry: 'github', field: 'pat' }],
      stdin: null,
    },
  };
}

export function runFinished(runId: string, agentId: AgentId = RESEARCH): AuditEventInput {
  return {
    ...runFields(agentId),
    type: AUDIT_EVENT_TYPE.runFinished,
    payload: {
      runId: VaultRunId.parse(runId),
      exitCode: 0,
      durationMs: 1200,
      outputTruncated: false,
    },
  };
}

export function assigned(agentId: AgentId, vaultEntryId = GITHUB): AuditEventInput {
  return {
    type: AUDIT_EVENT_TYPE.assigned,
    actor: USER_ACTOR,
    agentId,
    vaultEntryId,
    taubeSessionId: null,
    link: null,
    payload: {},
  };
}

/** Appends and fails the test on a rejected event. */
export function appendAll(audit: AuditLog, events: readonly AuditEventInput[]): void {
  for (const event of events) {
    const result = audit.append(event);
    if (!result.ok) throw new Error(`rejected ${event.type}: ${result.code}`);
  }
}
