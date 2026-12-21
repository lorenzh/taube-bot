import type { WorkingMode } from '@taube-bot/agents/contracts';
import type {
  GlobalInstructionsInput,
  InstructionFiles,
  SetupRunner,
  SetupRuns,
} from '@taube-bot/agents/server-domain';
import type { LauncherClient } from '@taube-bot/platform/launcher-client';
import type { Clock, Logger } from '@taube-bot/platform/server-kit';
import type { QueueService } from '@taube-bot/queue/server-domain';
import type {
  ContainerEffect,
  ContainerStatus,
  RuntimeSettings,
  StartFailureCause,
} from '@taube-bot/runtime/contracts';
import type { RuntimeRepository } from '@taube-bot/runtime/server-data';
import type { AgentId } from '@taube-bot/shared/contracts';
import type { InitReport } from './init-report';

/** What a start needs of an agent's record (spec §9.1, §9.2). */
export interface AgentForStart {
  readonly id: AgentId;
  readonly workingMode: WorkingMode;
  readonly instruction: string;
  /** `null`: the global idle time applies. */
  readonly idleMinutes: number | null;
}

/** Values of the server settings and logins that a start reads, fresh each time. */
export interface StartConfig {
  /** Taube sessions per container (spec §8.4). */
  readonly maxSessions: number;
  readonly grokSessionMode: string | undefined;
  /** Server time zone: `TZ` in the container and the system rules (spec §11.3). */
  readonly timeZone: string;
  /** `CLAUDE_CODE_OAUTH_TOKEN` of every agent container, once logged in (spec §3.2). */
  readonly claudeToken: string | undefined;
  /** Everything of `DATA/global/AGENTS.md` but the time zone (spec §9.3). */
  readonly globalInstructions: Omit<GlobalInstructionsInput, 'timeZone'>;
  /** `DATA/global/setup.sh` (spec §3.4). */
  readonly globalSetupScript: string;
}

/**
 * Effects the container control does not carry out itself: turns, sub-agents and pushes
 * belong to the chat, sub-agent and push domains, which register here.
 */
export type ForwardedEffect = Extract<
  ContainerEffect,
  { type: 'runNextTurn' | 'abortRunningTurn' | 'abortSubagents' | 'stopSubagent' | 'notifyPush' }
>;

export interface ControlPorts {
  findAgent(agentId: AgentId): AgentForStart | undefined;
  /** Idle time, `maxRunning` and memory per container (spec §2.1, §8.4). */
  settings(): RuntimeSettings;
  startConfig(): StartConfig;
  checkBackend?(
    agent: AgentId,
    changed: boolean,
    signal: AbortSignal,
  ): Promise<StartFailureCause | undefined>;
  /** Called in effect order; the control does not wait for a returned promise. */
  onEffect(agentId: AgentId, effect: ForwardedEffect): void;
  /** Called after every change of an agent's status, so the app can show it (spec §11.1). */
  onStatusChange?(agentId: AgentId, status: ContainerStatus): void;
  /** The start script's report: shared files for the audit (spec §3.3), Taube's version. */
  onInitReport(agentId: AgentId, report: InitReport): void;
}

export interface ControlDependencies extends ControlPorts {
  readonly launcher: LauncherClient;
  readonly clock: Clock;
  readonly logger: Logger;
  readonly queue: QueueService;
  readonly repository: RuntimeRepository;
  readonly instructionFiles: InstructionFiles;
  /** Setup runs on the given runner (`openSetupRuns`). */
  createSetupRuns(runner: SetupRunner): SetupRuns;
}
