import {
  createChatMessageRepository,
  createChatSessionRepository,
  createNewSessionRequests,
} from '@taube-bot/chat/server-data';
import type { Database } from '@taube-bot/platform/db';
import type { Clock, Logger } from '@taube-bot/platform/server-kit';
import type { QueueService } from '@taube-bot/queue/server-domain';
import { RequestId } from '@taube-bot/shared/contracts';
import { randomUUID } from 'node:crypto';
import type { ChatPorts, ChatRuntime, ChatTaube } from './chat-dependencies';
import { createChatService, type ChatService } from './chat-service';

export interface ChatSetup extends ChatPorts {
  readonly db: Database;
  readonly queue: QueueService;
  readonly runtime: ChatRuntime;
  readonly taube: ChatTaube;
  readonly clock: Clock;
  readonly logger: Logger;
}

/** The chat on the server's database. */
export function openChat({ db, ...rest }: ChatSetup): ChatService {
  return createChatService({
    ...rest,
    sessions: createChatSessionRepository(db),
    messages: createChatMessageRepository(db),
    newSessionRequests: createNewSessionRequests(db),
    newRequestId: () => RequestId.parse(randomUUID()),
  });
}
