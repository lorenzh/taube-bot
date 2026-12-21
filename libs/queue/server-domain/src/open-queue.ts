import type { Database } from '@taube-bot/platform/db';
import type { Clock } from '@taube-bot/platform/server-kit';
import { createQueueRepository } from '@taube-bot/queue/server-data';
import { createQueueService, type QueueService } from './queue-service';

export interface QueueSetup {
  readonly db: Database;
  readonly clock: Clock;
}

/** The queue service on the server's database. */
export function openQueue({ db, clock }: QueueSetup): QueueService {
  return createQueueService({ repository: createQueueRepository(db), clock });
}
