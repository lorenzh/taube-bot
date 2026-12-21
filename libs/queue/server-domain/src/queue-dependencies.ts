import type { Clock } from '@taube-bot/platform/server-kit';
import type { QueueRepository } from '@taube-bot/queue/server-data';

export interface QueueDependencies {
  readonly repository: QueueRepository;
  readonly clock: Clock;
}
