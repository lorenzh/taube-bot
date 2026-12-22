import type { InstructionFiles } from './instructions/instruction-files';
import type { AgentRepository } from '@taube-bot/agents/server-data';
import type { Clock, Logger } from '@taube-bot/platform/server-kit';
import type { AgentId } from '@taube-bot/shared/contracts';
import type { AgentFolders } from './agent-folders';
import type { AgentSetupScripts } from './setup/agent-setup-scripts';

export interface AgentsDependencies {
  readonly repository: AgentRepository;
  readonly folders: AgentFolders;
  readonly setupScripts: AgentSetupScripts;
  readonly clock: Clock;
  readonly logger: Logger;
  readonly instructionFiles: InstructionFiles;
  /** Whether a turn of the main agent runs; the container state machine answers it (spec §2.1). */
  readonly isTurnRunning: (id: AgentId) => boolean;
  readonly prepareSkills?: (id: AgentId) => void;
  readonly startNewSession?: (id: AgentId) => void;
  readonly maxSessions?: number;
}

/**
 * Cleanup another part of the server does when an agent is deleted (spec §9.1): remove the
 * container, delete routines, revoke the token, withdraw vault assignments. Hooks run in the
 * order they were registered, before workspace and home move to the trash. A hook must be
 * idempotent: when any hook fails the agent stays, and a retry runs every hook again.
 */
export type AgentDeletionHook = (id: AgentId) => Promise<void> | void;
