import { VaultRunId } from '@taube-bot/audit/contracts';
import type { AuditLog } from '@taube-bot/audit/server-domain';
import type { ExecOperations, ExecSession } from '@taube-bot/platform/launcher-client';
import { agentContainerName, LAUNCHER_ERROR } from '@taube-bot/platform/launcher-contracts';
import type { Clock, Logger } from '@taube-bot/platform/server-kit';
import { err, ok, type AgentId, type Result } from '@taube-bot/shared/contracts';
import { VAULT_ERROR } from '@taube-bot/vault/contracts';
import { randomUUID } from 'node:crypto';
import type { VaultService } from '../open-vault';
import { admit, rejectRun, type Admission, type RunRequest, type VaultRunError } from './admission';
import { execRequestOf } from './exec-request';
import {
  finishRun,
  startRun,
  streamRun,
  type RunContext,
  type VaultRunStream,
} from './run-lifecycle';
import { createRunTracker } from './run-tracker';

export type { RunRequest, VaultRunError } from './admission';
export type { VaultRunStream } from './run-lifecycle';

export interface VaultRunnerDependencies {
  readonly vault: Pick<VaultService, 'release'>;
  readonly audit: Pick<AuditLog, 'append'>;
  /** `undefined` without the launcher (dev mode, E2E): every run is `run-unavailable`. */
  readonly launcher: Pick<ExecOperations, 'exec'> | undefined;
  readonly clock: Clock;
  readonly logger: Logger;
  /** The container control counts running `vault run` calls (spec §2.1). */
  readonly onRunStarted: (agentId: AgentId) => void;
  readonly onRunEnded: (agentId: AgentId) => void;
  /** After a kill, how long to wait for the exit code before the stream is given up. */
  readonly killWaitMs?: number;
}

export interface VaultRunner {
  /**
   * Checks and starts `vault run` (spec §5.3). A refusal comes back as a result and is in the
   * audit. Once started, the run ends on its own: at the program's exit, at the time limit,
   * or after `signal` aborts (the agent left); in the last two cases the launcher kills it.
   */
  start(request: RunRequest, signal: AbortSignal): Promise<Result<VaultRunStream, VaultRunError>>;
}

const KILL_WAIT_MS = 10_000;

const UNAVAILABLE: readonly string[] = [
  LAUNCHER_ERROR.containerNotFound,
  LAUNCHER_ERROR.containerNotRunning,
];

/**
 * Starts the program. The stream's own signal is aborted only when a kill got no answer in
 * time; the agent's signal is not passed, since an abort while the exec opens would leave a
 * started program without its exec ID to kill.
 */
async function openExec(
  launcher: Pick<ExecOperations, 'exec'>,
  { agentId, input }: RunRequest,
  { secrets }: Admission,
  stream: AbortController,
): Promise<Result<ExecSession, VaultRunError>> {
  const name = agentContainerName(agentId);
  const opened = await launcher.exec(name, execRequestOf(input, secrets), {
    signal: stream.signal,
  });
  if (opened.ok) return opened;
  return err(
    UNAVAILABLE.includes(opened.code) ? VAULT_ERROR.runUnavailable : VAULT_ERROR.runFailed,
  );
}

/** Without a launcher no command runs; the refusal is audited like any other. */
function unavailableRunner(audit: Pick<AuditLog, 'append'>): VaultRunner {
  const rejection = { reason: VAULT_ERROR.runUnavailable, code: VAULT_ERROR.runUnavailable };
  return {
    start: async (request) => rejectRun(audit, request, { ...rejection, entryId: null }),
  };
}

export function createVaultRunner(deps: VaultRunnerDependencies): VaultRunner {
  const { launcher } = deps;
  if (launcher === undefined) return unavailableRunner(deps.audit);
  const tracker = createRunTracker(deps);
  const killWaitMs = deps.killWaitMs ?? KILL_WAIT_MS;
  return {
    async start(request, signal) {
      const { release } = deps.vault;
      const admitted = admit({ release, audit: deps.audit, runningOf: tracker.runningOf }, request);
      if (!admitted.ok) return admitted;
      const runId = VaultRunId.parse(randomUUID());
      const run: RunContext = startRun({ ...deps, tracker }, request, admitted.value, runId);
      const stream = new AbortController();
      // Nothing is awaited between `admit` (release) and this call (release contract).
      const session = await openExec(launcher, request, admitted.value, stream);
      if (!session.ok) {
        finishRun(run, { exitCode: undefined, timedOut: false });
        return session;
      }
      const options = { session: session.value, stream, signal, killWaitMs };
      return ok(streamRun(run, options));
    },
  };
}
