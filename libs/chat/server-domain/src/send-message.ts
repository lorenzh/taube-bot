import { isPaused } from './chat-state';
import { CHAT_ERROR, type SendMessageInput, type WaitingEntry } from '@taube-bot/chat/contracts';
import { QUEUE_ERROR } from '@taube-bot/queue/contracts';
import type { ChangeStatusError, EnqueueError } from '@taube-bot/queue/server-domain';
import { err, ok, type AgentId, type RequestId, type Result } from '@taube-bot/shared/contracts';
import type { ChatSessionRow } from '@taube-bot/chat/server-data';
import type { ChatAgent, ChatDependencies } from './chat-dependencies';
import { toWaiting } from './to-chat-message';

export type SendError =
  | typeof CHAT_ERROR.agentNotFound
  | typeof CHAT_ERROR.agentDeleting
  | typeof CHAT_ERROR.messageNotFound
  | typeof CHAT_ERROR.sessionNotFound
  | typeof CHAT_ERROR.sessionUnavailable
  | EnqueueError;
export type DiscardError = ChangeStatusError;

function busy(deps: ChatDependencies, agentId: AgentId) {
  return (
    deps.queue.listSent().some((e) => e.agentId === agentId) ||
    deps.queue.waitingPage(agentId, 1).total > 0
  );
}

function paused(deps: ChatDependencies, agent: ChatAgent, session: ChatSessionRow | undefined) {
  return session !== undefined && !busy(deps, agent.id) && isPaused(deps, agent, session);
}

function selection(
  deps: ChatDependencies,
  agentId: AgentId,
  input: SendMessageInput,
): Result<number | null | undefined, SendError> {
  const agent = deps.findAgent(agentId);
  if (!agent) return err(CHAT_ERROR.agentNotFound);
  if (input.mode === 'new') return ok(null);
  const id = input.chatSessionId;
  const session =
    id === undefined ? deps.sessions.latestSession(agentId) : deps.sessions.session(agentId, id);
  if (id !== undefined) {
    if (!session) return err(CHAT_ERROR.sessionNotFound);
    if (session.routineRequestId !== null || session.backend !== agent.backend)
      return err(CHAT_ERROR.sessionUnavailable);
    if (input.explicitResume !== false) return ok(id);
  }
  if (paused(deps, agent, session)) return ok(null);
  return ok(id);
}

/**
 * Queues the user's message (spec §2.3) and tells the state machine, which starts the
 * container or runs the turn when the agent is free. "Neu beginnen" marks the message: its
 * own turn starts the new session, while messages that waited before it continue the old one.
 */
export function sendMessage(
  deps: ChatDependencies,
  agentId: AgentId,
  input: SendMessageInput,
): Result<WaitingEntry, SendError> {
  const target = selection(deps, agentId, input);
  if (!target.ok) return target;
  let { content } = input;
  const { replyTo } = input;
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
  const entry = deps.newSessionRequests.transaction(() => {
    const queued = deps.queue.enqueue({ agentId, kind: 'message', content });
    if (queued.ok && target.value !== undefined)
      deps.newSessionRequests.add(
        queued.value.requestId,
        agentId,
        queued.value.createdAt,
        target.value,
      );
    if (queued.ok && input.withoutMemory)
      deps.newSessionRequests.markPrivate(queued.value.requestId);
    return queued;
  });
  if (!entry.ok) return entry;
  const { requestId } = entry.value;

  deps.publish('chat.entry', { agentId, requestId, status: 'waiting' });
  deps.runtime.dispatch(agentId, { type: 'entryQueued', kind: 'message' });
  return ok({ ...toWaiting(entry.value), chatSessionId: target.value });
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
