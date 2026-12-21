import type { EndedTurn } from '@taube-bot/agent-api/server-domain';
import type { Logger } from '@taube-bot/platform/server-kit';
import type { QueueEntry } from '@taube-bot/queue/contracts';
import type { QueueService, StatusResult } from '@taube-bot/queue/server-domain';
import type { RequestId } from '@taube-bot/shared/contracts';

export interface TurnEnds {
  /** The queue to give every domain: the same as before, but it tells when a turn ends. */
  readonly queue: QueueService;
  /** Registers a listener; it runs after the queue wrote the end of the turn. */
  onEnded(listener: (turn: EndedTurn) => void): void;
}

const endedTurn = ({ agentId, requestId, taubeSessionId }: QueueEntry): EndedTurn => ({
  agentId,
  requestId,
  taubeSessionId,
});

/**
 * A turn ends when the chat closes its queue entry, as `done` or `failed`, whatever the path:
 * the run's end, "Stopp", the time limit, a failed dispatch or the restart reconcile. Hooking
 * the queue catches all of them, so the vault audit's bundle of the turn is never forgotten
 * by one path. A listener that fails is logged and does not undo the end of the turn.
 */
export function observeTurnEnds(queue: QueueService, logger: Logger): TurnEnds {
  const listeners: ((turn: EndedTurn) => void)[] = [];
  const closing = (close: (requestId: RequestId) => StatusResult) => (requestId: RequestId) => {
    const result = close(requestId);
    if (!result.ok) return result;
    if (result.value.status !== 'discarded' || result.value.kind === 'routine')
      notify(result.value);
    return result;
  };
  function notify(entry: QueueEntry) {
    for (const listener of listeners) {
      try {
        listener(endedTurn(entry));
      } catch (error) {
        logger.error('turn end listener failed', {
          agentId: entry.agentId,
          error: error instanceof Error ? error.name : 'unknown',
        });
      }
    }
  }
  return {
    queue: {
      ...queue,
      discard: closing(queue.discard),
      markDone: closing(queue.markDone),
      markFailed: closing(queue.markFailed),
    },
    onEnded: (listener) => void listeners.push(listener),
  };
}
