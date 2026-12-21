import {
  agentContainerName,
  type ContainerStatus as LauncherContainer,
} from '@taube-bot/platform/launcher-contracts';
import type { ContainerEffect, ContainerStatus } from '@taube-bot/runtime/contracts';
import type { AgentId } from '@taube-bot/shared/contracts';
import type { ContainerSupervisor } from '../container-supervisor';
import { EVENTS_RECONNECT_DELAY_MS } from './control.constants';
import { runEffects, type EffectEnv } from './effect-runner';
import { pause } from './launcher-events';
import type { RestoredAgent } from './restore-agents';

export interface ReconcileEnv {
  readonly effects: EffectEnv;
  readonly supervisor: ContainerSupervisor;
}

const STOPPED: ContainerStatus = { state: 'stopped' };

/** The launcher's containers; asked again after a pause until it answers or `signal` aborts. */
async function readContainers(
  { effects: { deps } }: ReconcileEnv,
  signal: AbortSignal,
): Promise<LauncherContainer[] | undefined> {
  while (!signal.aborted) {
    const status = await deps.launcher.status({ signal });
    if (status.ok) return status.value;
    if (signal.aborted) break;
    deps.logger.warn('launcher status unavailable after the restart', { code: status.code });
    await pause(deps.clock, EVENTS_RECONNECT_DELAY_MS, signal);
  }
  return undefined;
}

type RunningStatus = Extract<ContainerStatus, { state: 'ready' | 'working' }>;

const isRunning = (status: ContainerStatus): status is RunningStatus =>
  status.state === 'ready' || status.state === 'working';

/**
 * The container is gone, or another one has the name: the agent counts as stopped. Its turn
 * and sub-agents ended with that container; the chat's reconcile closes the turn. Another
 * container under the agent's name that runs is stopped.
 */
function markRemoved(env: ReconcileEnv, agentId: AgentId, was: RunningStatus, check: Check) {
  const { effects, supervisor } = env;
  effects.tracker.serverStopped(agentId);
  effects.tokens.revoke(agentId);
  const lastActivityAt = supervisor.lastActivityAt(agentId) ?? null;
  supervisor.restore(agentId, { status: STOPPED, lastActivityAt, lastStartId: null });
  effects.deps.repository.saveStatus(agentId, STOPPED, lastActivityAt?.toISOString() ?? null);
  const after: ContainerEffect[] = [{ type: 'discardWaitingSubagentEntries' }];
  const { subagents } = was;
  if (subagents.length > 0) after.unshift({ type: 'abortSubagents', subagents });
  if (check.container?.state === 'running') after.push({ type: 'stopContainer' });
  runEffects(effects, agentId, after);
}

interface Check {
  /** The agent's status now; for a running one, still the container of the restored start. */
  readonly status: ContainerStatus;
  readonly containerId: string | null;
  readonly container: LauncherContainer | undefined;
}

/** Sets the agent's state from its container (spec §2.4 step 1). */
function checkAgent(env: ReconcileEnv, agentId: AgentId, check: Check) {
  const { status, container } = check;
  const runs = container?.state === 'running';
  if (!isRunning(status)) {
    // A container that runs without a start of the server: the stop that failed before the
    // restart, or the unfinished start. Stopping it now puts a failed stop in the ledger;
    // one that does not run needs no stop before the next start.
    if (runs) runEffects(env.effects, agentId, [{ type: 'stopContainer' }]);
    else env.effects.stops.takeFailed(agentId);
    return;
  }
  if (container === undefined || container.containerId !== check.containerId) {
    markRemoved(env, agentId, status, check);
    return;
  }
  // It ended while the server was down: a failure of the run, like a `die` (spec §2.1).
  const exited = runs ? undefined : env.effects.tracker.reconcile(agentId, false);
  if (exited !== undefined) env.supervisor.dispatch(agentId, exited);
}

/**
 * How an agent's status changed while the launcher was asked: `unverified` when events came
 * in but the container is still the one of the restored start, `settled` when the server
 * started or stopped it since: then the server knows its container.
 */
function changeOf(supervisor: ContainerSupervisor, { agentId, status }: RestoredAgent) {
  const now = supervisor.status(agentId);
  if (now === status) return 'unchanged';
  const sameStart = isRunning(status) && isRunning(now) && now.startId === status.startId;
  return sameStart ? 'unverified' : 'settled';
}

export interface CheckedAgents {
  /** No event came in since the restore. */
  readonly unchanged: AgentId[];
  /** Events came in, but the container was not started or stopped since. */
  readonly unverified: AgentId[];
}

/**
 * Reads the launcher's status once it answers and sets each restored agent's state from its
 * container (spec §2.4 step 1), also for an agent that got events meanwhile while its
 * container is still the restored one. Returns the agents it checked, `undefined` when
 * `signal` aborted first.
 */
export async function reconcileContainers(
  env: ReconcileEnv,
  restored: readonly RestoredAgent[],
  signal: AbortSignal,
): Promise<CheckedAgents | undefined> {
  const containers = await readContainers(env, signal);
  if (containers === undefined) return undefined;
  const checked: CheckedAgents = { unchanged: [], unverified: [] };
  for (const agent of restored) {
    const change = changeOf(env.supervisor, agent);
    if (change === 'settled') continue;
    const name = agentContainerName(agent.agentId);
    const container = containers.find((each) => each.name === name);
    const status = env.supervisor.status(agent.agentId);
    checkAgent(env, agent.agentId, { status, containerId: agent.containerId, container });
    checked[change].push(agent.agentId);
  }
  return checked;
}
