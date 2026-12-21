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
 */
export interface SetupRunner {
  run(run: SetupRun): Promise<{ readonly exitCode: number }>;
}
