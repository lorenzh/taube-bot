import type { VaultRunId } from '@taube-bot/audit/contracts';
import type { AuditLog } from '@taube-bot/audit/server-domain';
import type { ExecSession } from '@taube-bot/platform/launcher-client';
import type { Clock, Logger } from '@taube-bot/platform/server-kit';
import { VAULT_ERROR, VAULT_RUN_LIMITS, type VaultRunFrame } from '@taube-bot/vault/contracts';
import { recorded } from '../audit-events';
import type { Admission, RunRequest } from './admission';
import { outputModeOf, valuesOf } from './exec-request';
import { createFrameChannel } from './frame-channel';
import { createOutputGate, type OutputGate } from './output-gate';
import { finishedEvent, startedEvent, type RunEnd } from './run-audit';
import { runSession, type SessionEnd } from './run-session';
import type { RunTracker } from './run-tracker';

/** Exit code in the audit when the launcher reported none, e.g. after the container died. */
export const UNKNOWN_EXIT_CODE = -1;

const MS_PER_SECOND = 1000;

interface LifecycleDependencies {
  readonly audit: Pick<AuditLog, 'append'>;
  readonly clock: Clock;
  readonly logger: Logger;
  readonly tracker: RunTracker;
}

/** One admitted run from "started" to "finished". */
export interface RunContext {
  readonly deps: LifecycleDependencies;
  readonly request: RunRequest;
  readonly started: ReturnType<typeof startedEvent>;
  readonly startedAt: Date;
  /** Holds the values for masking until the run ends. */
  readonly gate: OutputGate;
}

/** Audit "started" (spec §5.3 step 4), then counts the run; all before `exec`. */
export function startRun(
  deps: LifecycleDependencies,
  request: RunRequest,
  { secrets, entryId }: Admission,
  runId: VaultRunId,
): RunContext {
  const started = startedEvent(request, request.input, runId, entryId);
  recorded(deps.audit.append(started));
  deps.tracker.started(request.agentId);
  const gate = createOutputGate({
    mode: outputModeOf(secrets),
    values: valuesOf(secrets),
    maxBytes: VAULT_RUN_LIMITS.outputMaxBytes,
  });
  return { deps, request, started, startedAt: deps.clock.now(), gate };
}

function lastFrame({ exitCode, timedOut }: SessionEnd, outputTruncated: boolean): VaultRunFrame {
  if (exitCode === undefined && !timedOut) return { type: 'error', code: VAULT_ERROR.runFailed };
  return { type: 'exit', exitCode: exitCode ?? UNKNOWN_EXIT_CODE, timedOut, outputTruncated };
}

/** An open start is recovered as interrupted on the next server start (§6). */
function writeFinish({ deps, started }: RunContext, end: RunEnd): boolean {
  const { runId } = started.payload;
  try {
    const written = deps.audit.append(finishedEvent(started, end));
    if (written.ok) return true;
    deps.logger.error('vault run not audited as finished', { runId, code: written.code });
  } catch {
    deps.logger.error('vault run not audited as finished', { runId });
  }
  return false;
}

/**
 * Audit "finished" with exit code, duration and truncation (spec §5.3 step 5). The run's count
 * drops first, so a refused audit write cannot keep the container from its idle stop.
 */
export function finishRun(run: RunContext, end: SessionEnd): VaultRunFrame {
  const { deps, request, started, startedAt, gate } = run;
  deps.tracker.ended(request.agentId);
  const exitCode = end.exitCode ?? UNKNOWN_EXIT_CODE;
  const durationMs = Math.max(0, deps.clock.now().getTime() - startedAt.getTime());
  const outputTruncated = gate.truncated();
  if (!writeFinish(run, { exitCode, durationMs, outputTruncated })) {
    return { type: 'error', code: VAULT_ERROR.runFailed };
  }
  const { runId } = started.payload;
  deps.logger.info('vault run finished', { agentId: request.agentId, runId, exitCode, durationMs });
  return lastFrame(end, outputTruncated);
}

/** A started run: the masked output and the end, as the agent API streams them to `ta`. */
export interface VaultRunStream {
  readonly frames: AsyncIterable<VaultRunFrame>;
  /** Settles after the final audit attempt and stream closure. */
  readonly done: Promise<void>;
}

export interface StreamOptions {
  readonly session: ExecSession;
  readonly stream: AbortController;
  readonly signal: AbortSignal;
  readonly killWaitMs: number;
}

/** Runs the session in the background and hands its frames to the reader, if any. */
export function streamRun(run: RunContext, options: StreamOptions): VaultRunStream {
  const channel = createFrameChannel();
  const { clock, logger } = run.deps;
  const timeoutMs = run.request.input.timeoutSeconds * MS_PER_SECOND;
  const ended = runSession({ ...options, gate: run.gate, channel, timeoutMs, clock, logger });
  const done = ended
    .catch((error: unknown): SessionEnd => {
      logger.error('vault run stream failed', {
        error: error instanceof Error ? error.name : 'Error',
      });
      return { exitCode: undefined, timedOut: false };
    })
    .then((end) => {
      channel.push(finishRun(run, end));
      channel.close();
    });
  return { frames: channel.frames, done };
}
