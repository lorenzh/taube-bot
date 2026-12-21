import { CHAT_EVENT_TEXT_MAX_CHARS, CHAT_ERROR, type ChatRole } from '@taube-bot/chat/contracts';
import type { ChatMessageRow, NewChatMessageRow } from '@taube-bot/chat/server-data';
import type { ChatDependencies } from '../chat-dependencies';
import { toChatMessage } from '../to-chat-message';
import type { ActiveTurn } from './active-turns';

/** Fields of a message that differ by role and outcome. */
export type MessageFields = Omit<
  NewChatMessageRow,
  'agentId' | 'requestId' | 'role' | 'createdAt' | 'tools' | 'omittedTools'
> &
  Partial<Pick<NewChatMessageRow, 'tools' | 'omittedTools'>>;

/** Sends a stored message; a text too long for one event is loaded by the app (§11.5). */
export function publishMessage(deps: ChatDependencies, row: ChatMessageRow): void {
  const message = toChatMessage(row);
  const textOmitted = message.text.length > CHAT_EVENT_TEXT_MAX_CHARS;
  deps.publish('chat.message', {
    message: textOmitted ? { ...message, text: '' } : message,
    textOmitted,
  });
}

/**
 * Stores the turn's message of the role once (spec §9.4): a second call, such as the same
 * end read again after a restart, returns the stored message and publishes nothing.
 */
export function recordMessage(
  deps: ChatDependencies,
  turn: ActiveTurn,
  { role, fields }: { role: ChatRole; fields: MessageFields },
): ChatMessageRow | undefined {
  const { agentId, requestId } = turn.entry;
  const inserted = deps.messages.insert({
    tools: [],
    omittedTools: 0,
    ...fields,
    agentId,
    requestId,
    role,
    createdAt: deps.clock.now().toISOString(),
  });
  if (inserted === undefined) return deps.messages.findOfRequest(requestId, role);
  publishMessage(deps, inserted);
  return inserted;
}

const NO_TURN = { abortReason: null, errorCode: null, taubeSessionId: null, turnNumber: null };

/** The entry's prompt as it shows in the chat: the user's message, a routine or a report. */
export function recordPrompt(deps: ChatDependencies, turn: ActiveTurn, chatSessionId: number) {
  const { kind, content } = turn.entry;
  const fields = { ...NO_TURN, chatSessionId, kind, text: content, status: 'complete' as const };
  recordMessage(deps, turn, { role: 'user', fields });
}

/** "Fortsetzen" failed; the turn runs in a new session with handover (spec §9.4). */
export function recordContinueFailed(
  deps: ChatDependencies,
  turn: ActiveTurn,
  chatSessionId: number,
) {
  const fields = {
    ...NO_TURN,
    chatSessionId,
    kind: null,
    text: '',
    status: 'complete' as const,
    errorCode: CHAT_ERROR.continueFailed,
  };
  recordMessage(deps, turn, { role: 'notice', fields });
}
