import type { ContainerEvent, ContainerStatus, StartId } from '@taube-bot/runtime/contracts';
import type { AgentId } from '@taube-bot/shared/contracts';
import { createAgentMutex } from '../agent-mutex';
import {
  createContainerSupervisor,
  type ContainerSupervisor,
  type RuntimeChange,
} from '../container-supervisor';
import { hasActivityBesideTurn } from '../from-running';
import { resolveIdleMinutes } from '../idle';
import { createContainerSetupRunner } from './container-setup-runner';
import { createStarter, type Starter } from './container-starter';
import { createContainerTokens } from './container-tokens';
import type { ControlDependencies } from './control-dependencies';
import { containerEvents } from './control-events';
import { removeContainer } from './delete-container';
import { runEffects, type EffectEnv } from './effect-runner';
import { createStartContexts, type StartContexts } from './start-contexts';
import { createStartTracker } from './start-tracker';
import { reconcileContainers, type ReconcileEnv } from './reconcile-containers';
import { restoreAgents, type RestoredAgent } from './restore-agents';
import { resumeAgent } from './resume-queue';
import { createStopLedger } from './stop-ledger';

/**
 * Container control (spec §2, §3.3, §8.2): runs the state machine for every agent and
 * carries out its effects with the launcher, the queue and the setup runs.
 */
export interface ContainerControl {
  /** Queue entries, turn and sub-agent events and "Erneut versuchen" come in here (§2.1). */
  dispatch(agentId: AgentId, event: ContainerEvent): void;
  status(agentId: AgentId): ContainerStatus;
  stopState(agentId: AgentId): 'pending' | 'failed' | undefined;
  /** Stop only the ready container the owner saw. Wait for the serialized launcher result. */
  stopIdle(agentId: AgentId, startId: StartId): Promise<'stopped' | 'busy' | 'failed' | 'changed'>;
  /** Answers the agents domain's port `isTurnRunning` (spec §9.1). */
  isTurnRunning(agentId: AgentId): boolean;
  /** The last lines of the agent's last setup script, for the chat (spec §2.2). */
  setupOutput(agentId: AgentId): readonly string[];
  /** The agent a token of the agent API belongs to; `undefined` once it is revoked (§8.2). */
  verifyToken(token: string): AgentId | undefined;
  /** Call after a settings change (see `ContainerSupervisor.reevaluate`). */
  reevaluate(): void;
  /** Starts reading the launcher's container events (`die`, `oom`). */
  listen(): void;
  /**
   * The restart reconcile of the containers (spec §2.4 steps 1 and 5): once the launcher
   * answers, sets each agent's state from its container, goes on with the queues and runs
   * the idle timers from the stored activity. The stored states were put back when the
   * control was created. Call it once, after `listen`; it settles early on `close`.
   */
  reconcile(): Promise<void>;
  /** Stops listening and waiting, and cancels the idle and retry timers. */
  close(): void;
  /**
   * Hook for the agents domain's `onDelete`: drops the agent from the state machine without
   * a stop effect, ends a start that runs, revokes the token and removes the container.
   * Throws when the container could not be removed, so the delete can be retried.
   */
  readonly onAgentDeleted: (agentId: AgentId) => Promise<void>;
}

function supervise(deps: ControlDependencies, onChange: (change: RuntimeChange) => void) {
  return createContainerSupervisor({
    clock: deps.clock,
    maxRunning: () => deps.settings().maxRunning,
    idleMinutesOf: (agentId) =>
      resolveIdleMinutes(deps.findAgent(agentId)?.idleMinutes ?? null, deps.settings().idleMinutes),
    onChange,
  });
}

interface StarterParts extends Omit<EffectEnv, 'starter' | 'mutex' | 'contexts'> {
  readonly contexts: StartContexts;
  readonly supervisor: ContainerSupervisor;
  readonly outputs: Map<AgentId, readonly string[]>;
}

function starterOf({ deps, contexts, outputs, ...parts }: StarterParts): Starter {
  const runner = createContainerSetupRunner({
    launcher: deps.launcher,
    clock: deps.clock,
    contexts,
    progress: (context, phase) => starter.progress(context, phase),
    onOutput: (agentId, lines) => void outputs.set(agentId, lines),
  });
  const starter = createStarter({
    ...parts,
    deps,
    contexts,
    setupRuns: deps.createSetupRuns(runner),
  });
  // The setup output belongs to the last start only (spec §2.2).
  return {
    ...starter,
    start(agentId, startId) {
      outputs.delete(agentId);
      return starter.start(agentId, startId);
    },
  };
}

/** Spec §2.4 steps 1 and 5: states from the launcher, then the queues and idle timers. */
async function reconcile(env: ReconcileEnv, restored: RestoredAgent[], signal: AbortSignal) {
  const { effects, supervisor } = env;
  const checked = await reconcileContainers(env, restored, signal);
  if (checked === undefined) return;
  const resume = (agentId: AgentId) => resumeAgent({ deps: effects.deps, supervisor }, agentId);
  checked.unchanged.forEach(resume);
  // A `working` agent that got an event meanwhile has a `runNextTurn` on its way already.
  checked.unverified
    .filter((agentId) => supervisor.status(agentId).state !== 'working')
    .forEach(resume);
  supervisor.reevaluate();
}

/** Saves a status change, then tells the port that follows the statuses (the chat). */
function storeChange(deps: ControlDependencies, change: RuntimeChange): void {
  const lastActivityAt = change.lastActivityAt?.toISOString() ?? null;
  deps.repository.saveStatus(change.agentId, change.status, lastActivityAt);
  deps.onStatusChange?.(change.agentId, change.status);
}

function manualStop(
  supervisor: ContainerSupervisor,
  env: EffectEnv,
): Pick<ContainerControl, 'stopIdle' | 'stopState'> {
  const { queue } = env.deps;
  const stopIdle: ContainerControl['stopIdle'] = async (agentId, startId) => {
    const status = supervisor.status(agentId);
    if (status.state === 'starting' || status.state === 'working') return 'busy';
    if (status.state !== 'ready' || status.startId !== startId) return 'changed';
    if (hasActivityBesideTurn(status) || queue.waitingPage(agentId, 1).total > 0) return 'busy';
    if (queue.listSent().some((entry) => entry.agentId === agentId)) return 'busy';

    // No await between checking the exact start and scheduling its stop. A later
    // request can start the agent again, but that start waits on the same mutex.
    supervisor.dispatch(agentId, { type: 'idleTimeReached' });
    if (!(await env.stops.pending(agentId))) return 'failed';
    return supervisor.status(agentId).state === 'stopped' ? 'stopped' : 'changed';
  };
  return { stopIdle, stopState: env.stops.state };
}

export function createContainerControl(deps: ControlDependencies): ContainerControl {
  const tracker = createStartTracker();
  const tokens = createContainerTokens(deps.repository);
  const stops = createStopLedger();
  const contexts = createStartContexts();
  const outputs = new Map<AgentId, readonly string[]>();
  const supervisor = supervise(deps, (change) => {
    storeChange(deps, change);
    runEffects(effectEnv, change.agentId, change.effects);
  });
  const starter = starterOf({ deps, tracker, stops, tokens, contexts, supervisor, outputs });
  const effectEnv: EffectEnv = {
    ...{ deps, tracker, stops, tokens, contexts, starter },
    mutex: createAgentMutex(deps.clock),
  };
  const events = containerEvents({ deps, tracker, dispatch: supervisor.dispatch });
  const restored = restoreAgents({ deps, tracker, stops, supervisor });
  const closing = new AbortController();
  return {
    dispatch: supervisor.dispatch,
    status: supervisor.status,
    ...manualStop(supervisor, effectEnv),
    isTurnRunning: (agentId) => supervisor.status(agentId).state === 'working',
    setupOutput: (agentId) => outputs.get(agentId) ?? [],
    verifyToken: tokens.verify,
    reevaluate: supervisor.reevaluate,
    listen: events.listen,
    reconcile: () => reconcile({ effects: effectEnv, supervisor }, restored, closing.signal),
    close() {
      closing.abort();
      events.close();
      supervisor.close();
    },
    async onAgentDeleted(agentId) {
      supervisor.forget(agentId);
      outputs.delete(agentId);
      await removeContainer(effectEnv, agentId);
    },
  };
}
