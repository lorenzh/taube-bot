import { describe, expect, it } from 'bun:test';
import { CHAT_ERROR } from '@taube-bot/chat/contracts';
import type { ChatService } from '@taube-bot/chat/server-domain';
import { QUEUE_ERROR } from '@taube-bot/queue/contracts';
import { err, ok, RequestId, SHARED_ERROR } from '@taube-bot/shared/contracts';
import type { MiddlewareHandler } from 'hono';
import { createChatRoutes, SEND_BODY_MAX_BYTES } from './chat-routes';

const allowAll: MiddlewareHandler = (_c, next) => next();
const WAITING = {
  requestId: RequestId.parse('req-1'),
  kind: 'message' as const,
  content: 'Hi',
  createdAt: '2026-12-21T09:00:00.000Z',
};

/** A service that records calls and answers like the chat; each test changes what it needs. */
function routesWith(overrides: Partial<ChatService> = {}) {
  const calls: unknown[] = [];
  const service = {
    send: (agentId, input) => (calls.push({ agentId, input }), ok(WAITING)),
    stop: () => err(CHAT_ERROR.noTurnRunning),
    ...overrides,
  } as ChatService;
  return { routes: createChatRoutes({ service, guard: allowAll }), calls };
}

const post = (body: string) => ({
  method: 'POST',
  body,
  headers: { 'content-type': 'application/json' },
});

describe('chat routes', () => {
  it('§9.4: POST /:agentId/messages queues the message with the chosen mode', async () => {
    const { routes, calls } = routesWith();

    const response = await routes.request(
      '/research/messages',
      post('{"content":"Hi","mode":"new"}'),
    );

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual(WAITING);
    expect(calls).toEqual([{ agentId: 'research', input: { content: 'Hi', mode: 'new' } }]);
  });

  it('§10.4: refuses a body that does not match the schema', async () => {
    const { routes, calls } = routesWith();

    const response = await routes.request('/research/messages', post('{"content":""}'));

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ code: SHARED_ERROR.invalidInput });
    expect(calls).toEqual([]);
  });

  it('§2.3: refuses a body over the limit before reading it', async () => {
    const { routes, calls } = routesWith();
    const content = 'x'.repeat(SEND_BODY_MAX_BYTES);

    const response = await routes.request('/research/messages', post(JSON.stringify({ content })));

    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ code: QUEUE_ERROR.contentTooLarge });
    expect(calls).toEqual([]);
  });

  it('§2.3: "Stopp" without a running turn answers 409', async () => {
    const { routes } = routesWith();

    const response = await routes.request('/research/stop', { method: 'POST' });

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ code: CHAT_ERROR.noTurnRunning });
  });

  it('§10.4: a malformed agent ID in the path answers 400, not 500', async () => {
    const { routes, calls } = routesWith();

    const response = await routes.request('/Bad%20Id/messages', post('{"content":"Hi"}'));

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ code: SHARED_ERROR.invalidInput });
    expect(calls).toEqual([]);
  });

  it('§10.4: a malformed request ID in the path answers 400', async () => {
    const { routes } = routesWith({ discard: () => ok(undefined) });

    const response = await routes.request('/research/waiting/a%20b', { method: 'DELETE' });

    expect(response.status).toBe(400);
  });

  it('§10.4: refuses a message of only whitespace', async () => {
    const { routes, calls } = routesWith();

    const response = await routes.request('/research/messages', post('{"content":"  \\n "}'));

    expect(response.status).toBe(400);
    expect(calls).toEqual([]);
  });

  it('§9.1: a message to an agent whose delete began answers 409', async () => {
    const { routes } = routesWith({ send: () => err(CHAT_ERROR.agentDeleting) });

    const response = await routes.request('/research/messages', post('{"content":"Hi"}'));

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ code: CHAT_ERROR.agentDeleting });
  });

  it('§2.1: POST /:agentId/retry answers 204 and starts the container again', async () => {
    const calls: unknown[] = [];
    const { routes } = routesWith({ retry: (agentId) => (calls.push(agentId), ok(undefined)) });

    const response = await routes.request('/research/retry', { method: 'POST' });

    expect(response.status).toBe(204);
    expect(calls).toEqual(['research']);
  });

  it('§9.1: "Erneut versuchen" for an agent whose delete began answers 409', async () => {
    const { routes } = routesWith({ retry: () => err(CHAT_ERROR.agentDeleting) });

    const response = await routes.request('/research/retry', { method: 'POST' });

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ code: CHAT_ERROR.agentDeleting });
  });
});

it('validates session ids, mode and title before calling the service', async () => {
  const { routes } = routesWith();
  for (const title of ['  ', 'x'.repeat(101)]) {
    expect(
      (
        await routes.request('/research/sessions/1', {
          ...post(JSON.stringify({ title })),
          method: 'PATCH',
        })
      ).status,
    ).toBe(400);
  }
  expect(
    (
      await routes.request(
        '/research/messages',
        post(JSON.stringify({ content: 'Hi', mode: 'new', chatSessionId: 1 })),
      )
    ).status,
  ).toBe(400);
  expect((await routes.request('/research/sessions/0', { method: 'DELETE' })).status).toBe(400);
});
