import type { Agent } from '@taube-bot/agents/contracts';
import type { ChatMessageId, ChatState } from '@taube-bot/chat/contracts';
import type { AgentId, RequestId } from '@taube-bot/shared/contracts';

/** The answer that is still coming in: the text of the deltas so far (spec §9.4, step 3). */
export interface StreamedAnswer {
  readonly requestId: RequestId;
  readonly text: string;
  /** A delta did not fit: the text has a hole and stays as it is until the saved message. */
  readonly truncated: boolean;
}

export type ChatPhase = 'idle' | 'loading' | 'ready' | 'failed';

/** The chat of the agent that is open (spec §11.1); the messages are entities beside it. */
export interface ChatStoreState {
  readonly agentId: AgentId | null;
  readonly agent: Agent | null;
  readonly phase: ChatPhase;
  /** Error code of a failed load, for `errors.<code>`. */
  readonly failure: string | null;
  /** What the server says of the chat now: pause, running turn, waiting messages, container. */
  readonly chat: ChatState | null;
  /** Loads the page before the oldest message; `null` when the history starts there. */
  readonly nextBefore: ChatMessageId | null;
  readonly loadingOlder: boolean;
  readonly answer: StreamedAnswer | null;
  /** Error code of the last failed action (send, stop, discard, retry). */
  readonly actionFailure: string | null;
  /** A message is on its way to the server. */
  readonly sending: boolean;
  /** The failed answer whose prompt "Erneut versuchen" already sent again. */
  readonly retriedRequestId: RequestId | null;
}

export const INITIAL_CHAT_STATE: ChatStoreState = {
  agentId: null,
  agent: null,
  phase: 'idle',
  failure: null,
  chat: null,
  nextBefore: null,
  loadingOlder: false,
  answer: null,
  actionFailure: null,
  sending: false,
  retriedRequestId: null,
};
