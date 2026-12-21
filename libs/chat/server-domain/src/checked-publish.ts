import type { Logger } from '@taube-bot/platform/server-kit';
import type { ChatPublish } from './chat-dependencies';

/**
 * The hub drops an event that is invalid or too large and says so in its result. The chat
 * goes on without it (the app reloads the history), but the drop is logged, never silent.
 */
export function checkedPublish(publish: ChatPublish, logger: Logger): ChatPublish {
  return (type, payload) => {
    const published = publish(type, payload);
    if (!published.ok) logger.warn('a chat event was dropped', { type, code: published.code });
    return published;
  };
}
