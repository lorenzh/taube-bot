import type { ChatMessage } from '@taube-bot/chat/contracts';
import type { FormatSettings } from '@taube-bot/shared/contracts';
import { formatDate, formatTime } from '@taube-bot/shared/util';

/** One row of the history: a day label, the divider of a new session, or a message. */
export type TimelineItem =
  | { readonly kind: 'day'; readonly key: string; readonly label: string }
  | {
      readonly kind: 'session';
      readonly message: ChatMessage;
      readonly time: string;
      readonly previous: number | null;
      readonly key: string;
    }
  | {
      readonly kind: 'message';
      readonly key: string;
      readonly message: ChatMessage;
      readonly time: string;
    };

/**
 * Lays the messages out in order (spec §9.4, §11.1): a label where the day changes and a
 * divider where the chat session changes. Persisted boundaries identify resumptions across page breaks.
 */
export function timelineOf(
  messages: readonly ChatMessage[],
  format: FormatSettings,
): TimelineItem[] {
  const items: TimelineItem[] = [];
  const last = new Map<number, number>();
  let day: string | null = null;
  let session: number | null = null;
  for (const message of messages) {
    const label = formatDate(message.createdAt, format);
    if (label !== day) items.push({ kind: 'day', key: `day-${message.id}`, label });
    const time = formatTime(message.createdAt, format);
    if (message.section || (session !== null && message.chatSessionId !== session)) {
      const previous =
        message.section?.previousMessageId ?? last.get(message.chatSessionId) ?? null;
      items.push({ kind: 'session', message, time, previous, key: `session-${message.id}` });
    }
    last.set(message.chatSessionId, message.id);
    items.push({ kind: 'message', key: `message-${message.id}`, message, time });
    [day, session] = [label, message.chatSessionId];
  }
  return items;
}
