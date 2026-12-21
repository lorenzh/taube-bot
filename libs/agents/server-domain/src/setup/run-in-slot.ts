import {
  AGENTS_ERROR,
  SETUP_ABORT_GRACE_MS,
  SETUP_TIME_LIMIT_MS,
  type SetupKind,
} from '@taube-bot/agents/contracts';
import type { Clock, Logger, Timer } from '@taube-bot/platform/server-kit';
import type { AgentId } from '@taube-bot/shared/contracts';
import type { SetupRunner } from './setup-runner';

export type ScriptOutcome =
  'ok' | typeof AGENTS_ERROR.setupFailed | typeof AGENTS_ERROR.setupTimedOut;

export interface ScriptRunPorts {
  readonly runner: SetupRunner;
  readonly clock: Clock;
  readonly logger: Logger;
}

export interface ScriptRun {
  readonly agentId: AgentId;
  readonly kind: SetupKind;
  /** Gets the outcome; may come before the script has ended (see `runInSlot`). */
  readonly report: (outcome: ScriptOutcome) => void;
}

type Settled = { readonly exitCode: number } | { readonly cause: unknown };

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function outcomeOf({ logger }: ScriptRunPorts, run: ScriptRun, settled: Settled): ScriptOutcome {
  const fields = { agentId: run.agentId, kind: run.kind };
  if ('cause' in settled) {
    logger.error('setup script could not run', { ...fields, cause: messageOf(settled.cause) });
    return AGENTS_ERROR.setupFailed;
  }
  if (settled.exitCode === 0) return 'ok';
  logger.warn('setup script failed', { ...fields, exitCode: settled.exitCode });
  return AGENTS_ERROR.setupFailed;
}

/**
 * Runs one setup script while it holds the host's only setup slot (spec §3.4) and settles when
 * the script has ended, which frees the slot. After 15 min the run is aborted and reported as
 * timed out once the script ends, or after a grace of 30 s at the latest; a script that
 * ignores the abort keeps the slot, so two scripts never run at once.
 */
export function runInSlot(ports: ScriptRunPorts, run: ScriptRun): Promise<void> {
  const controller = new AbortController();
  const timers: Timer[] = [];
  const timeOut = () => {
    controller.abort();
    timers.push(ports.clock.setTimer(giveUp, SETUP_ABORT_GRACE_MS));
  };
  const giveUp = () => {
    ports.logger.error('setup script still runs after its abort', { agentId: run.agentId });
    run.report(AGENTS_ERROR.setupTimedOut);
  };
  timers.push(ports.clock.setTimer(timeOut, SETUP_TIME_LIMIT_MS));
  const { agentId, kind } = run;
  return ports.runner
    .run({ agentId, kind, signal: controller.signal })
    .then<Settled, Settled>(
      (value) => value,
      (cause: unknown) => ({ cause }),
    )
    .then((settled) => {
      for (const timer of timers) timer.cancel();
      run.report(
        controller.signal.aborted ? AGENTS_ERROR.setupTimedOut : outcomeOf(ports, run, settled),
      );
    });
}
