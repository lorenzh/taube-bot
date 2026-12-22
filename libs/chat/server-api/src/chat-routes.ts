import {
  AgentIdParam,
  ChatMessageId,
  ChatSessionId,
  ChatSessionQuery,
  RenameChatSession,
  ChatPageQuery,
  SendMessageInput,
  type ChatMessage,
  type ChatPage,
  type ChatState,
  RequestIdParam,
  type WaitingEntry,
} from '@taube-bot/chat/contracts';
import type { ChatService } from '@taube-bot/chat/server-domain';
import { QUEUE_ERROR } from '@taube-bot/queue/contracts';
import { AgentId, parseInput, SHARED_ERROR } from '@taube-bot/shared/contracts';
import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { errorResponse } from './error-status';
import { readBody } from './read-input';

/** Mount path of the chat routes in the app API. */
export const CHAT_API_PATH = '/api/chat';

const CREATED = 201;
const NO_CONTENT = 204;

/**
 * Largest request body of a message. The content itself is capped at 64 KiB of UTF-8 by the
 * queue; JSON escapes may make the body larger than that.
 */
export const SEND_BODY_MAX_BYTES = 512 * 1024;

export interface ChatRoutesOptions {
  readonly service: ChatService;
  /** Runs before every route; the server passes the session check here. */
  readonly guard: MiddlewareHandler;
}

/** Checked by `checkAgentId` in front of every route, so it parses. */
const agentOf = (c: Context) => AgentId.parse(c.req.param('agentId'));

/** A malformed agent ID in the path is a bad request, not a server error (spec §10.4). */
const checkAgentId: MiddlewareHandler = async (c, next) => {
  if (!AgentIdParam.safeParse(c.req.param('agentId')).success) {
    return errorResponse(c, SHARED_ERROR.invalidInput);
  }
  await next();
  return undefined;
};

const sendLimit = bodyLimit({
  maxSize: SEND_BODY_MAX_BYTES,
  onError: (c) => errorResponse(c, QUEUE_ERROR.contentTooLarge),
});

function historyRoutes(routes: Hono, service: ChatService) {
  routes.get('/:agentId/messages', (c) => {
    const query = parseInput(ChatPageQuery, c.req.query());
    if (!query.ok) return errorResponse(c, query.code);
    return c.json<ChatPage>(service.page(agentOf(c), query.value));
  });
  routes.get('/:agentId/messages/:id', (c) => {
    const id = parseInput(ChatMessageId, Number(c.req.param('id')));
    if (!id.ok) return errorResponse(c, id.code);
    const message = service.message(agentOf(c), id.value);
    return message.ok ? c.json<ChatMessage>(message.value) : errorResponse(c, message.code);
  });
}

function turnRoutes(routes: Hono, service: ChatService) {
  routes.post('/:agentId/messages', sendLimit, async (c) => {
    const input = await readBody(c, SendMessageInput);
    if (!input.ok) return errorResponse(c, input.code);
    const sent = service.send(agentOf(c), input.value);
    return sent.ok ? c.json<WaitingEntry>(sent.value, CREATED) : errorResponse(c, sent.code);
  });
  routes.delete('/:agentId/waiting/:requestId', (c) => {
    const requestId = RequestIdParam.safeParse(c.req.param('requestId'));
    if (!requestId.success) return errorResponse(c, SHARED_ERROR.invalidInput);
    const discarded = service.discard(agentOf(c), requestId.data);
    return discarded.ok ? c.body(null, NO_CONTENT) : errorResponse(c, discarded.code);
  });
  routes.post('/:agentId/stop', (c) => {
    const stopped = service.stop(agentOf(c));
    return stopped.ok ? c.body(null, NO_CONTENT) : errorResponse(c, stopped.code);
  });
  routes.post('/:agentId/retry', (c) => {
    const retried = service.retry(agentOf(c));
    return retried.ok ? c.body(null, NO_CONTENT) : errorResponse(c, retried.code);
  });
  routes.post('/:agentId/sessions', (c) => {
    const started = service.startNewSession(agentOf(c));
    return started.ok ? c.body(null, NO_CONTENT) : errorResponse(c, started.code);
  });
}

/** `/api/chat` (spec §9.4, §11.1): history, state, messages, "Stopp", "Neue Session", "Erneut versuchen". */
export function createChatRoutes({ service, guard }: ChatRoutesOptions): Hono {
  const routes = new Hono();
  routes.use(guard);
  routes.use('/:agentId', checkAgentId);
  routes.use('/:agentId/*', checkAgentId);
  routes.get('/:agentId', (c) => {
    const state = service.state(agentOf(c));
    return state.ok ? c.json<ChatState>(state.value) : errorResponse(c, state.code);
  });
  historyRoutes(routes, service);
  sessionRoutes(routes, service);
  turnRoutes(routes, service);
  return routes;
}
function sessionRoutes(routes: Hono, service: ChatService) {
  routes.get('/:agentId/sessions', (c) => {
    const query = parseInput(ChatSessionQuery, c.req.query());
    if (!query.ok) return errorResponse(c, query.code);
    return c.json(service.sessions(agentOf(c), query.value.offset));
  });
  routes.patch('/:agentId/sessions/:id', sendLimit, async (c) => {
    const id = parseInput(ChatSessionId, Number(c.req.param('id')));
    if (!id.ok) return errorResponse(c, id.code);
    const input = await readBody(c, RenameChatSession);
    if (!input.ok) return errorResponse(c, input.code);
    const result = service.renameSession(agentOf(c), id.value, input.value.title);
    return result.ok ? c.body(null, NO_CONTENT) : errorResponse(c, result.code);
  });
  routes.delete('/:agentId/sessions/:id', (c) => {
    const id = parseInput(ChatSessionId, Number(c.req.param('id')));
    if (!id.ok) return errorResponse(c, id.code);
    const result = service.deleteSession(
      agentOf(c),
      id.value,
      c.req.query('keepMemories') === 'true',
    );
    return result.ok ? c.body(null, NO_CONTENT) : errorResponse(c, result.code);
  });
}
