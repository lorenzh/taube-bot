import type { ChatMessage, ChatMessageId, ChatPage } from '@taube-bot/chat/contracts';

/** How the newest page joins the history the reader has loaded. */
export interface HistoryJoin {
  /** `true`: the page does not reach the loaded messages, so it replaces them. */
  readonly replace: boolean;
  /** The cursor of the history after the join. */
  readonly nextBefore: ChatMessageId | null;
}

/**
 * Joins the newest page to the loaded history after a resync (spec §11.1). Older pages the
 * reader already loaded stay, and so does the cursor behind them. When more than a page of
 * messages came since, the page does not overlap the loaded ones: a merge would leave a hole
 * the cursor skips, so the page replaces the history and its own cursor applies.
 */
export function joinNewestPage(
  loaded: readonly ChatMessage[],
  loadedNextBefore: ChatMessageId | null,
  page: ChatPage,
): HistoryJoin {
  const first = page.messages[0]?.id;
  const ids = loaded.map(({ id }) => id);
  if (first === undefined || ids.length === 0 || first > Math.max(...ids)) {
    return { replace: true, nextBefore: page.nextBefore };
  }
  // ID order is the order of the history, so the oldest loaded message tells how far back it goes.
  const nextBefore = Math.min(...ids) < first ? loadedNextBefore : page.nextBefore;
  return { replace: false, nextBefore };
}
