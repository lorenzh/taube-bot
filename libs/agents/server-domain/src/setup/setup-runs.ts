import { AGENTS_ERROR, SETUP_KINDS, type SetupKind } from '@taube-bot/agents/contracts';
import { createSetupHashRepository, type SetupHashRepository } from '@taube-bot/agents/server-data';
import type { Database } from '@taube-bot/platform/db';
import type { Clock, Logger } from '@taube-bot/platform/server-kit';
import { err, ok, type AgentId, type Result } from '@taube-bot/shared/contracts';
import { oneAtATime } from '../one-at-a-time';
import {
  createAgentSetupScripts,
  SCRIPT_TOO_LARGE,
  type AgentSetupScripts,
} from './agent-setup-scripts';
import { setupHash, sha256 } from './setup-hash';
import type { SetupRunner } from './setup-runner';
import { runInSlot, type ScriptOutcome } from './run-in-slot';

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

export type SetupError =
  | Exclude<ScriptOutcome, 'ok'>
  | typeof AGENTS_ERROR.setupScriptTooLarge
  | typeof AGENTS_ERROR.notFound;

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

const ONLY_SLOT = 'setup';

function scriptDigest(deps: SetupDependencies, input: SetupInput, kind: SetupKind): string {
  return kind === 'global' ? sha256(input.globalScript) : deps.agentScripts.digest(input.agentId);
}

type Slot = (key: typeof ONLY_SLOT, task: () => Promise<void>) => Promise<void>;

/** Resolves with the script's outcome, which can come before the slot is free again. */
function runScript(deps: SetupDependencies, slot: Slot, input: SetupInput, kind: SetupKind) {
  return new Promise<ScriptOutcome>((report) => {
    void slot(ONLY_SLOT, () => runInSlot(deps, { agentId: input.agentId, kind, report }));
  });
}

/** Runs one script when its hash changed, and saves the hash after exit 0. */
async function runChanged(
  deps: SetupDependencies,
  slot: Slot,
  input: SetupInput,
  kind: SetupKind,
): Promise<Result<boolean, SetupError>> {
  const digest = scriptDigest(deps, input, kind);
  if (digest === SCRIPT_TOO_LARGE) return err(AGENTS_ERROR.setupScriptTooLarge);
  const hash = setupHash({ ...input, scriptDigest: digest });
  if (deps.hashes.find(input.agentId)[kind] === hash) return ok(false);
  const outcome = await runScript(deps, slot, input, kind);
  if (outcome !== 'ok') return err(outcome);
  return deps.hashes.save(input.agentId, kind, hash) ? ok(true) : err(AGENTS_ERROR.notFound);
}

/**
 * Setup runs of all agents (spec §3.4): one script at a time on the host, at most 15 min
 * each. A script's hash is saved only after exit 0, so a failed script runs again at the
 * next start; a failed global script keeps the agent script from running.
 */
export function createSetupRuns(deps: SetupDependencies): SetupRuns {
  const slot: Slot = oneAtATime<typeof ONLY_SLOT, void>();
  return {
    async run(input) {
      const ran: SetupKind[] = [];
      for (const kind of SETUP_KINDS) {
        const result = await runChanged(deps, slot, input, kind);
        if (!result.ok) return result;
        if (result.value) ran.push(kind);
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
