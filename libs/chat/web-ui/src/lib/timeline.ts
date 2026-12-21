import type { ChatMessage } from '@taube-bot/chat/contracts';
import type { FormatSettings } from '@taube-bot/shared/contracts';
import { formatDate, formatTime } from '@taube-bot/shared/util';

/** One row of the history: a day label, the divider of a new session, or a message. */
export type TimelineItem =
  | { readonly kind: 'day'; readonly key: string; readonly label: string }
  | { readonly kind: 'session'; readonly key: string }
  | {
      readonly kind: 'message';
      readonly key: string;
      readonly message: ChatMessage;
      readonly time: string;
    };

/**
 * Lays the messages out in order (spec §9.4, §11.1): a label where the day changes and a
 * divider where the chat session changes. The first message of the loaded page gets a day label
 * but no session divider, because what lies before it is not loaded.
 */
export function timelineOf(
  messages: readonly ChatMessage[],
  format: FormatSettings,
): TimelineItem[] {
  const items: TimelineItem[] = [];
  let day: string | null = null;
  let session: number | null = null;
  for (const message of messages) {
    const label = formatDate(message.createdAt, format);
    if (label !== day) items.push({ kind: 'day', key: `day-${message.id}`, label });
    if (session !== null && message.chatSessionId !== session) {
      items.push({ kind: 'session', key: `session-${message.id}` });
    }
    const time = formatTime(message.createdAt, format);
    items.push({ kind: 'message', key: `message-${message.id}`, message, time });
    [day, session] = [label, message.chatSessionId];
  }
  return items;
}
