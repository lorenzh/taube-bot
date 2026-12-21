import type { ChatContainer } from '@taube-bot/chat/contracts';
import { assertNever } from '@taube-bot/shared/util';

export type StatusTone = 'neutral' | 'warn' | 'good' | 'busy' | 'bad';

/** What the status line says: a key of `chat.status.*`, its sub-agent count and the cause of an error. */
export interface StatusView {
  readonly key: string;
  readonly tone: StatusTone;
  readonly count: number;
  /** Key of the cause text, `chat.cause.<cause>`; set for an error. */
  readonly causeKey: string | null;
}

const SETUP_PHASES = new Set(['setup-global', 'setup-agent']);

function view(key: string, tone: StatusTone, container: ChatContainer): StatusView {
  const causeKey = container.cause === null ? null : `chat.cause.${container.cause}`;
  return { key, tone, count: container.subagents, causeKey };
}

function working(container: ChatContainer): StatusView {
  const key = container.subagents > 0 ? 'chat.status.workingSubagents' : 'chat.status.working';
  return view(key, 'busy', container);
}

function ready(container: ChatContainer): StatusView {
  return container.subagents > 0
    ? view('chat.status.subagents', 'busy', container)
    : view('chat.status.ready', 'good', container);
}

/** The status of a container as the list and the chat header show it (spec §2.1, §11.1). */
export function statusOf(container: ChatContainer): StatusView {
  switch (container.state) {
    case 'stopped':
      return view('chat.status.stopped', 'neutral', container);
    case 'starting': {
      const setup = container.phase !== null && SETUP_PHASES.has(container.phase);
      return view(setup ? 'chat.status.setup' : 'chat.status.starting', 'warn', container);
    }
    case 'ready':
      return ready(container);
    case 'working':
      return working(container);
    case 'error':
      return view('chat.status.error', 'bad', container);
    default:
      return assertNever(container.state);
  }
}
