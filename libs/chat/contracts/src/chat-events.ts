import { QueueStatus } from '@taube-bot/queue/contracts';
import { AgentId, RequestId } from '@taube-bot/shared/contracts';
import * as z from 'zod';
import { CHAT_EVENT_TEXT_MAX_CHARS } from './chat.constants';
import { ChatContainer, ChatMessage, ChatSessionId } from './chat-message';

const EventText = z.string().max(CHAT_EVENT_TEXT_MAX_CHARS);

/**
 * Realtime events of the chat (spec §9.4, §11.5). Deltas are never stored: a client that
 * missed some reloads the history and waits for `chat.message`.
 */
export const CHAT_EVENTS = {
  /** A piece of the running answer; `reset` starts the text over (a full snapshot follows). */
  'chat.delta': z.object({
    agentId: AgentId,
    requestId: RequestId,
    append: EventText,
    reset: z.boolean(),
  }),
  /**
   * A stored message. A text over the event limit is left out, and the tool calls when the
   * event would still exceed the hub's 64 KiB; the app loads the message through the API.
   */
  'chat.message': z.object({
    message: ChatMessage.extend({ text: EventText }),
    textOmitted: z.boolean(),
    toolsOmitted: z.boolean(),
  }),
  'chat.turn': z.object({
    agentId: AgentId,
    requestId: RequestId,
    chatSessionId: ChatSessionId,
    state: z.enum(['running', 'ended']),
  }),
  /** The agent's container changed its state or phase (spec §2.1). */
  'chat.container': z.object({ agentId: AgentId, container: ChatContainer }),
  /** A queue entry of the chat changed: it waits, its turn was sent, or it was discarded. */
  'chat.entry': z.object({ agentId: AgentId, requestId: RequestId, status: QueueStatus }),
} as const;

export type ChatEvents = typeof CHAT_EVENTS;
export type ChatEventType = keyof ChatEvents;
export type ChatEventPayload<Type extends ChatEventType> = z.input<ChatEvents[Type]>;
