import type { QueueEntry, QueueKind } from '@taube-bot/queue/contracts';
import { RequestId, type AgentId } from '@taube-bot/shared/contracts';
import type { QueueDependencies } from './queue-dependencies';
import { toEntry } from './to-entry';

export interface NewEntry {
  readonly agentId: AgentId;
  readonly kind: QueueKind;
  readonly content: string;
  readonly feedbackSession: string | null;
  /** Delay after the creation until the entry can be sent. */
  readonly delayMs: number;
}

/** Adds a waiting entry with a new request ID (a UUID, unique for Taube's dispatcher scope). */
export function insertEntry({ repository, clock }: QueueDependencies, entry: NewEntry): QueueEntry {
  const now = clock.now();
  const createdAt = now.toISOString();
  const row = repository.insert({
    requestId: RequestId.parse(crypto.randomUUID()),
    agentId: entry.agentId,
    kind: entry.kind,
    content: entry.content,
    status: 'waiting',
    feedbackSession: entry.feedbackSession,
    taubeSessionId: null,
    dueAt: new Date(now.getTime() + entry.delayMs).toISOString(),
    createdAt,
    updatedAt: createdAt,
  });
  return toEntry(row);
}
