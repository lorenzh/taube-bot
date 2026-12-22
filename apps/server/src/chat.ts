import { readGlobalFiles, type Proposals } from '@taube-bot/agents/server-domain';
import type { StartedLogins } from './logins';
import { observers } from './subagents';
import type { PushNotify } from '@taube-bot/push/server-domain';
import { agentNotifications } from './push';
import type { Subagents } from '@taube-bot/subagents/server-domain';
import type { AgentsService } from '@taube-bot/agents/server-domain';
import {
  CHAT_API_PATH,
  createContextRoutes,
  createMemoryRoutes,
  createChatRoutes,
} from '@taube-bot/chat/server-api';
import {
  openContext,
  type ContextService,
  openChat,
  type ChatPublish,
  type ChatService,
} from '@taube-bot/chat/server-domain';
import type { Database } from '@taube-bot/platform/db';
import type { LauncherClient } from '@taube-bot/platform/launcher-client';
import type { Clock, Logger } from '@taube-bot/platform/server-kit';
import { createTaubeClient } from '@taube-bot/platform/taube';
import type { QueueService } from '@taube-bot/queue/server-domain';
import { resolveIdleMinutes } from '@taube-bot/runtime/server-domain';
import type { Hono, MiddlewareHandler } from 'hono';
import type { ServerSettingsService } from '@taube-bot/settings/server-domain';
import { startRuntime, type ServerRuntime } from './runtime';

export const CHAT_PATH = CHAT_API_PATH;

export interface ChatStart {
  readonly proposalReport?: Proposals['report'];
  readonly logins: StartedLogins;
  readonly notify: PushNotify;
  readonly db: Database;
  readonly dataDir: string;
  readonly launcher: LauncherClient | undefined;
  readonly agents: AgentsService;
  readonly queue: QueueService;
  /** The server settings: the idle time of an agent without its own comes from here. */
  readonly settings: ServerSettingsService;
  readonly clock: Clock;
  readonly logger: Logger;
  readonly guard: MiddlewareHandler;
  /** Sends chat events over the WebSocket hub. */
  readonly publish: ChatPublish;
}

export interface StartedChat {
  readonly context: ContextService;
  readonly extraRoutes: Record<string, Hono>;
  readonly ready: Promise<void>;
  readonly service: ChatService;
  readonly subagents: Subagents;
  readonly runtime: ServerRuntime;
  readonly routes: Hono;
}

/** A launcher that refuses every call; the stopped runtime never lets a turn reach it. */
const noLauncher = {
  exec: () => {
    throw new Error('launcher secret missing');
  },
};

/**
 * Wires the chat and the container control. They need each other: the chat sends turn
 * events to the control, the control's effects `runNextTurn` and `abortRunningTurn` run
 * turns of the chat (spec §2.1, §9.4).
 */
export function startChat({ launcher, agents, guard, publish, ...rest }: ChatStart): StartedChat {
  const { db, queue, clock, logger } = rest;
  // Set right after the chat exists; the chat calls it only once a message comes.
  const late: { runtime?: ServerRuntime; subs?: Subagents } = {};
  const taube = createTaubeClient(launcher ?? noLauncher);
  const context = setupContext({ db, clock, agents }, () => service);
  const service: ChatService = chatService(
    { ...rest, launcher, agents, publish, guard },
    late,
    taube,
    context,
  );
  const monitor = observers({
    db,
    clock,
    queue,
    logger,
    taube,
    runtime: () => late.runtime,
    chat: service,
  });
  late.subs = monitor.service;
  const runtime = control({ ...rest, launcher, agents }, service, monitor);
  late.runtime = runtime;
  // The restart reconcile (spec §2.4): the containers first, then the chat's sent turns.
  const ready = service.reconcile(runtime.reconcile()).then(() => {
    for (const { id } of agents.list()) {
      monitor.status(id, runtime.status(id));
      monitor.restore(id);
    }
  });
  agents.onDelete((id) => monitor.service.disconnect(id));
  return {
    service,
    ready,
    subagents: monitor.service,
    runtime,
    context,
    extraRoutes: memoryRoutes(context, guard),
    routes: createChatRoutes({ service, guard }),
  };
}

function setupContext(
  { db, clock, agents }: Pick<ChatStart, 'db' | 'clock' | 'agents'>,
  service: () => ChatService,
) {
  const context = openContext({
    db,
    now: () => clock.now(),
    instructions: (id) => {
      const agent = agents.get(id);
      if (!agent.ok) return;
      return {
        agent: agent.value.instruction,
        global: readGlobalFiles(db).instruction,
        backend: agent.value.backend,
      };
    },
    running: (id) => {
      const state = service().state(id);
      return state.ok ? state.value : undefined;
    },
  });
  const timer = setInterval(() => {
    void context.process().catch(() => clearInterval(timer));
  }, 1000);
  timer.unref();
  return context;
}
function chatService(
  start: ChatStart,
  late: { runtime?: ServerRuntime; subs?: Subagents },
  taube: ReturnType<typeof createTaubeClient>,
  context: ContextService,
) {
  const { db, queue, clock, logger, publish, settings } = start;
  const { agents, launcher, proposalReport, logins, notify } = start;
  return openChat({
    context,
    db,
    queue,
    clock,
    logger,
    publish,
    taube,
    proposalReport: (agent) => proposalReport?.(agent),
    onSessionDelete: (agent, session) => late.subs?.deleteSession(agent, session) ?? false,
    subagentHeader: (agent, since, session) => late.subs?.header(agent, since, session),
    runtime: {
      status: (agentId) => late.runtime?.status(agentId) ?? { state: 'stopped' },
      setupOutput: (agentId) => late.runtime?.setupOutput(agentId) ?? [],
      dispatch: (agentId, event) => late.runtime?.dispatch(agentId, event),
    },
    findAgent: (agentId) => {
      const agent = agents.get(agentId);
      return agent.ok ? agent.value : undefined;
    },
    idleMinutesOf: (agent) => resolveIdleMinutes(agent.idleMinutes, settings.current().idleMinutes),
    grokSessionMode: logins.service.grokMode,
    modeMissing: logins.service.modeMissing,
    onAnswer(id, kind, requestId) {
      logins.answer(id, kind === 'routineFinished' ? 'finished' : kind);
      if (kind === 'finished') agentNotifications(agents, notify)(id, kind, undefined, requestId);
    },
    containersAvailable: () => launcher !== undefined,
  });
}

function control(
  { launcher, agents, ...rest }: Omit<ChatStart, 'publish' | 'guard'>,
  service: ChatService,
  monitor: ReturnType<typeof observers>,
) {
  const push = agentNotifications(agents, rest.notify);
  return startRuntime({
    ...rest,
    launcher,
    agents,
    onStatusChange: (agentId, status) => {
      service.onContainerStatus(agentId, status);
      monitor.status(agentId, status);
      rest.logins.status(agentId, status);
    },
    onEffect: (agentId, effect) => {
      if (effect.type === 'runNextTurn' || effect.type === 'abortRunningTurn') {
        service.onRuntimeEffect(agentId, effect);
      } else if (effect.type === 'abortSubagents') {
        monitor.service.disconnect(agentId);
      } else if (effect.type === 'stopSubagent') {
        void monitor.service.stop(agentId, effect.subagent);
      } else {
        push(agentId, 'startFailed', effect.cause);
      }
    },
  });
}

function memoryRoutes(store: ContextService, guard: MiddlewareHandler) {
  return {
    '/api/context': createContextRoutes({ store, guard }),
    '/api/memories': createMemoryRoutes({ store: store.store, guard }),
  };
}
