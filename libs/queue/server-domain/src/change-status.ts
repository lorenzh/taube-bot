import { QUEUE_ERROR, type QueueEntry, type QueueStatus } from '@taube-bot/queue/contracts';
import type { QueueChanges } from '@taube-bot/queue/server-data';
import { err, ok, type RequestId, type Result } from '@taube-bot/shared/contracts';
import type { QueueDependencies } from './queue-dependencies';
import { toEntry } from './to-entry';

export type ChangeStatusError = typeof QUEUE_ERROR.notFound | typeof QUEUE_ERROR.invalidTransition;

export type StatusResult = Result<QueueEntry, ChangeStatusError>;

/**
 * Status changes besides the claim (`waiting` → `sent`, see `claimNext`); each target is
 * reached from exactly one status (spec §2.3).
 */
const FROM = {
  discarded: 'waiting',
  done: 'sent',
  failed: 'sent',
} as const satisfies Partial<Record<QueueStatus, QueueStatus>>;

export type TargetStatus = keyof typeof FROM;

/**
 * Writes `changes` only while the entry has the status `from`. An entry with another
 * status is left alone and the change is rejected, e.g. the discard of an entry that was
 * claimed meanwhile, or a second end of a finished turn.
 */
export function updateFrom(
  { repository, clock }: QueueDependencies,
  requestId: RequestId,
  from: QueueStatus,
  changes: QueueChanges,
): StatusResult {
  const updatedAt = clock.now().toISOString();
  const row = repository.update(requestId, from, { ...changes, updatedAt });
  if (row !== undefined) return ok(toEntry(row));
  return repository.findByRequestId(requestId) === undefined
    ? err(QUEUE_ERROR.notFound)
    : err(QUEUE_ERROR.invalidTransition);
}

export function changeStatus(
  deps: QueueDependencies,
  requestId: RequestId,
  to: TargetStatus,
): StatusResult {
  return updateFrom(deps, requestId, FROM[to], { status: to });
}
