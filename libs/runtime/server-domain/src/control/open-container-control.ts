import { createInstructionFiles, openSetupRuns } from '@taube-bot/agents/server-domain';
import type { Database } from '@taube-bot/platform/db';
import type { LauncherClient } from '@taube-bot/platform/launcher-client';
import type { Clock, Logger } from '@taube-bot/platform/server-kit';
import type { QueueService } from '@taube-bot/queue/server-domain';
import { createRuntimeRepository } from '@taube-bot/runtime/server-data';
import { createContainerControl, type ContainerControl } from './container-control';
import type { ControlPorts } from './control-dependencies';

export interface ContainerControlSetup extends ControlPorts {
  readonly db: Database;
  /** `DATA` (spec §3.1). */
  readonly dataDir: string;
  readonly launcher: LauncherClient;
  readonly queue: QueueService;
  readonly clock: Clock;
  readonly logger: Logger;
}

/** The container control on the server's database and `DATA` folder. */
export function openContainerControl({
  db,
  dataDir,
  ...rest
}: ContainerControlSetup): ContainerControl {
  const { clock, logger } = rest;
  return createContainerControl({
    ...rest,
    repository: createRuntimeRepository(db),
    instructionFiles: createInstructionFiles({ dataDir, logger }),
    createSetupRuns: (runner) => openSetupRuns({ db, dataDir, runner, clock, logger }),
  });
}
