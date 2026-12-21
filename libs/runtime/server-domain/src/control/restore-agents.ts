import type { ContainerStatus } from '@taube-bot/runtime/contracts';
import type { AgentId } from '@taube-bot/shared/contracts';
import type { ContainerSupervisor } from '../container-supervisor';
import type { ControlDependencies } from './control-dependencies';
import type { StartTracker } from './start-tracker';
import type { StopLedger } from './stop-ledger';

/** An agent the restart put back, for the container check that follows (spec §2.4). */
export interface RestoredAgent {
  readonly agentId: AgentId;
  /** The status the supervisor holds now; another one means an event came in meanwhile. */
  readonly status: ContainerStatus;
  /** Docker's ID of the container its last start got. */
  readonly containerId: string | null;
}

export interface RestoreEnv {
  readonly deps: ControlDependencies;
  readonly tracker: StartTracker;
  readonly stops: StopLedger;
  readonly supervisor: ContainerSupervisor;
}

const STOPPED: ContainerStatus = { state: 'stopped' };

/**
 * What a stored status means once the server process that held it is gone (spec §2.4). The
 * steps of a start ran in that process, so an unfinished start is over: its container is
 * stopped if it runs, and a waiting message starts it again. `vault run` calls ran through
 * that process as well and ended with it; the audit marks them interrupted (spec §6).
 */
function afterRestart(status: ContainerStatus): ContainerStatus {
  if (status.state === 'starting') return STOPPED;
  if (status.state === 'ready' || status.state === 'working') return { ...status, vaultRuns: 0 };
  return status;
}

/**
 * Puts every stored agent back into the supervisor, and the start of each running container
 * into the start tracker, so its `die` ends that start (spec §2.4 step 1). Runs before the
 * control takes any event; it reaches neither the launcher nor Taube.
 */
export function restoreAgents({ deps, tracker, stops, supervisor }: RestoreEnv): RestoredAgent[] {
  return deps.repository.list().map((row) => {
    const status = afterRestart(row.status);
    if (status !== row.status) deps.repository.saveStatus(row.agentId, status, row.lastActivityAt);
    const lastActivityAt = row.lastActivityAt === null ? null : new Date(row.lastActivityAt);
    supervisor.restore(row.agentId, { status, lastActivityAt, lastStartId: row.startId });
    if (status.state === 'ready' || status.state === 'working') {
      tracker.restore(row.agentId, status.startId);
    } else if (row.containerId !== null) {
      // Its container may still run (a failed stop, the unfinished start) until the launcher
      // says otherwise, so a start before the container check stops it first.
      stops.markFailed(row.agentId);
    }
    return { agentId: row.agentId, status, containerId: row.containerId };
  });
}
