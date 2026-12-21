import type { ContainerEvent, ExitCause, StartId } from '@taube-bot/runtime/contracts';
import type { AgentId } from '@taube-bot/shared/contracts';

export type LauncherEventType = 'create' | 'start' | 'die' | 'oom';

type Exited = Extract<ContainerEvent, { type: 'containerExited' }>;

/**
 * Tells which start a launcher event belongs to (spec §2.2). Launcher events name only the
 * container, and an agent's container keeps its name across starts, so the late `die` of a
 * container the server stopped could be taken for the end of the next start. The launcher
 * sends the events of one container in order: the `die` of the old container comes before
 * the `start` of the new one. So a start ID becomes the running one only with its `start`
 * event, and a stop the server asked for drops it before the `die` arrives.
 */
export interface StartTracker {
  /** The server is about to start the container for this start. */
  expectStart(agentId: AgentId, startId: StartId): void;
  /** The server stops or removes the container (or its start failed): its end is no exit. */
  serverStopped(agentId: AgentId): void;
  /** The container event a launcher event stands for, if any. */
  onEvent(agentId: AgentId, type: LauncherEventType): Exited | undefined;
  /**
   * The launcher's view after the event stream was down: a container that no longer runs
   * ended while nobody listened; one that runs has started. The launcher's `status` does not
   * say whether Docker killed the container for memory, so such an end has the cause
   * `container-exited`, also after an OOM that happened while the stream was down.
   */
  reconcile(agentId: AgentId, running: boolean): Exited | undefined;
  /** Agents whose container the server started and has not stopped. */
  agents(): AgentId[];
  /** The start of the container that runs, as a restart (spec §2.4) restores it. */
  restore(agentId: AgentId, startId: StartId): void;
}

export function createStartTracker(): StartTracker {
  const pending = new Map<AgentId, StartId>();
  const running = new Map<AgentId, StartId>();

  const started = (agentId: AgentId) => {
    const startId = pending.get(agentId);
    if (startId === undefined) return;
    pending.delete(agentId);
    running.set(agentId, startId);
  };
  const exited = (agentId: AgentId, cause: ExitCause): Exited | undefined => {
    const startId = running.get(agentId);
    running.delete(agentId);
    return startId === undefined ? undefined : { type: 'containerExited', startId, cause };
  };

  return {
    expectStart: (agentId, startId) => void pending.set(agentId, startId),
    serverStopped(agentId) {
      pending.delete(agentId);
      running.delete(agentId);
    },
    onEvent(agentId, type) {
      if (type === 'start') started(agentId);
      // An OOM ends the whole container (spec §8.4); its `die` follows and finds nothing.
      if (type === 'oom') return exited(agentId, 'memory');
      return type === 'die' ? exited(agentId, 'container-exited') : undefined;
    },
    reconcile(agentId, isRunning) {
      if (!isRunning) return exited(agentId, 'container-exited');
      started(agentId);
      return undefined;
    },
    agents: () => [...new Set([...pending.keys(), ...running.keys()])],
    restore: (agentId, startId) => void running.set(agentId, startId),
  };
}
