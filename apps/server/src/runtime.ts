import { readGlobalFiles } from '@taube-bot/agents/server-domain';
import type { StartedLogins } from './logins';
import type { AgentsService } from '@taube-bot/agents/server-domain';
import type { ChatRuntime } from '@taube-bot/chat/server-domain';
import type { Database } from '@taube-bot/platform/db';
import type { LauncherClient } from '@taube-bot/platform/launcher-client';
import type { Clock, Logger } from '@taube-bot/platform/server-kit';
import type { QueueService } from '@taube-bot/queue/server-domain';
import type { ContainerStatus } from '@taube-bot/runtime/contracts';
import {
  DEFAULT_MAX_SESSIONS,
  openContainerControl,
  type ContainerControl,
  type ForwardedEffect,
  type StartConfig,
} from '@taube-bot/runtime/server-domain';
import type { ServerSettingsService } from '@taube-bot/settings/server-domain';
import type { AgentId } from '@taube-bot/shared/contracts';
import { getSystemTimeZone } from '@taube-bot/shared/util';

/** The container control as the server uses it; a stub stands in without a launcher. */
export type ServerRuntime = ChatRuntime &
  Pick<
    ContainerControl,
    | 'isTurnRunning'
    | 'stopIdle'
    | 'stopState'
    | 'onAgentDeleted'
    | 'close'
    | 'reconcile'
    | 'verifyToken'
  >;

export interface RuntimeStart {
  readonly logins?: StartedLogins;
  readonly db: Database;
  readonly dataDir: string;
  /** `undefined` without the launcher secret (dev mode, e2e): no container starts. */
  readonly launcher: LauncherClient | undefined;
  readonly agents: AgentsService;
  readonly queue: QueueService;
  /** Idle time, `maxRunning` and memory come from here, and every change is re-evaluated. */
  readonly settings: Pick<ServerSettingsService, 'current' | 'onChange'>;
  readonly clock: Clock;
  readonly logger: Logger;
  /** The control to start; a spec swaps it for a fake. */
  readonly openControl?: typeof openContainerControl;
  /** Turn effects go to the chat (spec §2.1). */
  onEffect(agentId: AgentId, effect: ForwardedEffect): void;
  /** The chat shows the container's state live (spec §11.1). */
  onStatusChange(agentId: AgentId, status: ContainerStatus): void;
}

function startConfig(db: Database, logins?: StartedLogins): StartConfig {
  const files = readGlobalFiles(db);
  return {
    maxSessions: DEFAULT_MAX_SESSIONS,
    grokSessionMode: logins?.service.grokMode(),
    timeZone: getSystemTimeZone(),
    claudeToken: logins?.service.token(),
    globalInstructions: {
      globalInstruction: files.instruction,
      targets: logins?.service.targets() ?? [],
      profiles: [],
    },
    globalSetupScript: files.setupScript,
  };
}

/** Without a launcher every container stays stopped and queued turns wait. */
const stoppedRuntime: ServerRuntime = {
  status: () => ({ state: 'stopped' }),
  setupOutput: () => [],
  dispatch: () => undefined,
  isTurnRunning: () => false,
  stopState: () => undefined,
  stopIdle: async () => 'changed',
  onAgentDeleted: async () => undefined,
  close: () => undefined,
  reconcile: async () => undefined,
  // No container runs, so no token was ever issued.
  verifyToken: () => undefined,
};

/**
 * Starts the container control and listens to the launcher's events (spec §2.1). The control
 * reads the server settings at every use, and a saved change makes it re-evaluate at once: a
 * lowered idle time stops idle containers, a raised `maxRunning` lets waiting starts go.
 */
export function startRuntime({
  launcher,
  agents,
  settings,
  openControl = openContainerControl,
  ...rest
}: RuntimeStart): ServerRuntime {
  const { logger } = rest;
  // `main.ts` logged why there is no launcher; the chat state shows it to the user.
  if (launcher === undefined) return stoppedRuntime;
  const control = openControl({
    ...rest,
    launcher,
    findAgent: (agentId) => {
      const agent = agents.get(agentId);
      return agent.ok ? agent.value : undefined;
    },
    settings: settings.current,
    startConfig: () => startConfig(rest.db, rest.logins),
    async checkBackend(id, changed, signal) {
      const agent = agents.get(id);
      if (!agent.ok) return 'container';
      return rest.logins?.service.check(id, agent.value.backend, changed, signal);
    },
    onInitReport: (agentId, report) =>
      logger.info('container init report', { agentId, taubeVersion: report.taubeVersion }),
  });
  settings.onChange(() => control.reevaluate());
  control.listen();
  return control;
}
