import type { SetupRunner } from '@taube-bot/agents/server-domain';
import type { AgentId } from '@taube-bot/shared/contracts';
import { SETUP_OUTPUT_LINES } from './control.constants';
import { runExec, type ExecPorts } from './run-exec';
import type { ReportedPhase, StartContext, StartContexts } from './start-contexts';

/** Runs a setup script in the container (spec §3.4); the image provides the command. */
export const setupArgv = (kind: 'global' | 'agent') => ['taube-bot-setup', kind];

export interface SetupRunnerEnv extends ExecPorts {
  readonly contexts: StartContexts;
  readonly progress: (context: StartContext, phase: ReportedPhase) => void;
  /** Gets the last lines of each script's output, for the chat (spec §2.2). */
  readonly onOutput: (agentId: AgentId, lines: readonly string[]) => void;
}

/**
 * `SetupRunner` on the launcher's `exec`. `run` settles after its signal or the start's
 * signal aborts, even when the script ignores every kill: `runExec` stops waiting after
 * `2 × KILL_GRACE_MS`. The host's only setup slot is free again then.
 */
export function createContainerSetupRunner(env: SetupRunnerEnv): SetupRunner {
  return {
    async run({ agentId, kind, signal }) {
      const context = env.contexts.get(agentId);
      if (context === undefined) throw new Error('no start of the agent runs');
      context.setupKind = kind;
      env.progress(context, kind === 'global' ? 'setup-global' : 'setup-agent');
      const result = await runExec(
        env,
        context.name,
        { argv: setupArgv(kind) },
        { signal: AbortSignal.any([signal, context.signal]), outputLines: SETUP_OUTPUT_LINES },
      );
      if (!result.ok) throw new Error(`setup script could not run: ${result.code}`);
      // A start the server ended (a stop, a delete) keeps no output.
      if (!context.signal.aborted) env.onOutput(agentId, result.value.output);
      return { exitCode: result.value.exitCode };
    },
  };
}
