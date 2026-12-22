import { recordOutcome } from '../context/outcomes';
import { CHAT_EVENT_TEXT_MAX_CHARS, type ChatRole } from '@taube-bot/chat/contracts';
import type { ChatMessageRow, NewChatMessageRow } from '@taube-bot/chat/server-data';
import { MAX_EVENT_MESSAGE_BYTES } from '@taube-bot/platform/realtime/contracts';
import type { ChatDependencies } from '../chat-dependencies';
import { timelineMessage, type SectionLookup } from '../to-chat-message';
import type { ActiveTurn } from './active-turns';

/** Fields of a message that differ by role and outcome. */
export type MessageFields = Omit<
  NewChatMessageRow,
  'agentId' | 'requestId' | 'role' | 'createdAt' | 'tools' | 'omittedTools'
> &
  Partial<Pick<NewChatMessageRow, 'tools' | 'omittedTools'>>;

/** Room for the frame around the payload: `kind`, `seq` and `type` (spec §11.5). */
const FRAME_BYTES = 256;

const fitsOneEvent = (payload: unknown) =>
  Buffer.byteLength(JSON.stringify(payload)) + FRAME_BYTES <= MAX_EVENT_MESSAGE_BYTES;

/**
 * Sends a stored message. A text too long for one event is left out, and the tool calls too
 * when the event would still pass the hub's 64 KiB (escaped titles); the app loads the
 * message through the API then (§11.5).
 */
export function publishMessage(
  deps: Pick<ChatDependencies, 'publish'> & SectionLookup,
  row: ChatMessageRow,
): void {
  const message = timelineMessage(deps, row);
  const textOmitted = message.text.length > CHAT_EVENT_TEXT_MAX_CHARS;
  const payload = {
    message: textOmitted ? { ...message, text: '' } : message,
    textOmitted,
    toolsOmitted: false,
  };
  deps.publish(
    'chat.message',
    fitsOneEvent(payload)
      ? payload
      : { ...payload, message: { ...payload.message, tools: [] }, toolsOmitted: true },
  );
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
  if (role === 'agent' && fields.kind === 'message')
    recordOutcome(deps.logger, () => deps.context?.outcome.finish(inserted));
  if (role === 'agent' && fields.kind === 'message' && fields.status === 'complete') {
    const agent = deps.findAgent(agentId);
    if (agent) deps.context?.schedule(agentId, fields.chatSessionId, deps.idleMinutesOf(agent));
  }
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

/** A line of the server in the chat, such as a failed continue or a refused stop (§9.4). */
export function recordNotice(deps: ChatDependencies, turn: ActiveTurn, errorCode: string) {
  const chatSessionId = turn.chatSessionId ?? deps.sessions.latestSession(turn.agentId)?.id;
  if (chatSessionId === undefined) return;
  const fields = {
    ...NO_TURN,
    chatSessionId,
    kind: null,
    text: '',
    status: 'complete' as const,
    errorCode,
  };
  recordMessage(deps, turn, { role: 'notice', fields });
}

/** Server-generated system lines are distinct from queue entries and cannot start turns. */
export function systemLine(
  deps: ChatDependencies,
  agentId: ChatMessageRow['agentId'],
  text: string,
) {
  const agent = deps.findAgent(agentId);
  if (!agent) throw Error('Missing chat for system line');
  const createdAt = deps.clock.now().toISOString();
  const session =
    deps.sessions.latestSession(agentId) ??
    deps.sessions.insertSession({ agentId, backend: agent.backend, startedAt: createdAt });
  const row = deps.messages.insert({
    ...NO_TURN,
    agentId,
    chatSessionId: session.id,
    role: 'notice',
    kind: null,
    requestId: deps.newRequestId(),
    text,
    status: 'complete',
    tools: [],
    omittedTools: 0,
    createdAt,
  });
  if (!row) throw Error('Cannot save system line');
  publishMessage(deps, row);
}
