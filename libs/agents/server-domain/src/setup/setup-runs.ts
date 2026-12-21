import {
  AGENTS_ERROR,
  SETUP_KINDS,
  SETUP_TIME_LIMIT_MS,
  type SetupKind,
} from '@taube-bot/agents/contracts';
import { createSetupHashRepository, type SetupHashRepository } from '@taube-bot/agents/server-data';
import type { Database } from '@taube-bot/platform/db';
import type { Clock, Logger } from '@taube-bot/platform/server-kit';
import { err, ok, type AgentId, type Result } from '@taube-bot/shared/contracts';
import { oneAtATime } from '../one-at-a-time';
import { createAgentSetupScripts, type AgentSetupScripts } from './agent-setup-scripts';
import { setupHash, sha256 } from './setup-hash';
import type { SetupRunner } from './setup-runner';
import { TIMED_OUT, withTimeLimit } from './with-time-limit';

/** What one start of an agent's container needs for its setup (spec §3.4). */
export interface SetupInput {
  readonly agentId: AgentId;
  readonly imageId: string;
  readonly containerId: string;
  /** Content of `DATA/global/setup.sh` as the server rendered it. */
  readonly globalScript: string;
}

export interface SetupReport {
  /** Scripts that ran, in order; empty when both hashes matched. */
  readonly ran: SetupKind[];
}

export type SetupError = typeof AGENTS_ERROR.setupFailed | typeof AGENTS_ERROR.setupTimedOut;

export interface SetupRuns {
  /** Runs the global script, then the agent's, each only when its hash changed. */
  run(input: SetupInput): Promise<Result<SetupReport, SetupError>>;
}

interface SetupDependencies {
  readonly runner: SetupRunner;
  /** The agent script is whatever `/workspace/setup.sh` holds now (spec §3.4). */
  readonly agentScripts: Pick<AgentSetupScripts, 'digest'>;
  readonly hashes: SetupHashRepository;
  readonly clock: Clock;
  readonly logger: Logger;
}

type ScriptOutcome = 'ok' | SetupError;

const ONLY_SLOT = 'setup';

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function runScript(deps: SetupDependencies, agentId: AgentId, kind: SetupKind) {
  return async (): Promise<ScriptOutcome> => {
    try {
      const outcome = await withTimeLimit(deps.clock, SETUP_TIME_LIMIT_MS, (signal) =>
        deps.runner.run({ agentId, kind, signal }),
      );
      if (outcome === TIMED_OUT) return AGENTS_ERROR.setupTimedOut;
      if (outcome.exitCode === 0) return 'ok';
      deps.logger.warn('setup script failed', { agentId, kind, exitCode: outcome.exitCode });
    } catch (error) {
      deps.logger.error('setup script could not run', { agentId, kind, cause: messageOf(error) });
    }
    return AGENTS_ERROR.setupFailed;
  };
}

function scriptDigest(deps: SetupDependencies, input: SetupInput, kind: SetupKind): string {
  return kind === 'global' ? sha256(input.globalScript) : deps.agentScripts.digest(input.agentId);
}

/**
 * Setup runs of all agents (spec §3.4): one script at a time on the host, at most 15 min
 * each. A script's hash is saved only after exit 0, so a failed script runs again at the
 * next start; a failed global script keeps the agent script from running.
 */
export function createSetupRuns(deps: SetupDependencies): SetupRuns {
  const oneSlot = oneAtATime<typeof ONLY_SLOT, ScriptOutcome>();
  return {
    async run(input) {
      const stored = deps.hashes.find(input.agentId);
      const ran: SetupKind[] = [];
      for (const kind of SETUP_KINDS) {
        const hash = setupHash({ ...input, scriptDigest: scriptDigest(deps, input, kind) });
        if (stored[kind] === hash) continue;
        const outcome = await oneSlot(ONLY_SLOT, runScript(deps, input.agentId, kind));
        if (outcome !== 'ok') return err(outcome);
        deps.hashes.save(input.agentId, kind, hash);
        ran.push(kind);
      }
      return ok({ ran });
    },
  };
}

export interface SetupRunsSetup {
  readonly db: Database;
  /** `DATA` (spec §3.1). */
  readonly dataDir: string;
  readonly runner: SetupRunner;
  readonly clock: Clock;
  readonly logger: Logger;
}

/** Setup runs on the server's database. */
export function openSetupRuns({ db, dataDir, ...ports }: SetupRunsSetup): SetupRuns {
  return createSetupRuns({
    hashes: createSetupHashRepository(db),
    agentScripts: createAgentSetupScripts(dataDir),
    ...ports,
  });
}
