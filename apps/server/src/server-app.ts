import { AUDIT_API_PATH } from '@taube-bot/audit/server-api';
import { requireSession } from '@taube-bot/auth/server-api';
import { createAuthDomain } from '@taube-bot/auth/server-domain';
import type { Database } from '@taube-bot/platform/db';
import type { Clock, Logger, ServerConfig } from '@taube-bot/platform/server-kit';
import { openQueue } from '@taube-bot/queue/server-domain';
import { AGENTS_PATH, startAgents } from './agents';
import { startAudit } from './audit';
import { createApp } from './app';
import { REALTIME_PATH, startRealtime } from './realtime';

export interface ServerAppStart {
  /** A migrated database. */
  readonly db: Database;
  readonly config: Pick<ServerConfig, 'dataDir' | 'publicOrigin' | 'edgeSubnet' | 'webDir'>;
  readonly clock: Clock;
  readonly logger: Logger;
}

/**
 * Wires the domains into the app API. Every domain route sits behind the session check
 * (spec §11.4); only `/api/health` and the login under `/api/auth` stay open. The WebSocket
 * at `/ws` checks the session on upgrade and at every heartbeat (spec §11.5).
 */
export function startServerApp({ db, config, clock, logger }: ServerAppStart) {
  const { dataDir, publicOrigin, edgeSubnet, webDir } = config;
  const auth = createAuthDomain({ db, clock, publicOrigin, logger });
  auth.announceSetupToken();
  const guard = requireSession(auth.engine);
  const queue = openQueue({ db, clock });
  const deletionHooks = [queue.onAgentDeleted];
  const realtime = startRealtime({ engine: auth.engine, clock, logger, publicOrigin });
  const routes = {
    [AGENTS_PATH]: startAgents({ db, dataDir, clock, logger, guard, deletionHooks }),
    [AUDIT_API_PATH]: startAudit({ db, clock, logger, guard }),
    [REALTIME_PATH]: realtime.routes,
  };
  const web = webDir === undefined ? {} : { webDir };
  return createApp({ auth, clock, publicOrigin, edgeSubnet, routes, ...web });
}
