import {
  agentContainerName,
  containerTarget,
  type LauncherEvent,
} from '@taube-bot/platform/launcher-contracts';
import type { ContainerEvent } from '@taube-bot/runtime/contracts';
import type { AgentId } from '@taube-bot/shared/contracts';
import type { ControlDependencies } from './control-dependencies';
import { createLauncherEvents, type LauncherEvents } from './launcher-events';
import type { StartTracker } from './start-tracker';

export interface EventTarget {
  readonly deps: ControlDependencies;
  readonly tracker: StartTracker;
  readonly dispatch: (agentId: AgentId, event: ContainerEvent) => void;
}

/** `die` and `oom` of an agent container end its start (spec §2.1, §8.4). */
function onLauncherEvent({ tracker, dispatch }: EventTarget, event: LauncherEvent) {
  const target = containerTarget(event.name);
  if (target.kind !== 'agent') return;
  const exited = tracker.onEvent(target.agentId, event.type);
  if (exited !== undefined) dispatch(target.agentId, exited);
}

/** After the event stream was down: containers that ended meanwhile (spec §2.2). */
async function catchUp({ deps, tracker, dispatch }: EventTarget) {
  const status = await deps.launcher.status();
  if (!status.ok) return deps.logger.warn('launcher status unavailable', { code: status.code });
  for (const agentId of tracker.agents()) {
    const name = agentContainerName(agentId);
    const running = status.value.some((c) => c.name === name && c.state === 'running');
    const exited = tracker.reconcile(agentId, running);
    if (exited !== undefined) dispatch(agentId, exited);
  }
  return undefined;
}

export function containerEvents(target: EventTarget): LauncherEvents {
  const { launcher, clock, logger } = target.deps;
  return createLauncherEvents({
    launcher,
    clock,
    logger,
    onEvent: (event) => onLauncherEvent(target, event),
    catchUp: () => catchUp(target),
  });
}
