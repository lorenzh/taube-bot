import type { Logger } from '@taube-bot/platform/server-kit';
import { CHAT_ERROR, type Inspection } from '@taube-bot/chat/contracts';
import type { ChatMessageRow, ContextRepository } from '@taube-bot/chat/server-data';

type Identity = Pick<ChatMessageRow, 'agentId' | 'chatSessionId' | 'requestId'>;

function status(row: ChatMessageRow): Inspection['status'] {
  if (row.errorCode === CHAT_ERROR.dispatchUncertain || row.errorCode === CHAT_ERROR.runLost)
    return 'uncertain';
  if (row.status === 'complete') return 'completed';
  return row.status;
}

/** Only update retained snapshots. A late outcome must never recreate deleted context. */
export function outcomes(repo: ContextRepository, now: () => Date) {
  function update(identity: Identity, apply: (view: Inspection) => void) {
    const { agentId, chatSessionId, requestId } = identity;
    const view = repo.inspect(agentId, chatSessionId, requestId);
    if (!view) return;
    apply(view);
    repo.update(view);
  }
  return {
    dispatched(identity: Identity, backend: string, accepted: boolean) {
      update(identity, (view) => {
        view.backend = backend;
        view.sectionId = repo.sectionId(identity.chatSessionId, identity.requestId);
        if (accepted) view.status = 'accepted';
      });
    },
    finish(row: ChatMessageRow) {
      update(row, (view) => {
        view.status = status(row);
        view.errorCode = row.errorCode ?? undefined;
        view.durationMs = Math.max(0, now().getTime() - Date.parse(view.at));
      });
    },
  };
}

/** The transport may already have launched a run. A diagnostic failure cannot invalidate its receipt. */
export function recordOutcome(logger: Logger, write: () => void) {
  try {
    write();
  } catch {
    logger.warn('could not update retained context inspection', {});
  }
}
