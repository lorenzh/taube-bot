import { AUDIT_API_PATH } from '@taube-bot/audit/server-api';
import { requireSession } from '@taube-bot/auth/server-api';
import type { AgentDeletionHook, AgentsService } from '@taube-bot/agents/server-domain';
import { createAuthDomain } from '@taube-bot/auth/server-domain';
import type { Database } from '@taube-bot/platform/db';
import type { LauncherClient } from '@taube-bot/platform/launcher-client';
import type { Clock, Logger, ServerConfig } from '@taube-bot/platform/server-kit';
import { openQueue } from '@taube-bot/queue/server-domain';
import type { AgentId } from '@taube-bot/shared/contracts';
import { AGENTS_PATH, startAgents } from './agents';
import { startAudit } from './audit';
import { createApp } from './app';
import { CHAT_PATH, startChat } from './chat';
import type { ServerRuntime } from './runtime';
import { REALTIME_PATH, startRealtime } from './realtime';

export interface ServerAppStart {
  /** A migrated database. */
  readonly db: Database;
  readonly config: Pick<ServerConfig, 'dataDir' | 'publicOrigin' | 'edgeSubnet' | 'webDir'>;
  readonly clock: Clock;
  readonly logger: Logger;
  /** `undefined` without the launcher secret: no agent container starts (dev mode, e2e). */
  readonly launcher?: LauncherClient;
}

type HookOf<Name extends string> = Record<Name, AgentDeletionHook>;

/**
 * The cleanup order of an agent's delete (spec §9.1). The chat first: it takes no message and
 * runs no turn from now on, so nothing restarts the container while the control removes it;
 * then the container, then the queue entries. The vault's hook, once wired, must stay last.
 */
export function registerDeletionHooks(
  agents: Pick<AgentsService, 'onDelete'>,
  hooks: {
    readonly chat: HookOf<'onAgentDeleted'>;
    readonly runtime: HookOf<'onAgentDeleted'>;
    readonly queue: HookOf<'onAgentDeleted'>;
  },
): void {
  agents.onDelete(hooks.chat.onAgentDeleted);
  agents.onDelete(hooks.runtime.onAgentDeleted);
  agents.onDelete(hooks.queue.onAgentDeleted);
}

/**
 * Wires the domains into the app API. Every domain route sits behind the session check
 * (spec §11.4); only `/api/health` and the login under `/api/auth` stay open. The WebSocket
 * at `/ws` checks the session on upgrade and at every heartbeat (spec §11.5).
 */
export function startServerApp({ db, config, clock, logger, launcher }: ServerAppStart) {
  const { dataDir, publicOrigin, edgeSubnet, webDir } = config;
  const auth = createAuthDomain({ db, clock, publicOrigin, logger });
  auth.announceSetupToken();
  const guard = requireSession(auth.engine);
  const queue = openQueue({ db, clock });
  const realtime = startRealtime({ engine: auth.engine, clock, logger, publicOrigin });
  // The control answers once it exists; no turn runs before.
  const late: { runtime?: ServerRuntime } = {};
  const isTurnRunning = (id: AgentId) => late.runtime?.isTurnRunning(id) ?? false;
  const agents = startAgents({ db, dataDir, clock, logger, guard, isTurnRunning });
  const publish = realtime.hub.publish.bind(realtime.hub);
  const chat = startChat({
    db,
    dataDir,
    launcher,
    clock,
    logger,
    guard,
    queue,
    publish,
    agents: agents.service,
  });
  late.runtime = chat.runtime;
  registerDeletionHooks(agents.service, { chat: chat.service, runtime: chat.runtime, queue });
  const routes = {
    [AGENTS_PATH]: agents.routes,
    [AUDIT_API_PATH]: startAudit({ db, clock, logger, guard }),
    [CHAT_PATH]: chat.routes,
    [REALTIME_PATH]: realtime.routes,
  };
  const web = webDir === undefined ? {} : { webDir };
  return createApp({ auth, clock, publicOrigin, edgeSubnet, routes, ...web });
}
