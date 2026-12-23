import { LAUNCHER_ERROR, agentContainerName } from '@taube-bot/platform/launcher-contracts';
import type { ContainerEffect } from '@taube-bot/runtime/contracts';
import type { AgentId } from '@taube-bot/shared/contracts';
import type { AgentMutex } from '../agent-mutex';
import type { ControlDependencies, ForwardedEffect } from './control-dependencies';
import type { ContainerTokens } from './container-tokens';
import type { Starter } from './container-starter';
import type { StartContexts } from './start-contexts';
import type { StartTracker } from './start-tracker';
import type { StopLedger } from './stop-ledger';
import { STOP_ATTEMPTS } from './control.constants';

export interface EffectEnv {
  readonly deps: ControlDependencies;
  readonly mutex: AgentMutex;
  readonly tracker: StartTracker;
  readonly stops: StopLedger;
  readonly tokens: ContainerTokens;
  readonly contexts: StartContexts;
  readonly starter: Starter;
}

const FORWARDED = new Set<ContainerEffect['type']>([
  'runNextTurn',
  'abortRunningTurn',
  'abortSubagents',
  'stopSubagent',
  'notifyPush',
]);

const isForwarded = (effect: ContainerEffect): effect is ForwardedEffect =>
  FORWARDED.has(effect.type);

/** A stopped or missing container is what a stop wants. */
const STOPPED_ALREADY = new Set<string>([
  LAUNCHER_ERROR.containerNotFound,
  LAUNCHER_ERROR.containerNotRunning,
]);

/** Runs a task under the agent's mutex; a failure is logged, never passed on. */
function serialized(
  { deps, mutex }: EffectEnv,
  agentId: AgentId,
  task: () => Promise<void>,
): Promise<void> {
  // Without a wait limit the mutex always runs the task.
  const done = mutex.run(agentId, async () => {
    try {
      await task();
    } catch (error) {
      deps.logger.error('container control task failed', { agentId, cause: String(error) });
    }
  });
  return done.then(() => undefined);
}

/** Tries the stop `STOP_ATTEMPTS` times; after that the next start stops the container. */
async function stopContainer({ deps, stops }: EffectEnv, agentId: AgentId) {
  for (let attempt = 1; attempt <= STOP_ATTEMPTS; attempt += 1) {
    const stopped = await deps.launcher.stop(agentContainerName(agentId));
    if (stopped.ok || STOPPED_ALREADY.has(stopped.code)) {
      stops.takeFailed(agentId);
      return true;
    }
    deps.logger.warn('stopping a container failed', { agentId, attempt, code: stopped.code });
  }
  deps.logger.error('the container may still run after its stop', { agentId });
  return false;
}

/**
 * Every stop revokes the token first (spec §2.1, §8.2), at once rather than under the mutex,
 * and drops the start, so the container's `die` is not taken for a crash. Starts of other
 * agents wait for it (see `StopLedger`).
 */
function stop(env: EffectEnv, agentId: AgentId) {
  env.tokens.revoke(agentId);
  env.tracker.serverStopped(agentId);
  env.contexts.abort(agentId);
  let stopped = false;
  const done = serialized(env, agentId, async () => {
    try {
      stopped = await stopContainer(env, agentId);
    } finally {
      if (!stopped) env.stops.markFailed(agentId);
    }
  });
  env.stops.track(
    agentId,
    done.then(() => stopped),
  );
}

/** Sets the agent's waiting `subagent` entries to `discarded` (spec §2.3). */
function discardWaitingFeedback({ deps }: EffectEnv, agentId: AgentId) {
  for (const entry of deps.queue.listWaiting(agentId)) {
    if (entry.kind === 'subagent') deps.queue.discard(entry.requestId);
  }
}

/**
 * Carries out the effects of one change in order. Starts, stops and forwarded effects run
 * one after another under the agent's mutex (spec §2.3); queue changes happen at once.
 * `requestSlot`, `scheduleRetry`, `cancelRetry` and `resetIdle` belong to the supervisor.
 */
export function runEffects(env: EffectEnv, agentId: AgentId, effects: readonly ContainerEffect[]) {
  for (const effect of effects) {
    if (isForwarded(effect)) {
      void serialized(env, agentId, async () => env.deps.onEffect(agentId, effect));
    } else if (effect.type === 'startContainer') {
      void serialized(env, agentId, () => env.starter.start(agentId, effect.startId));
    } else if (effect.type === 'stopContainer') {
      stop(env, agentId);
    } else if (effect.type === 'discardEntry') {
      env.deps.queue.discardDueFeedback(agentId);
    } else if (effect.type === 'discardWaitingSubagentEntries') {
      discardWaitingFeedback(env, agentId);
    }
  }
}
