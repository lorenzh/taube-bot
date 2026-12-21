import { STARTS_CONTAINER } from '@taube-bot/queue/contracts';
import type { AgentId } from '@taube-bot/shared/contracts';
import type { ContainerSupervisor } from '../container-supervisor';
import type { ControlDependencies } from './control-dependencies';
import { nextEntryOf } from './next-entry';

export interface ResumeEnv {
  readonly deps: ControlDependencies;
  readonly supervisor: ContainerSupervisor;
}

const hasSentEntry = (deps: ControlDependencies, agentId: AgentId) =>
  deps.queue.listSent().some((entry) => entry.agentId === agentId);

/** The first due entry that may start the container: `subagent` entries never do (§2.3). */
function firstStarter(deps: ControlDependencies, agentId: AgentId) {
  deps.queue.discardDueFeedback(agentId);
  const now = deps.clock.now().toISOString();
  return deps.queue
    .listWaiting(agentId)
    .find(({ dueAt, kind }) => dueAt <= now && STARTS_CONTAINER[kind]);
}

/**
 * Goes on with the agent's queue where the stopped server left it (spec §2.4 step 5). The
 * events that would have moved it on were lost with the process: the end of a turn that
 * never got claimed, a due entry, a scheduled retry. A `sent` entry belongs to the chat's
 * reconcile, which ends its turn.
 */
export function resumeAgent({ deps, supervisor }: ResumeEnv, agentId: AgentId): void {
  const status = supervisor.status(agentId);
  const dispatch = supervisor.dispatch.bind(supervisor);
  if (status.state === 'working' && !hasSentEntry(deps, agentId)) {
    dispatch(agentId, { type: 'turnEnded', nextEntry: nextEntryOf(deps, agentId) });
  } else if (status.state === 'ready') {
    const kind = nextEntryOf(deps, agentId);
    if (kind !== null) dispatch(agentId, { type: 'entryQueued', kind });
  } else if (status.state === 'stopped') {
    const entry = firstStarter(deps, agentId);
    if (entry !== undefined) dispatch(agentId, { type: 'entryQueued', kind: entry.kind });
  } else if (status.state === 'error' && status.nextAttempt !== null) {
    dispatch(agentId, { type: 'retryDue' });
  }
}
