// Synthetic events for the audit tests; not part of the public API. Specs pass the
// database from `@taube-bot/audit/server-data/testing`.
import { AUDIT_EVENT_TYPE, USER_ACTOR, VaultRunId } from '@taube-bot/audit/contracts';
import type { Database } from '@taube-bot/platform/db';
import { createLogger, createManualClock, type ManualClock } from '@taube-bot/platform/server-kit';
import { AgentId, TaubeSessionId, VaultEntryId } from '@taube-bot/shared/contracts';
import type { AppendableEventInput, AuditLog } from '../audit-log';
import { openAuditLog } from '../open-audit-log';
import { createQueryBundler, type QueryBundler } from '../query-bundler';

type RunStartedInput = Extract<AppendableEventInput, { type: 'run-started' }>;

export const START = new Date('2026-03-01T10:00:00.000Z');
export const RESEARCH = AgentId.parse('research');
export const MAIL = AgentId.parse('mail');
export const GITHUB = VaultEntryId.parse('entry-github');
export const SESSION = TaubeSessionId.parse('session-0001');

export interface TestAudit {
  readonly audit: AuditLog;
  readonly clock: ManualClock;
  readonly db: Database;
}

export function createTestAudit(db: Database): TestAudit {
  const clock = createManualClock(START);
  return { audit: openAuditLog({ db, clock }), clock, db };
}

const runFields = (agentId: AgentId) =>
  ({
    actor: agentId,
    agentId,
    vaultEntryId: GITHUB,
    taubeSessionId: SESSION,
    link: { kind: 'turn', turnId: 'turn-1' },
  }) as const;

export function runStarted(runId: string, agentId: AgentId = RESEARCH): RunStartedInput {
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

export function runFinished(runId: string, agentId: AgentId = RESEARCH): AppendableEventInput {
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

export function assigned(agentId: AgentId, vaultEntryId = GITHUB): AppendableEventInput {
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
export function appendAll(audit: AuditLog, events: readonly AppendableEventInput[]): void {
  for (const event of events) {
    const result = audit.append(event);
    if (!result.ok) throw new Error(`rejected ${event.type}: ${result.code}`);
  }
}

export interface TestBundler extends TestAudit {
  readonly bundler: QueryBundler;
  /** Lines the bundler logged. */
  readonly logged: string[];
}

/** A query bundler on a fresh audit, with a logger whose lines the test can read. */
export function createTestBundler(db: Database): TestBundler {
  const test = createTestAudit(db);
  const logged: string[] = [];
  const logger = createLogger({
    level: 'info',
    clock: test.clock,
    write: (line) => logged.push(line),
  });
  const bundler = createQueryBundler({ audit: test.audit, clock: test.clock, logger });
  return { ...test, bundler, logged };
}
