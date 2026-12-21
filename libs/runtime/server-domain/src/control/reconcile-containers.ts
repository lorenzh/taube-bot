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
    const status = await deps.launcher.status();
    if (status.ok) return status.value;
    deps.logger.warn('launcher status unavailable after the restart', { code: status.code });
    await pause(deps.clock, EVENTS_RECONNECT_DELAY_MS, signal);
  }
  return undefined;
}

/**
 * The container is gone, or another one has the name: the agent counts as stopped. Its turn
 * and sub-agents ended with that container; the chat's reconcile closes the turn.
 */
function markRemoved({ effects, supervisor }: ReconcileEnv, agentId: AgentId, was: RunningStatus) {
  effects.tracker.serverStopped(agentId);
  effects.tokens.revoke(agentId);
  const lastActivityAt = supervisor.lastActivityAt(agentId) ?? null;
  supervisor.restore(agentId, { status: STOPPED, lastActivityAt, lastStartId: null });
  effects.deps.repository.saveStatus(agentId, STOPPED, lastActivityAt?.toISOString() ?? null);
  const after: ContainerEffect[] = [{ type: 'discardWaitingSubagentEntries' }];
  if (was.subagents.length > 0) after.unshift({ type: 'abortSubagents', subagents: was.subagents });
  runEffects(effects, agentId, after);
}

type RunningStatus = Extract<ContainerStatus, { state: 'ready' | 'working' }>;

const isRunning = (status: ContainerStatus): status is RunningStatus =>
  status.state === 'ready' || status.state === 'working';

/** Sets the restored agent's state from its container (spec §2.4 step 1). */
function checkAgent(env: ReconcileEnv, agent: RestoredAgent, container?: LauncherContainer) {
  const { agentId, status } = agent;
  const runs = container?.state === 'running';
  if (!isRunning(status)) {
    // A container that runs without a start of the server: the stop that failed before the
    // restart, or the unfinished start. Stopping it now puts a failed stop in the ledger.
    if (runs) runEffects(env.effects, agentId, [{ type: 'stopContainer' }]);
    return;
  }
  if (container === undefined || container.containerId !== agent.containerId) {
    markRemoved(env, agentId, status);
    return;
  }
  // It ended while the server was down: a failure of the run, like a `die` (spec §2.1).
  const exited = runs ? undefined : env.effects.tracker.reconcile(agentId, false);
  if (exited !== undefined) env.supervisor.dispatch(agentId, exited);
}

/**
 * Reads the launcher's status once it answers and sets each restored agent's state from its
 * container (spec §2.4 step 1). An agent whose status changed meanwhile is left alone: the
 * event is newer than the stored status. Returns the agents it checked, `undefined` when
 * `signal` aborted first.
 */
export async function reconcileContainers(
  env: ReconcileEnv,
  restored: readonly RestoredAgent[],
  signal: AbortSignal,
): Promise<AgentId[] | undefined> {
  const containers = await readContainers(env, signal);
  if (containers === undefined) return undefined;
  const unchanged = restored.filter(
    ({ agentId, status }) => env.supervisor.status(agentId) === status,
  );
  for (const agent of unchanged) {
    const name = agentContainerName(agent.agentId);
    checkAgent(
      env,
      agent,
      containers.find((container) => container.name === name),
    );
  }
  return unchanged.map(({ agentId }) => agentId);
}
