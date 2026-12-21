import type { Page } from '@playwright/test';

export interface ChatSocket {
  /** Sends a realtime event to the page, as the server would. */
  emit(type: string, payload: unknown): void;
  /** Resolves once the page has opened its socket. */
  connected(): Promise<void>;
}

/**
 * Plays the server's side of the realtime socket: the page connects to this fake, and the test
 * sends the events itself. It proves what the page does with an event, not that the server
 * produces it (a real turn needs the launcher and a Taube in a container).
 */
export async function mockChatSocket(page: Page): Promise<ChatSocket> {
  let socket: { send: (frame: string) => void } | undefined;
  let seq = 0;
  await page.routeWebSocket(/\/ws(\?|$)/, (ws) => {
    socket = ws;
    ws.send(JSON.stringify({ kind: 'hello', stream: crypto.randomUUID(), seq: 0 }));
  });
  return {
    emit(type, payload) {
      seq += 1;
      socket?.send(JSON.stringify({ kind: 'event', seq, type, payload }));
    },
    async connected() {
      while (socket === undefined) await new Promise((resolve) => setTimeout(resolve, 20));
    },
  };
}

/** A stored answer of an agent, as the `chat.message` event carries it. */
export function answerEvent(agentId: string, text: string) {
  return {
    message: {
      id: Math.floor(Math.random() * 1_000_000) + 10_000,
      agentId,
      chatSessionId: 1,
      role: 'agent',
      kind: 'message',
      requestId: `${agentId}-markdown`,
      text,
      status: 'complete',
      abortReason: null,
      errorCode: null,
      tools: [],
      omittedTools: 0,
      taubeSessionId: null,
      turnNumber: null,
      createdAt: new Date().toISOString(),
    },
    textOmitted: false,
    toolsOmitted: false,
  };
}
