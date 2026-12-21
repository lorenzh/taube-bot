import { STARTS_CONTAINER, type QueueEntry } from '@taube-bot/queue/contracts';
import type { AgentId } from '@taube-bot/shared/contracts';
import type { QueueDependencies } from './queue-dependencies';
import { toEntry } from './to-entry';

export interface ClaimOptions {
  /** Whether the container is ready or working; else `subagent` entries are skipped. */
  readonly containerRunning: boolean;
}

/**
 * Takes the agent's next due entry and sets it to `sent` in one synchronous step, so no
 * second caller can take another entry of the agent meanwhile; a partial unique index
 * guards the same rule in the database. Nothing is taken while an entry is `sent`.
 */
export function claimNext(
  { repository, clock }: QueueDependencies,
  agentId: AgentId,
  { containerRunning }: ClaimOptions,
): QueueEntry | undefined {
  if (repository.listOfAgent(agentId, 'sent').length > 0) return undefined;
  const now = clock.now().toISOString();
  const next = repository
    .listOfAgent(agentId, 'waiting')
    .find(({ dueAt, kind }) => dueAt <= now && (containerRunning || STARTS_CONTAINER[kind]));
  if (next === undefined) return undefined;
  const claimed = repository.update(next.requestId, 'waiting', { status: 'sent', updatedAt: now });
  return claimed === undefined ? undefined : toEntry(claimed);
}
