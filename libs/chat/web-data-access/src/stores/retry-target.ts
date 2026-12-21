import type { ChatMessage, ChatState } from '@taube-bot/chat/contracts';

/** A failed answer and the message that led to it. */
export interface RetryTarget {
  readonly failed: ChatMessage;
  readonly content: string;
}

/**
 * What "Erneut versuchen" can send again (spec §11.1): the newest answer failed, nothing runs
 * or waits since, and its prompt is in the loaded history. An older failure is history.
 */
export function retryTargetOf(
  messages: readonly ChatMessage[],
  chat: ChatState | null,
): RetryTarget | null {
  const failed = messages.at(-1);
  if (failed === undefined || chat === null) return null;
  if (failed.role !== 'agent' || failed.status !== 'failed') return null;
  if (chat.runningRequestId !== null || chat.waitingTotal > 0) return null;
  const prompt = messages
    .filter(({ role, requestId }) => role === 'user' && requestId === failed.requestId)
    .at(-1);
  return prompt === undefined ? null : { failed, content: prompt.text };
}
