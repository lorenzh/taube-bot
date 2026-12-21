import { CHAT_TEXT_MAX_CHARS } from '@taube-bot/chat/contracts';
import type { ChatEventData } from '../realtime/chat-realtime';
import type { StreamedAnswer } from './chat-store.state';

type Delta = ChatEventData<'chat.delta'>;

/**
 * The answer after one delta (spec §9.4). `reset` or another request starts the text over;
 * the text never grows past what the server stores, the saved message replaces it anyway.
 */
export function applyDelta(current: StreamedAnswer | null, delta: Delta): StreamedAnswer {
  const { requestId, append, reset } = delta;
  const base = reset || current?.requestId !== requestId ? '' : (current?.text ?? '');
  const text = base.length + append.length > CHAT_TEXT_MAX_CHARS ? base : base + append;
  return { requestId, text };
}
