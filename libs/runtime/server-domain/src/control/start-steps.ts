import { AGENTS_ERROR, TAUBE_AGENT_ID } from '@taube-bot/agents/contracts';
import {
  renderGlobalInstructions,
  renderWorkspaceInstructions,
  type SetupError,
  type SetupRuns,
} from '@taube-bot/agents/server-domain';
import type { LauncherClientErrorCode } from '@taube-bot/platform/launcher-client';
import { LAUNCHER_ERROR, type EnsureRequest } from '@taube-bot/platform/launcher-contracts';
import type { StartFailureCause } from '@taube-bot/runtime/contracts';
import { CPUS_PER_CONTAINER } from './control.constants';
import type { ControlDependencies } from './control-dependencies';
import type { ContainerTokens } from './container-tokens';
import type { ReportedPhase, StartContext } from './start-contexts';
import type { StartTracker } from './start-tracker';
import type { StopLedger } from './stop-ledger';

export interface StartEnv {
  readonly deps: ControlDependencies;
  readonly tracker: StartTracker;
  readonly stops: StopLedger;
  readonly tokens: ContainerTokens;
  readonly setupRuns: SetupRuns;
  /** Reports the phase while the start is still the agent's current one. */
  readonly progress: (context: StartContext, phase: ReportedPhase) => void;
}

/** A step of the start; a cause ends the start as failed (spec §2.2). */
export type StartStep = (
  env: StartEnv,
  context: StartContext,
) => Promise<StartFailureCause | undefined>;

const BYTES_PER_MIB = 1024 * 1024;

/** The launcher refuses a start over the memory budget (spec §8.4): cause "Speicher". */
export function causeOf(code: LauncherClientErrorCode): StartFailureCause {
  return code === LAUNCHER_ERROR.budgetExceeded ? 'memory' : 'container';
}

/**
 * `DATA/global/AGENTS.md`, `setup.sh` and `/workspace/AGENTS.md`, written before each start,
 * also into a stopped agent's workspace (spec §3, §9.2). Without them the agent cannot run.
 */
export const writeInstructions: StartStep = async ({ deps }, { agentId, config }) => {
  const agent = deps.findAgent(agentId);
  const global = renderGlobalInstructions({
    ...config.globalInstructions,
    timeZone: config.timeZone,
  });
  if (agent === undefined || !global.ok) return 'container';
  const files = deps.instructionFiles;
  const written = files.writeGlobal({
    instructions: global.value,
    setupScript: config.globalSetupScript,
  });
  if (!written.ok) return 'container';
  const workspace = renderWorkspaceInstructions({
    ...agent,
    agentId,
    maxSessions: config.maxSessions,
  });
  return files.writeWorkspace(agentId, workspace).ok ? undefined : 'container';
};

function ensureRequest({ agentId, config, memoryPerContainerMib }: StartContext): EnsureRequest {
  return {
    role: agentId === TAUBE_AGENT_ID ? 'taube' : 'agent',
    limits: { memoryBytes: memoryPerContainerMib * BYTES_PER_MIB, cpus: CPUS_PER_CONTAINER },
    timezone: config.timeZone,
    ...(config.claudeToken === undefined ? {} : { claudeToken: config.claudeToken }),
  };
}

/**
 * A container whose last stop failed may still run, and starting a running container sends
 * no `start` event, so its `die` would find no start: it stops first (spec §2.1).
 */
async function stopLeftover({ deps, stops }: StartEnv, context: StartContext) {
  if (!stops.takeFailed(context.agentId)) return true;
  const stopped = await deps.launcher.stop(context.name);
  if (stopped.ok || stopped.code === LAUNCHER_ERROR.containerNotRunning) return true;
  if (stopped.code === LAUNCHER_ERROR.containerNotFound) return true;
  stops.markFailed(context.agentId);
  return false;
}

/**
 * Creates the container, or a new one when image, Claude token, limits or template changed
 * (spec §3.3). The launcher refuses to replace one that still runs, so that one stops first.
 */
export const ensureContainer: StartStep = async (env, context) => {
  const { deps, tracker } = env;
  const { launcher, repository } = deps;
  if (!(await stopLeftover(env, context))) return 'container';
  const request = ensureRequest(context);
  let ensured = await launcher.ensure(context.name, request);
  if (!ensured.ok && ensured.code === LAUNCHER_ERROR.containerRunning) {
    tracker.serverStopped(context.agentId);
    await launcher.stop(context.name);
    ensured = await launcher.ensure(context.name, request);
  }
  if (!ensured.ok) return causeOf(ensured.code);
  context.changed = ensured.value.action !== 'unchanged';
  context.containerId = ensured.value.containerId;
  repository.saveStart(context.agentId, context.startId, ensured.value.containerId);
  return undefined;
};

/** Waits for the stops of other agents, an eviction for this start too (spec §8.4). */
export const startContainer: StartStep = async ({ deps, tracker, stops, progress }, context) => {
  await stops.othersStopped(context.agentId, context.signal);
  if (context.signal.aborted) return undefined;
  tracker.expectStart(context.agentId, context.startId);
  const started = await deps.launcher.start(context.name);
  if (!started.ok) {
    tracker.serverStopped(context.agentId);
    return causeOf(started.code);
  }
  progress(context, 'container-starting');
  return undefined;
};

function setupCause({ setupKind }: StartContext, code: SetupError): StartFailureCause {
  if (code === AGENTS_ERROR.setupScriptTooLarge) return 'setup-agent';
  return setupKind === 'agent' ? 'setup-agent' : 'setup-global';
}

/** Global setup, then the agent's, each only when its hash changed (spec §3.4). */
export const runSetup: StartStep = async ({ setupRuns, progress }, context) => {
  progress(context, 'setup-global');
  const result = await setupRuns.run({
    agentId: context.agentId,
    // The launcher does not report the image ID; a new image means a new container,
    // whose ID is part of the hash as well (spec §3.3).
    imageId: '',
    containerId: context.containerId ?? '',
    globalScript: context.config.globalSetupScript,
    signal: context.signal,
  });
  return result.ok ? undefined : setupCause(context, result.code);
};
