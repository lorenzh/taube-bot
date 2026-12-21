import type { QueueEntry } from '@taube-bot/queue/contracts';
import type { QueueRow } from '@taube-bot/queue/server-data';

/** The entry as the domain hands it out; `seq` only orders rows in the table. */
export function toEntry(row: QueueRow): QueueEntry {
  return {
    requestId: row.requestId,
    agentId: row.agentId,
    kind: row.kind,
    content: row.content,
    status: row.status,
    feedbackSession: row.feedbackSession,
    taubeSessionId: row.taubeSessionId,
    dueAt: row.dueAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
