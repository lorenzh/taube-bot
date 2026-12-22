import {
  createInstructionFiles,
  readGlobalFiles,
  renderGlobalInstructions,
  type AgentsService,
} from '@taube-bot/agents/server-domain';
import { Backend, LoginCommand } from '@taube-bot/logins/contracts';
import { openLogins, type LoginService } from '@taube-bot/logins/server-domain';
import { containerTarget } from '@taube-bot/platform/launcher-contracts';
import type { ContainerStatus } from '@taube-bot/runtime/contracts';
import { VaultEntryId, type AgentId } from '@taube-bot/shared/contracts';
import { getSystemTimeZone } from '@taube-bot/shared/util';
import { loadVaultKey, type VaultCipher } from '@taube-bot/vault/server-domain';
import { Hono, type MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { ServerAppStart } from './server-app';
import type { ServerRuntime } from './runtime';

const LIMIT = 8192;
const BINDING = { entryId: VaultEntryId.parse('system:backend-login'), field: 'claude:oauth' };

export function loginCipher(cipher: VaultCipher) {
  return {
    seal: (token: string) => cipher.seal(token, BINDING),
    open(bytes: Buffer) {
      const result = cipher.open(bytes, BINDING);
      return result.ok ? result.value : undefined;
    },
  };
}

export function rotation(stop: (agent: AgentId) => void) {
  const pending = new Set<AgentId>();
  return {
    mark: (agent: AgentId) => pending.add(agent),
    status(agent: AgentId, status: ContainerStatus) {
      if (!pending.has(agent)) return;
      if (status.state === 'stopped' || status.state === 'error') pending.delete(agent);
      if (status.state !== 'ready' || status.subagents.length || status.vaultRuns) return;
      pending.delete(agent);
      stop(agent);
    },
  };
}

type Notice =
  | { kind: 'loginExpired'; agentId: AgentId; agentName: string; backend: Backend }
  | { kind: 'startFailed'; agentName: string; cause: 'session-mode-missing' };
interface Options extends Pick<ServerAppStart, 'clock' | 'db' | 'logger' | 'launcher'> {
  dataDir: string;
  secretsDir: string;
  guard: MiddlewareHandler;
  agents: AgentsService;
  runtime: () => ServerRuntime | undefined;
  // Supplied by the owner notification service when Web Push is enabled.
  notify?: (notice: Notice) => void;
}

function routesFor(service: LoginService, guard: MiddlewareHandler, recovery: Promise<void>) {
  const routes = new Hono();
  routes.use('*', guard);
  routes.use('*', async (c, next) => {
    c.header('Cache-Control', 'no-store');
    await next();
  });
  routes.get('/targets', (c) => c.json(service.targets()));
  routes.get('/', (c) => c.json(service.list()));
  routes.post('/', bodyLimit({ maxSize: LIMIT }), async (c) => {
    const parsed = LoginCommand.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.body(null, 400);
    await recovery;
    if (!(await service.command(parsed.data))) return c.body(null, 409);
    return c.json(service.list());
  });
  return routes;
}

/** Remove orphaned PTYs before accepting a new login. No agent container is touched. */
async function recover({ launcher, logger }: Options) {
  if (!launcher) return;
  const existing = await launcher.status();
  if (!existing.ok) return;
  for (const { name } of existing.value) {
    if (containerTarget(name).kind !== 'login') continue;
    const removed = await launcher.remove(name);
    if (!removed.ok) logger.warn('login cleanup failed', { name });
  }
}

function updateTargets(options: Options, service: LoginService) {
  const { dataDir, logger } = options;
  const rendered = renderGlobalInstructions({
    timeZone: getSystemTimeZone(),
    globalInstruction: readGlobalFiles(options.db).instruction,
    profiles: [],
    targets: service.targets(),
  });
  if (!rendered.ok) {
    logger.warn('login target list too large');
    return;
  }
  createInstructionFiles({ dataDir, logger }).writeGlobalInstructions(rendered.value);
}

export function startLogins(options: Options) {
  const { agents, runtime, db, clock, launcher, secretsDir, notify, guard } = options;
  const key = loadVaultKey(secretsDir);
  const pending = rotation((id) => runtime()?.dispatch(id, { type: 'idleTimeReached' }));
  const service: LoginService = openLogins({
    db,
    clock,
    launcher,
    cipher: key.ok ? loginCipher(key.value) : undefined,
    refresh(_backend, rotate) {
      updateTargets(options, service);
      const control = runtime();
      if (!rotate || !control) return;
      for (const { id } of agents.list()) {
        pending.mark(id);
        pending.status(id, control.status(id));
      }
    },
    warn: (backend) =>
      notify?.({ kind: 'startFailed', agentName: backend, cause: 'session-mode-missing' }),
  });
  return {
    service,
    routes: routesFor(service, guard, recover(options)),
    status: pending.status,
    answer(id: AgentId, kind: 'finished' | 'loginExpired') {
      const agent = agents.get(id);
      if (!agent.ok) return;
      const { name: agentName, backend } = agent.value;
      service.turn(backend, kind);
      if (kind === 'loginExpired') notify?.({ kind, agentId: id, agentName, backend });
    },
  };
}
export type StartedLogins = ReturnType<typeof startLogins>;
