import { CHAT_EVENT_TEXT_MAX_CHARS } from '@taube-bot/chat/contracts';
import type { AgentId, RequestId } from '@taube-bot/shared/contracts';
import type { ChatPublish } from '../chat-dependencies';
import type { AnswerChange } from './answer-state';
import { splitAtCodePoints } from './cut-text';

/** Sends a change of the live answer as `chat.delta` events; deltas are never stored (§9.4). */
export function publishChange(
  publish: ChatPublish,
  target: { readonly agentId: AgentId; readonly requestId: RequestId },
  change: AnswerChange,
): void {
  // Pieces that each fit one event; an empty reset still clears the text in the app.
  const parts = splitAtCodePoints(change.text, CHAT_EVENT_TEXT_MAX_CHARS);
  if (change.type === 'reset' && parts.length === 0) parts.push('');
  parts.forEach((append, index) =>
    publish('chat.delta', { ...target, append, reset: change.type === 'reset' && index === 0 }),
  );
}
