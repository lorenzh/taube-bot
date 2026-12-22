import type { PushNotify } from '@taube-bot/push/server-domain';
import { Hono, type MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { getSystemTimeZone } from '@taube-bot/shared/util';
import { AgentIdParam } from '@taube-bot/chat/contracts';
import { RoutineCommand } from '@taube-bot/routines/contracts';
import { openRoutines } from '@taube-bot/routines/server-domain';
import type { AgentsService } from '@taube-bot/agents/server-domain';
import type { ChatService } from '@taube-bot/chat/server-domain';
import type { ServerRuntime } from './runtime';
import type { TurnEnds } from './turn-ends';
import type { ServerAppStart } from './server-app';

interface Options extends Pick<ServerAppStart, 'db' | 'clock' | 'logger'> {
  agents: AgentsService;
  notify: PushNotify;
  chat: ChatService;
  runtime: ServerRuntime;
  turns: TurnEnds;
  guard: MiddlewareHandler;
}
function routesFor(
  { agents, guard }: Options,
  command: ReturnType<typeof openRoutines>['command'],
) {
  const routes = new Hono();
  routes.use(guard);
  routes.post('/:agent', bodyLimit({ maxSize: 128 * 1024 }), async (c) => {
    c.header('Cache-Control', 'no-store');
    const agent = AgentIdParam.safeParse(c.req.param('agent'));
    const cmd = RoutineCommand.safeParse(await c.req.json().catch(() => null));
    if (!agent.success || !cmd.success) return c.body(null, 400);
    if (!agents.get(agent.data).ok) return c.body(null, 404);
    return c.json(command(agent.data, cmd.data));
  });
  return routes;
}
export function startRoutines(options: Options) {
  const { db, clock, agents, chat, runtime, turns } = options;
  const { queue } = turns;
  const service = openRoutines({
    db,
    clock,
    timezone: getSystemTimeZone(),
    enqueue(agentId, content) {
      const result = queue.enqueue({ agentId, content, kind: 'routine' });
      return result.ok ? result.value.requestId : undefined;
    },
    completed(request) {
      const status = queue.findByRequestId(request)?.status;
      if (status === 'waiting' || status === 'sent') return undefined;
      return chat.routineAnswer(request);
    },
    wake: (agent) => runtime.dispatch(agent, { type: 'entryQueued', kind: 'routine' }),
    failed: () => options.logger.error('routine scheduler failed, retrying', {}),
    notify: routineNotification(options),
  });
  agents.onDelete(service.onAgentDeleted);
  turns.onEnded(({ requestId }) => {
    const entry = queue.findByRequestId(requestId);
    if (!entry) return;
    const session = entry.feedbackSession ?? '';
    const feedback = session.startsWith('routine:');
    if (entry.kind !== 'routine' && !feedback) return;
    const root = feedback ? chat.routineRoot(Number(session.slice('routine:'.length))) : requestId;
    const answer = chat.routineAnswer(requestId);
    if (root) service.finish(root, answer.ok, answer.text, feedback);
  });

  return {
    start: service.start,
    routes: routesFor(options, service.command),
    command: service.command,
  };
}

function routineNotification(options: Options): Parameters<typeof openRoutines>[0]['notify'] {
  return (agentId, text, requestId) => {
    const agent = options.agents.get(agentId);
    if (agent.ok)
      options.notify({
        kind: 'routine',
        agentId,
        agentName: agent.value.name,
        text,
        ...(requestId ? { requestId } : {}),
      });
  };
}
