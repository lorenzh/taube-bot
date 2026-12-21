import { QUEUE_ERROR, type QueueEntry, type QueueStatus } from '@taube-bot/queue/contracts';
import type { QueueChanges } from '@taube-bot/queue/server-data';
import { err, ok, type RequestId, type Result } from '@taube-bot/shared/contracts';
import type { QueueDependencies } from './queue-dependencies';
import { toEntry } from './to-entry';

export type ChangeStatusError = typeof QUEUE_ERROR.notFound | typeof QUEUE_ERROR.invalidTransition;

/** The only status changes of spec §2.3; every target is reached from exactly one status. */
const FROM = {
  sent: 'waiting',
  discarded: 'waiting',
  done: 'sent',
  failed: 'sent',
} as const satisfies Partial<Record<QueueStatus, QueueStatus>>;

export type TargetStatus = keyof typeof FROM;

/**
 * Moves an entry to `to`. The update applies only while the entry still has the status it
 * comes from, so a discard that races the start of its turn loses one way or the other.
 */
export function changeStatus(
  { repository, clock }: QueueDependencies,
  requestId: RequestId,
  to: TargetStatus,
  changes: QueueChanges = {},
): Result<QueueEntry, ChangeStatusError> {
  const updatedAt = clock.now().toISOString();
  const row = repository.update(requestId, FROM[to], { ...changes, status: to, updatedAt });
  if (row !== undefined) return ok(toEntry(row));
  return repository.findByRequestId(requestId) === undefined
    ? err(QUEUE_ERROR.notFound)
    : err(QUEUE_ERROR.invalidTransition);
}
