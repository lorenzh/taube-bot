import { upgradeWebSocket } from '@hono/bun';
import { readLiveActivity } from '@taube-bot/chat/server-domain';
import { hasAllowedOrigin } from '@taube-bot/platform/server-kit';
import { StartId } from '@taube-bot/runtime/contracts';
import { AgentId } from '@taube-bot/shared/contracts';
import type { AuthEnv } from '@taube-bot/auth/server-api';
import { Hono, type MiddlewareHandler, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import * as z from 'zod';
import type { AgentsService } from '@taube-bot/agents/server-domain';
import type { ServerRuntime } from '../runtime';
import type { ServerAppStart } from '../server-app';
import type { createLiveAuth } from '../live-auth';
import { workspaceFile } from './files';
import { liveSockets } from './sockets';
import { liveSettings, LiveSettings } from './settings';
import type { Mode } from './bridge';

import type { liveOutput } from './output';
interface Options extends ServerAppStart {
  output: ReturnType<typeof liveOutput>;
  runtime: ServerRuntime;
  agents: AgentsService;
  guard: MiddlewareHandler<AuthEnv>;
  access: ReturnType<typeof createLiveAuth>;
}
type Env = AuthEnv & { Variables: { liveAgent: AgentId } };
type Live = Options & {
  sockets: ReturnType<typeof liveSockets>;
  settings: ReturnType<typeof liveSettings>;
};
const tab = z.int().min(1).max(4);
function current(runtime: ServerRuntime, id: AgentId) {
  const status = runtime.status(id);
  return status.state === 'ready' || status.state === 'working' ? status.startId : null;
}
async function start(live: Live, id: AgentId, signal: AbortSignal) {
  if (!live.launcher) return false;
  live.runtime.dispatch(id, { type: 'liveRequested' });
  for (let i = 0; i < 600 && !signal.aborted; i++) {
    if (live.runtime.status(id).state !== 'starting') break;
    await Bun.sleep(100);
  }
  return current(live.runtime, id) !== null;
}
function selection(
  c: Context<Env>,
  settings: LiveSettings,
): { mode: Mode; tab: number } | undefined {
  if (c.req.path.endsWith('/terminal')) {
    const n = tab.safeParse(Number(c.req.query('tab')));
    return settings.terminal && n.success ? { mode: 'terminal', tab: n.data } : undefined;
  }
  if (!settings.desktop) return;
  const mode = c.req.query('mode');
  if (mode === 'view' || (mode === 'control' && settings.takeover)) return { mode, tab: 0 };
  return;
}
function upgrade(c: Context<Env>, live: Live) {
  const { config, launcher, runtime, sockets, access } = live;
  if (!hasAllowedOrigin(c.req.raw, config.publicOrigin)) return c.body(null, 403);
  if (c.req.header('upgrade')?.toLowerCase() !== 'websocket') return c.body(null, 426);
  const agent = c.var.liveAgent;
  const startId = current(runtime, agent);
  if (startId === null || !launcher) return c.body(null, 409);
  const settings = live.settings.get(agent);
  const selected = selection(c, settings);
  if (!selected) return c.body(null, 403);
  const session = c.var.authSession.sessionId;
  const headers = new Headers(c.req.raw.headers);
  const events = sockets.events({
    ...selected,
    agent,
    settings,
    launcher,
    session,
    fresh: () => current(runtime, agent) === startId && access.fresh(session),
    authorized: async () =>
      current(runtime, agent) === startId && (await access.authorized(headers)),
    touch: () => {
      if (current(runtime, agent) === startId) runtime.dispatch(agent, { type: 'liveRequested' });
    },
  });
  return upgradeWebSocket(c, events).catch(() => c.body(null, 426));
}
function guarded(routes: Hono<Env>, live: Live) {
  const { settings, access, runtime } = live;
  routes.use('*', live.guard);
  routes.use('/:id/*', async (c, next) => {
    const id = AgentId.safeParse(c.req.param('id'));
    if (!id.success || !live.agents.get(id.data).ok) return c.body(null, 404);
    c.set('liveAgent', id.data);
    c.header('Cache-Control', 'no-store');
    return next();
  });
  routes.get('/:id/status', async (c) => {
    const authorized = await access.authorized(c.req.raw.headers);
    const startId = current(runtime, c.var.liveAgent);
    return c.json({
      authorized,
      running: startId !== null,
      startId,
      stopState: runtime.stopState(c.var.liveAgent),
    });
  });
  routes.get('/:id/settings', (c) => c.json(settings.get(c.var.liveAgent)));
  routes.use('/:id/*', async (c, next) => {
    if (!(await access.authorized(c.req.raw.headers))) return c.body(null, 403);
    return next();
  });
  routes.put('/:id/settings', async (c) => {
    const parsed = LiveSettings.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.body(null, 400);
    settings.save(c.var.liveAgent, parsed.data);
    live.sockets.close(c.var.liveAgent);
    live.output.clear(c.var.liveAgent);
    return c.json(parsed.data);
  });
}
export function liveRoutes(options: Options) {
  const { db, config, agents, access } = options;
  const settings = liveSettings(db, config.dataDir),
    sockets = liveSockets();
  const live = { ...options, settings, sockets };
  for (const agent of agents.list()) settings.restore(agent.id);
  agents.onDelete((id) => {
    sockets.close(id);
    options.output.clear(id);
  });
  const routes = new Hono<Env>();
  routes.use('*', bodyLimit({ maxSize: 8192 }));
  guarded(routes, live);
  routes.post('/:id/stop', (c) => stop(live, c));
  routes.post('/:id/start', async (c) =>
    (await start(live, c.var.liveAgent, c.req.raw.signal))
      ? c.json({ running: true })
      : c.body(null, 409),
  );
  routes.get('/:id/activity', (c) => c.json(activity(live, c)));
  fileRoutes(routes, config.dataDir);
  routes.post('/:id/close', async (c) => {
    const input = z.strictObject({ tab }).safeParse(await c.req.json().catch(() => null));
    if (!input.success) return c.body(null, 400);
    sockets.close(c.var.liveAgent, c.var.authSession.sessionId, input.data.tab);
    return c.json({ closed: true });
  });
  routes.get('/:id/terminal', (c) => upgrade(c, live));
  routes.get('/:id/desktop', (c) => upgrade(c, live));
  return {
    '/api/live': new Hono().route('/', routes),
    '/api/live-auth': new Hono().route('/', access.routes),
  };
}

async function stop(live: Live, c: Context<Env>) {
  const input = z
    .strictObject({ startId: StartId })
    .safeParse(await c.req.json().catch(() => null));
  if (!input.success) return c.body(null, 400);
  const agent = c.var.liveAgent;
  if (!live.access.fresh(c.var.authSession.sessionId)) return c.body(null, 403);
  if (current(live.runtime, agent) !== input.data.startId) return c.json({ error: 'changed' }, 409);
  const outcome = live.runtime.stopIdle(agent, input.data.startId);
  // Admission moves the runtime to stopped synchronously. End only this
  // generation's bridges before a queued restart can attach another one.
  if (live.runtime.status(agent).state === 'stopped') {
    live.sockets.close(agent);
    live.output.clear(agent);
  }
  const result = await outcome;
  if (result === 'stopped') return c.body(null, 204);
  return c.json({ error: result }, result === 'failed' ? 503 : 409);
}

function activity(live: Live, c: Context<Env>) {
  const id = c.var.liveAgent;
  const state = readLiveActivity(id);
  if (c.req.query('watch') !== '1' || !live.settings.get(id).terminal) return state;
  return { ...state, liveOutput: live.output.watch(id) };
}

function fileRoutes(routes: Hono<Env>, dataDir: string) {
  for (const action of ['files', 'download']) {
    routes.get('/:id/' + action, (c) =>
      workspaceFile({
        dataDir,
        id: c.var.liveAgent,
        path: c.req.query('path') ?? '',
        download: action === 'download',
      }),
    );
  }
}
