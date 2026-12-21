// Helpers of the specs in this library; not exported from the index.
import { ChatMessage, type ChatContainer } from '@taube-bot/chat/contracts';
import { DEFAULT_FORMAT_PREFERENCES, type FormatSettings } from '@taube-bot/shared/contracts';

/** Fixed format settings, so a spec reads the same on every machine. */
export const FORMAT: FormatSettings = {
  ...DEFAULT_FORMAT_PREFERENCES,
  language: 'de',
  displayTimeZone: 'Europe/Berlin',
  serverTimeZone: 'Europe/Berlin',
};

export const STOPPED: ChatContainer = {
  state: 'stopped',
  phase: null,
  cause: null,
  during: null,
  subagents: 0,
};

/** A message as the server sends it, with synthetic text. */
export function message(id: number, changes: Record<string, unknown> = {}): ChatMessage {
  return ChatMessage.parse({
    id,
    agentId: 'writer',
    chatSessionId: 1,
    role: 'agent',
    kind: 'message',
    requestId: `req-${id}`,
    text: `Synthetic text ${id}`,
    status: 'complete',
    abortReason: null,
    errorCode: null,
    tools: [],
    omittedTools: 0,
    taubeSessionId: null,
    turnNumber: null,
    createdAt: '2026-03-01T10:00:00.000Z',
    ...changes,
  });
}

/** Elements of a rendered component by their `data-testid`. */
export function byTestId(root: HTMLElement, id: string): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)];
}
