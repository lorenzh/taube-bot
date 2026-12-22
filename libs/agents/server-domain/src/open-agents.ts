import { createInstructionFiles } from './instructions/instruction-files';
import { createAgentRepository } from '@taube-bot/agents/server-data';
import type { Database } from '@taube-bot/platform/db';
import type { Clock, Logger } from '@taube-bot/platform/server-kit';
import type { AgentId } from '@taube-bot/shared/contracts';
import { createAgentFolders } from './agent-folders';
import { createAgentSetupScripts } from './setup/agent-setup-scripts';
import { createAgentsService, type AgentsService } from './agents-service';

export interface AgentsSetup {
  readonly db: Database;
  /** `DATA` (spec §3.1): workspaces, homes and trash live below it. */
  readonly dataDir: string;
  readonly clock: Clock;
  readonly logger: Logger;
  readonly prepareSkills?: (id: AgentId) => void;
  readonly startNewSession?: (id: AgentId) => void;
  readonly maxSessions?: number;
  readonly isTurnRunning: (id: AgentId) => boolean;
}

/** The agents service on the server's database and `DATA` folder. */
export function openAgents({ db, dataDir, ...ports }: AgentsSetup): AgentsService {
  const service = createAgentsService({
    instructionFiles: createInstructionFiles({ dataDir, logger: ports.logger }),
    repository: createAgentRepository(db),
    folders: createAgentFolders(dataDir),
    setupScripts: createAgentSetupScripts(dataDir),
    ...ports,
  });
  // Persist the settings and close the old chat session together, including inside proposals.
  return { ...service, update: db.$client.transaction(service.update) };
}
