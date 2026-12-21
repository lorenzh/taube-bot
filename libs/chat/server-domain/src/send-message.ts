import { CHAT_ERROR, type SendMessageInput, type WaitingEntry } from '@taube-bot/chat/contracts';
import { QUEUE_ERROR } from '@taube-bot/queue/contracts';
import type { ChangeStatusError, EnqueueError } from '@taube-bot/queue/server-domain';
import { err, ok, type AgentId, type RequestId, type Result } from '@taube-bot/shared/contracts';
import type { ChatDependencies } from './chat-dependencies';
import { toWaiting } from './to-chat-message';

export type SendError =
  | typeof CHAT_ERROR.agentNotFound
  | typeof CHAT_ERROR.agentDeleting
  | typeof CHAT_ERROR.messageNotFound
  | EnqueueError;
export type DiscardError = ChangeStatusError;

/**
 * Queues the user's message (spec §2.3) and tells the state machine, which starts the
 * container or runs the turn when the agent is free. "Neu beginnen" marks the message: its
 * own turn starts the new session, while messages that waited before it continue the old one.
 */
export function sendMessage(
  deps: ChatDependencies,
  agentId: AgentId,
  { content, mode, replyTo }: SendMessageInput,
): Result<WaitingEntry, SendError> {
  if (deps.findAgent(agentId) === undefined) return err(CHAT_ERROR.agentNotFound);
  if (replyTo) {
    const source = deps.messages.findOfRequest(replyTo, 'agent');
    if (source?.agentId !== agentId || source.kind !== 'routine')
      return err(CHAT_ERROR.messageNotFound);
    content =
      source.text
        .split(/\r?\n/)
        .map((line) => '> ' + line)
        .join('\n') +
      '\n\n' +
      content;
  }
  const entry = deps.queue.enqueue({ agentId, kind: 'message', content });
  if (!entry.ok) return entry;
  const { requestId, createdAt } = entry.value;
  if (mode === 'new') deps.newSessionRequests.add(requestId, agentId, createdAt);
  deps.publish('chat.entry', { agentId, requestId, status: 'waiting' });
  deps.runtime.dispatch(agentId, { type: 'entryQueued', kind: 'message' });
  return ok(toWaiting(entry.value));
}

/** Discards a waiting message of the agent; a message of another agent is not found. */
export function discardEntry(
  deps: ChatDependencies,
  agentId: AgentId,
  requestId: RequestId,
): Result<undefined, DiscardError> {
  if (deps.queue.findByRequestId(requestId)?.agentId !== agentId) {
    return err(QUEUE_ERROR.notFound);
  }
  const discarded = deps.queue.discard(requestId);
  if (!discarded.ok) return discarded;
  deps.newSessionRequests.remove(requestId);
  deps.publish('chat.entry', { agentId, requestId, status: 'discarded' });
  return ok(undefined);
}
