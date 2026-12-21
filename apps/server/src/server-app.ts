import type { AgentDeletionHook } from '@taube-bot/agents/server-domain';
import { AUDIT_API_PATH } from '@taube-bot/audit/server-api';
import { openAuditLog } from '@taube-bot/audit/server-domain';
import { requireSession } from '@taube-bot/auth/server-api';
import { createAuthDomain } from '@taube-bot/auth/server-domain';
import type { Database } from '@taube-bot/platform/db';
import type { LauncherClient } from '@taube-bot/platform/launcher-client';
import type { Clock, Logger, ServerConfig } from '@taube-bot/platform/server-kit';
import { openQueue } from '@taube-bot/queue/server-domain';
import type { AgentId } from '@taube-bot/shared/contracts';
import { AGENTS_PATH, startAgents } from './agents';
import { startAudit } from './audit';
import { createApp } from './app';
import { CHAT_PATH, startChat, type ChatStart } from './chat';
import type { ServerRuntime } from './runtime';
import { REALTIME_PATH, startRealtime } from './realtime';
import { createHostMemory } from './host-memory';
import { SETTINGS_API_PATH, startSettings } from './settings';
import { startVault, VAULT_API_PATH } from './vault';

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
  Pick<ChatStart, 'settings' | 'guard' | 'queue' | 'publish'> & {
    readonly dataDir: string;
    readonly vault: { onAgentDeleted: AgentDeletionHook };
  };

/**
 * The agents and the chat need each other: the agents ask whether a turn runs, the chat owns
 * the container control, and every deletion hook runs when an agent is deleted (spec §9.1).
 */
function startAgentsAndChat({ vault, launcher, ...rest }: AgentsAndChatStart) {
  const { db, dataDir, clock, logger, guard, queue } = rest;
  // The control answers once it exists; no turn runs before.
  const late: { runtime?: ServerRuntime } = {};
  const isTurnRunning = (id: AgentId) => late.runtime?.isTurnRunning(id) ?? false;
  const agents = startAgents({ db, dataDir, clock, logger, guard, isTurnRunning });
  const chat = startChat({ ...rest, launcher, agents: agents.service });
  late.runtime = chat.runtime;
  const hooks = { chat: chat.service, runtime: chat.runtime, queue, vault };
  for (const hook of agentDeletionHooks(hooks)) agents.service.onDelete(hook);
  return { agents, chat };
}

/**
 * Wires the domains into the app API. Every domain route sits behind the session check
 * (spec §11.4); only `/api/health` and the login under `/api/auth` stay open. The WebSocket
 * at `/ws` checks the session on upgrade and at every heartbeat (spec §11.5).
 */
export function startServerApp({ db, config, clock, logger, launcher }: ServerAppStart) {
  const { dataDir, secretsDir, publicOrigin, edgeSubnet, webDir } = config;
  const auth = createAuthDomain({ db, clock, publicOrigin, logger });
  auth.announceSetupToken();
  const guard = requireSession(auth.engine);
  const queue = openQueue({ db, clock });
  const audit = openAuditLog({ db, clock });
  const vault = startVault({ db, clock, logger, audit, secretsDir, guard });
  const realtime = startRealtime({ engine: auth.engine, clock, logger, publicOrigin });
  const settings = startSettings({
    db,
    clock,
    logger,
    guard,
    hub: realtime.hub,
    hostMemoryBytes: createHostMemory(launcher, logger),
  });
  const { agents, chat } = startAgentsAndChat({
    db,
    dataDir,
    launcher,
    settings: settings.service,
    clock,
    logger,
    guard,
    queue,
    vault,
    publish: realtime.hub.publish.bind(realtime.hub),
  });
  const routes = {
    [AGENTS_PATH]: agents.routes,
    [AUDIT_API_PATH]: startAudit({ audit, logger, guard }),
    [CHAT_PATH]: chat.routes,
    [SETTINGS_API_PATH]: settings.routes,
    [VAULT_API_PATH]: vault.routes,
    [REALTIME_PATH]: realtime.routes,
  };
  const web = webDir === undefined ? {} : { webDir };
  return createApp({ auth, clock, publicOrigin, edgeSubnet, routes, ...web });
}
