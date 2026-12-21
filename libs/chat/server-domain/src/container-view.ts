import type { ChatContainer } from '@taube-bot/chat/contracts';
import type { ContainerStatus } from '@taube-bot/runtime/contracts';
import { assertNever } from '@taube-bot/shared/util';

const NONE = { phase: null, cause: null, during: null, subagents: 0 } as const;

/** What the chat shows of a container status (spec §2.1); the app has no use for start IDs. */
export function toChatContainer(status: ContainerStatus): ChatContainer {
  switch (status.state) {
    case 'stopped':
      return { state: 'stopped', ...NONE };
    case 'starting':
      return { state: 'starting', ...NONE, phase: status.phase };
    case 'ready':
    case 'working':
      return { state: status.state, ...NONE, subagents: status.subagents.length };
    case 'error':
      return { state: 'error', ...NONE, cause: status.cause, during: status.during };
    default:
      return assertNever(status);
  }
}
