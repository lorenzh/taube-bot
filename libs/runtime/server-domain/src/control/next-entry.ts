import type { QueueService } from '@taube-bot/queue/server-domain';
import type { NextEntry } from '@taube-bot/runtime/contracts';
import type { Clock } from '@taube-bot/platform/server-kit';
import type { AgentId } from '@taube-bot/shared/contracts';

/** The kind of the agent's first due entry, which decides `ready` or `working` (§2.1). */
export function nextEntryOf(
  { queue, clock }: { readonly queue: QueueService; readonly clock: Clock },
  agentId: AgentId,
): NextEntry {
  const now = clock.now().toISOString();
  return queue.listWaiting(agentId).find(({ dueAt }) => dueAt <= now)?.kind ?? null;
}
