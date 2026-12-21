import type { SetupKind } from '@taube-bot/agents/contracts';
import type { AgentId } from '@taube-bot/shared/contracts';

export interface SetupRun {
  readonly agentId: AgentId;
  readonly kind: SetupKind;
  /** Aborted after 15 min (spec §3.4); the runner then ends the script. */
  readonly signal: AbortSignal;
}

/**
 * Runs one setup script in the agent's container: `taube-bot-setup global|agent` through the
 * launcher's `exec` (spec §3.4). Container control implements it. Resolves with the script's
 * exit code; rejects when the script cannot run at all.
 *
 * `run` must settle after `signal` aborts: it ends the script and then resolves or rejects.
 * The host's only setup slot stays taken until it settles, so a run that never settles blocks
 * every later setup (container control guarantees this).
 */
export interface SetupRunner {
  run(run: SetupRun): Promise<{ readonly exitCode: number }>;
}
