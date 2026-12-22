import { liveOutput } from './live/output';
import { createLiveAuth } from './live-auth';
import { liveRoutes } from './live/routes';
import { startProposals } from './proposals';
import { TAUBE_AGENT_ID } from '@taube-bot/agents/contracts';
import { startRoutines } from './routines';
import { backupRoutes } from './backup';
import { createPush } from '@taube-bot/push/server-domain';
import { createPushRoutes } from '@taube-bot/push/server-api';
import { PUSH_PATH } from '@taube-bot/push/contracts';
import { searchRoutes } from './search';
import type { AgentDeletionHook } from '@taube-bot/agents/server-domain';
import type { AuditLog } from '@taube-bot/audit/server-domain';
import { AUDIT_API_PATH } from '@taube-bot/audit/server-api';
import { openAuditLog } from '@taube-bot/audit/server-domain';
import { requireSession } from '@taube-bot/auth/server-api';
import { createAuthDomain } from '@taube-bot/auth/server-domain';
import type { Database } from '@taube-bot/platform/db';
import type { LauncherClient } from '@taube-bot/platform/launcher-client';
import type { Clock, Logger, ServerConfig } from '@taube-bot/platform/server-kit';
import { openQueue } from '@taube-bot/queue/server-domain';
import { AgentId } from '@taube-bot/shared/contracts';

import { startLogins, type StartedLogins } from './logins';
import { startAgentApi } from './agent-api';
import { AGENTS_PATH, startAgents } from './agents';
import { startAudit } from './audit';
import { createApp } from './app';
import { routesFor } from './subagents';
import { CHAT_PATH, startChat, type ChatStart } from './chat';
import type { ServerRuntime } from './runtime';
import { REALTIME_PATH, startRealtime } from './realtime';
import { createHostMemory } from './host-memory';
import { SETTINGS_API_PATH, startSettings } from './settings';
import { observeTurnEnds, type TurnEnds } from './turn-ends';
import { startVault, VAULT_API_PATH, type StartedVault } from './vault';

type DeletionHookSources = Record<
  'chat' | 'runtime' | 'queue' | 'vault',
  { onAgentDeleted: AgentDeletionHook }
>;

/**
 * The hooks that run when an agent is deleted, in order (spec §9.1). The chat first: it takes
 * no message and runs no turn from now on, so nothing restarts the container while the
 * container control removes it; then the queue entries. The vault's hook runs last: after it
 * nothing is awaited before the agent's record goes, so no agent request can slip in and get
 * a new assignment.
 */
export function agentDeletionHooks({
  chat,
  runtime,
  queue,
  vault,
}: DeletionHookSources): AgentDeletionHook[] {
  return [chat.onAgentDeleted, runtime.onAgentDeleted, queue.onAgentDeleted, vault.onAgentDeleted];
}

export interface ServerAppStart {
  /** A migrated database. */
  readonly db: Database;
  readonly config: Pick<
    ServerConfig,
    'dataDir' | 'secretsDir' | 'publicOrigin' | 'edgeSubnet' | 'webDir'
  >;
  readonly clock: Clock;
  readonly logger: Logger;
  /** `undefined` without the launcher secret: no agent container starts (dev mode, e2e). */
  readonly launcher?: LauncherClient;
}

type AgentsAndChatStart = Pick<ChatStart, 'db' | 'clock' | 'logger' | 'launcher'> &
  Pick<ChatStart, 'settings' | 'guard' | 'publish' | 'notify'> & {
    readonly secretsDir: string;
    readonly dataDir: string;
    readonly vault: StartedVault;
    readonly audit: AuditLog;
    /** The queue of every domain, which tells the agent API when a turn ends. */
    readonly turns: TurnEnds;
    readonly output: ReturnType<typeof liveOutput>;
  };

/**
 * The agents and the chat need each other: the agents ask whether a turn runs, the chat owns
 * the container control, and every deletion hook runs when an agent is deleted (spec §9.1).
 * The agent API needs both, and the container control for its tokens (spec §8.2).
 */
function startAgentsAndChat(start: AgentsAndChatStart) {
  const { vault, audit, turns, launcher, ...rest } = start;
  const { db, dataDir, clock, logger, guard } = rest;
  const { queue } = turns;
  // The control answers once it exists; no turn runs before.
  const late: { runtime?: ServerRuntime } = {};
  const isTurnRunning = (id: AgentId) => late.runtime?.isTurnRunning(id) ?? false;
  const startNewSession = (id: AgentId) => chat.service.startNewSession(id);
  const targets = () => logins.service.targets();
  const context = { db, clock, logger, guard };
  const agents = startAgents({
    ...context,
    dataDir,
    isTurnRunning,
    startNewSession,
    targets,
  });
  const logins: StartedLogins = startLogins({
    ...context,
    notify: rest.notify,
    dataDir,
    secretsDir: rest.secretsDir,
    agents: agents.service,
    runtime: () => late.runtime,
    ...(launcher ? { launcher } : {}),
  });
  const { proposals, routes: proposalRoutes } = startProposals({
    ...context,
    notify: rest.notify,
    audit,
    agents: agents.service,
    notice: (line) => chat.service.systemLine(AgentId.parse(TAUBE_AGENT_ID), line),
  });
  const chatOptions = { ...rest, queue, launcher, agents: agents.service, logins };
  const chat = startChat({ ...chatOptions, proposalReport: proposals.report });
  late.runtime = chat.runtime;
  const hooks = { chat: chat.service, runtime: chat.runtime, queue, vault };
  for (const hook of agentDeletionHooks(hooks)) agents.service.onDelete(hook);
  const { agentApi, routines } = startCommands(start, agents, chat, proposals.submit);
  return { agents, chat, agentApi, logins, proposalRoutes, routines };
}

function startCommands(
  { vault, audit, turns, launcher, db, clock, logger, guard, notify, output }: AgentsAndChatStart,
  agents: ReturnType<typeof startAgents>,
  chat: ReturnType<typeof startChat>,
  submitProposal: Parameters<typeof startAgentApi>[0]['submitProposal'],
) {
  const { queue } = turns;
  const routines = startRoutines({
    notify,
    logger,
    db,
    clock,
    guard,
    agents: agents.service,
    chat: chat.service,
    runtime: chat.runtime,
    turns,
  });
  void chat.ready.then(routines.start);
  const agentApi = startAgentApi({
    routines: routines.command,
    notify,
    agents: agents.service,
    chat: chat.service,
    submitProposal,
    memory: chat.context.tool,
    skills: agents.skills.tool,
    live: (id, event) => chat.runtime.isTurnRunning(id) && output.receive(id, event),
    subagents: chat.subagents.summary,
    queue,
    runtime: chat.runtime,
    vault,
    audit,
    launcher,
    turns,
    clock,
    logger,
  });
  return { agentApi, routines };
}

function startServices({ db, config, clock, logger, launcher }: ServerAppStart) {
  const { secretsDir, publicOrigin } = config;
  const auth = createAuthDomain({ db, clock, publicOrigin, logger });
  auth.announceSetupToken();
  const guard = requireSession(auth.engine);
  const turns = observeTurnEnds(openQueue({ db, clock }), logger);
  const audit = openAuditLog({ db, clock });
  const vault = startVault({ db, clock, logger, audit, secretsDir, guard });
  const realtime = startRealtime({ engine: auth.engine, clock, logger, publicOrigin });
  const common = { db, clock, logger, guard };
  const settings = startSettings({
    ...common,
    hub: realtime.hub,
    hostMemoryBytes: createHostMemory(launcher, logger),
  });
  const push = createPush({
    db,
    subject: publicOrigin,
    onFailure: () => logger.warn('push delivery failed', {}),
  });
  return {
    auth,
    turns,
    audit,
    vault,
    realtime,
    settings,
    push,
    guard,
    output: liveOutput(),
    access: createLiveAuth(auth, guard, clock),
  };
}

/**
 * Wires the domains into the app API and the agent API. Every route of the app API sits
 * behind the session check (spec §11.4); only `/api/health` and the login under `/api/auth`
 * stay open. The WebSocket at `/ws` checks the session on upgrade and at every heartbeat
 * (spec §11.5). Every route of the agent API checks the container token (spec §8.2).
 */
export function startServerApp(start: ServerAppStart) {
  const services = startServices(start);
  return assemble(start, services);
}

function assemble(start: ServerAppStart, services: ReturnType<typeof startServices>) {
  const { db, config, clock, logger } = start;
  const { publicOrigin, edgeSubnet, webDir } = config;
  const { auth, audit, vault, realtime, settings, push, guard, access, output } = services;

  const { shared, agents, chat, agentApi, logins, proposalRoutes, routines } = connect(
    start,
    services,
  );
  const web = webDir === undefined ? {} : { webDir };
  const routes = {
    ...liveRoutes({
      ...start,
      guard,
      access,
      output,
      agents: agents.service,
      runtime: chat.runtime,
    }),
    '/api/proposals': proposalRoutes,
    '/api/logins': logins.routes,
    '/api/backup': backupRoutes({
      ...shared,
      notify: () => push.notify({ kind: 'backupFailed' }),
    }),
    [PUSH_PATH]: createPushRoutes(push, guard),
    '/api/search': searchRoutes(db, guard),
    [AGENTS_PATH]: agents.routes,
    '/api/skills': agents.skillRoutes,
    [AUDIT_API_PATH]: startAudit({ audit, logger, guard, hasSubagent: chat.subagents.has }),
    [CHAT_PATH]: chat.routes,
    ...chat.extraRoutes,
    '/api/routines': routines.routes,
    '/api/subagents': routesFor(chat.subagents, guard),
    [SETTINGS_API_PATH]: settings.routes,
    [VAULT_API_PATH]: vault.routes,
    [REALTIME_PATH]: realtime.routes,
  };
  return {
    notify: push.notify,
    app: createApp({ auth, clock, publicOrigin, edgeSubnet, routes, ...web }),
    agentApi,
  };
}

function connect(start: ServerAppStart, services: ReturnType<typeof startServices>) {
  const { db, config, clock, logger, launcher } = start;
  const { dataDir, secretsDir } = config;
  const { turns, audit, vault, realtime, settings, push, guard, output } = services;
  const shared = { db, dataDir, secretsDir, launcher, clock, logger, guard, turns, vault, audit };
  const started = startAgentsAndChat({
    ...shared,
    output,
    notify: push.notify,
    settings: settings.service,
    publish: realtime.hub.publish.bind(realtime.hub),
  });
  return { ...started, shared };
}
