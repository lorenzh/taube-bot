import { CHAT_TEXT_MAX_CHARS } from '@taube-bot/chat/contracts';
import type { ChatEventData } from '../realtime/chat-realtime';
import type { StreamedAnswer } from './chat-store.state';

type Delta = ChatEventData<'chat.delta'>;

/**
 * The answer after one delta (spec §9.4). `reset` or another request starts the text over.
 * The text never grows past what the server stores; the first delta that does not fit is
 * dropped and ends the stream of that answer: a later, shorter delta would put its piece
 * behind a hole, so nothing after the drop is taken and the saved message replaces the text.
 */
export function applyDelta(current: StreamedAnswer | null, delta: Delta): StreamedAnswer {
  const { requestId, append, reset } = delta;
  const same = current?.requestId === requestId;
  if (current !== null && same && current.truncated) return current;
  const base = same && !reset ? (current?.text ?? '') : '';
  if (base.length + append.length > CHAT_TEXT_MAX_CHARS) {
    return { requestId, text: base, truncated: true };
  }
  return { requestId, text: base + append, truncated: false };
}
