import type { NextEntry, StartId } from '@taube-bot/runtime/contracts';
import type { AgentId } from '@taube-bot/shared/contracts';
import type { ContainerSupervisor } from '../container-supervisor';
import { configureTaube, waitForInit, writeToken } from './exec-steps';
import type { StartContext, StartContexts } from './start-contexts';
import {
  ensureContainer,
  runSetup,
  startContainer,
  writeInstructions,
  type StartEnv,
  type StartStep,
} from './start-steps';

/** The order of a start (spec §2.2, §3.4): instructions, container, init, token, Taube, setup. */
const STEPS: readonly StartStep[] = [
  writeInstructions,
  ensureContainer,
  startContainer,
  waitForInit,
  writeToken,
  configureTaube,
  runSetup,
];

export interface StarterEnv extends Omit<StartEnv, 'progress'> {
  readonly contexts: StartContexts;
  readonly supervisor: Pick<ContainerSupervisor, 'dispatch' | 'status'>;
}

export interface Starter {
  /** Carries out a `startContainer` effect; runs under the agent's mutex. */
  start(agentId: AgentId, startId: StartId): Promise<void>;
  /** Whether this start is still the agent's current one. */
  isCurrent(context: StartContext): boolean;
  /** Reports the phase of a start while it is the agent's current one. */
  progress: StartEnv['progress'];
}

/** The agent's next due entry decides between `ready` and `working` (spec §2.1). */
function nextEntry({ deps }: StarterEnv, agentId: AgentId): NextEntry {
  const now = deps.clock.now().toISOString();
  return deps.queue.listWaiting(agentId).find(({ dueAt }) => dueAt <= now)?.kind ?? null;
}

/** Runs the steps while the start is current; the first failure ends it (spec §2.2). */
async function runSteps(
  env: StarterEnv,
  steps: Pick<Starter, 'isCurrent' | 'progress'>,
  context: StartContext,
) {
  const { supervisor } = env;
  const { agentId, startId } = context;
  const stepEnv: StartEnv = { ...env, progress: steps.progress };
  for (const step of STEPS) {
    if (!steps.isCurrent(context)) return;
    const cause = await step(stepEnv, context);
    if (cause !== undefined) {
      if (steps.isCurrent(context))
        supervisor.dispatch(agentId, { type: 'startFailed', startId, cause });
      return;
    }
  }
  if (!steps.isCurrent(context)) return;
  supervisor.dispatch(agentId, { type: 'setupDone', startId, nextEntry: nextEntry(env, agentId) });
}

export function createStarter(env: StarterEnv): Starter {
  const { deps, supervisor, contexts } = env;
  const isCurrent = ({ agentId, startId, signal }: StartContext) => {
    const status = supervisor.status(agentId);
    return !signal.aborted && status.state === 'starting' && status.startId === startId;
  };
  const progress: StartEnv['progress'] = (context, phase) => {
    const { agentId, startId } = context;
    if (isCurrent(context))
      supervisor.dispatch(agentId, { type: 'startProgressed', startId, phase });
  };
  return {
    isCurrent,
    progress,
    async start(agentId, startId) {
      const memoryPerContainerMib = deps.settings().memoryPerContainerMib;
      const config = deps.startConfig();
      const context = contexts.begin({ agentId, startId, config, memoryPerContainerMib });
      try {
        await runSteps(env, { isCurrent, progress }, context);
      } finally {
        contexts.end(context);
      }
    },
  };
}
