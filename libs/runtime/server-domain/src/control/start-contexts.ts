import type { SetupKind } from '@taube-bot/agents/contracts';
import { agentContainerName, type ContainerName } from '@taube-bot/platform/launcher-contracts';
import type { StartId, StartPhase } from '@taube-bot/runtime/contracts';
import type { AgentId } from '@taube-bot/shared/contracts';
import type { StartConfig } from './control-dependencies';

export type ReportedPhase = Exclude<StartPhase, 'waiting-for-slot' | 'creating'>;

/** One start of an agent's container while it runs (spec §2.2). */
export interface StartContext {
  readonly agentId: AgentId;
  readonly startId: StartId;
  readonly name: ContainerName;
  /** Settings read once when the start began. */
  readonly config: StartConfig;
  readonly memoryPerContainerMib: number;
  /** Aborted when the agent is deleted or its container stops meanwhile. */
  readonly signal: AbortSignal;
  /** Known once the launcher created or found the container. */
  containerId: string | undefined;
  changed?: boolean;
  /** The setup script that runs or ran last, to name the cause of a failed setup. */
  setupKind: SetupKind | undefined;
}

export interface StartContexts {
  begin(context: Omit<StartContext, 'name' | 'signal' | 'containerId' | 'setupKind'>): StartContext;
  get(agentId: AgentId): StartContext | undefined;
  end(context: StartContext): void;
  /** Aborts the agent's start, if one runs. */
  abort(agentId: AgentId): void;
}

/** The starts that run, at most one per agent: starts of one agent run under its mutex. */
export function createStartContexts(): StartContexts {
  const running = new Map<AgentId, { context: StartContext; controller: AbortController }>();
  return {
    begin(fields) {
      const controller = new AbortController();
      const context: StartContext = {
        ...fields,
        name: agentContainerName(fields.agentId),
        signal: controller.signal,
        containerId: undefined,
        setupKind: undefined,
      };
      running.set(fields.agentId, { context, controller });
      return context;
    },
    get: (agentId) => running.get(agentId)?.context,
    end(context) {
      if (running.get(context.agentId)?.context === context) running.delete(context.agentId);
    },
    abort: (agentId) => running.get(agentId)?.controller.abort(),
  };
}
