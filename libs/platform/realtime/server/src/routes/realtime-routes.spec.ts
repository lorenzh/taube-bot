import { afterEach, describe, expect, it } from 'bun:test';
import { REALTIME_PATH } from '@taube-bot/platform/realtime/contracts';
import { createLogger, createManualClock } from '@taube-bot/platform/server-kit';
import { Hono } from 'hono';
import * as z from 'zod';
import { createRealtimeHub, DEFAULT_HUB_LIMITS, type HubLimits } from '../hub/realtime-hub';
import {
  BACKPRESSURE_LIMIT_BYTES,
  INBOUND_MESSAGE_LIMIT_BYTES,
  realtimeWebSocketHandler,
} from './websocket-handler';
import { createRealtimeRoutes } from './realtime-routes';

const PUBLIC_ORIGIN = 'https://bot.example.com';
const SESSION_COOKIE = 'session=synthetic-session';
const STREAM = '6f1c2d3e-4a5b-4c6d-8e7f-8091a2b3c4d5';
const EVENTS = { 'note.added': z.object({ title: z.string() }) };

let stopServer: (() => void) | undefined;

afterEach(() => stopServer?.());

function start(limits: Partial<HubLimits> = {}) {
  const clock = createManualClock(new Date('2026-03-01T10:00:00.000Z'));
  const logger = createLogger({ level: 'info', clock, write: () => undefined });
  const hub = createRealtimeHub({ events: EVENTS, clock, logger, limits, streamId: STREAM });
  const session = (headers: Headers) =>
    Promise.resolve(headers.get('cookie') === SESSION_COOKIE ? 'session-a' : null);
  const app = new Hono();
  app.route(REALTIME_PATH, createRealtimeRoutes({ hub, publicOrigin: PUBLIC_ORIGIN, session }));
  const server = Bun.serve({ port: 0, fetch: app.fetch, websocket: realtimeWebSocketHandler });
  stopServer = () => {
    hub.stop();
    void server.stop(true);
  };
  return {
    hub,
    url: `ws://localhost:${server.port}${REALTIME_PATH}`,
    http: `http://localhost:${server.port}${REALTIME_PATH}`,
  };
}

function open(url: string, headers: Record<string, string>) {
  const socket = new WebSocket(url, { headers } as unknown as string[]);
  const messages: unknown[] = [];
  socket.addEventListener('message', (event) => messages.push(JSON.parse(String(event.data))));
  const opened = new Promise<void>((resolve, reject) => {
    socket.addEventListener('open', () => resolve());
    socket.addEventListener('error', () => reject(new Error('upgrade refused')));
  });
  const closed = new Promise<number>((resolve) =>
    socket.addEventListener('close', (event) => resolve(event.code)),
  );
  return { socket, messages, opened, closed };
}

const until = async (check: () => boolean) => {
  while (!check()) await Bun.sleep(5);
};

const upgradeHeaders = (extra: Record<string, string>) => ({
  connection: 'Upgrade',
  upgrade: 'websocket',
  'sec-websocket-version': '13',
  'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==',
  ...extra,
});

describe('realtime routes', () => {
  it('§11.5: a signed-in client from the own origin receives events', async () => {
    const { hub, url } = start();
    const client = open(url, { origin: PUBLIC_ORIGIN, cookie: SESSION_COOKIE });
    await client.opened;
    await until(() => client.messages.length === 1);

    hub.publish('note.added', { title: 'Synthetic note' });
    await until(() => client.messages.length === 2);

    expect(client.messages).toEqual([
      { kind: 'hello', stream: STREAM, seq: 0 },
      { kind: 'event', seq: 1, type: 'note.added', payload: { title: 'Synthetic note' } },
    ]);
    client.socket.close();
  });

  it('§11.5: a reconnect with lastSeq catches up', async () => {
    const { hub, url } = start();
    hub.publish('note.added', { title: 'One' });
    hub.publish('note.added', { title: 'Two' });

    const client = open(`${url}?stream=${STREAM}&lastSeq=1`, {
      origin: PUBLIC_ORIGIN,
      cookie: SESSION_COOKIE,
    });
    await until(() => client.messages.length === 2);

    expect(client.messages[1]).toEqual({
      kind: 'event',
      seq: 2,
      type: 'note.added',
      payload: { title: 'Two' },
    });
    client.socket.close();
  });

  it('§11.5: refuses an upgrade from another origin', async () => {
    const { http } = start();

    const response = await fetch(http, {
      headers: upgradeHeaders({ origin: 'https://other.example.com', cookie: SESSION_COOKIE }),
    });

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ code: 'server-kit.origin-forbidden' });
  });

  it('§11.5: refuses an upgrade without a session', async () => {
    const { http } = start();

    const response = await fetch(http, { headers: upgradeHeaders({ origin: PUBLIC_ORIGIN }) });

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ code: 'realtime.unauthenticated' });
  });

  it('§11.5: refuses a malformed lastSeq', async () => {
    const { http } = start();

    const response = await fetch(`${http}?stream=${STREAM}&lastSeq=-1`, {
      headers: upgradeHeaders({ origin: PUBLIC_ORIGIN, cookie: SESSION_COOKIE }),
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ code: 'realtime.invalid-resume' });
  });

  it('§11.5: answers a plain request without an upgrade with 426', async () => {
    const { http } = start();

    const response = await fetch(http, {
      headers: { origin: PUBLIC_ORIGIN, cookie: SESSION_COOKIE },
    });

    expect(response.status).toBe(426);
  });

  it('§11.5: refuses an upgrade when the session has as many connections as allowed', async () => {
    const { url, http } = start({ connectionsPerSession: 1 });
    const first = open(url, { origin: PUBLIC_ORIGIN, cookie: SESSION_COOKIE });
    await first.opened;

    const response = await fetch(http, {
      headers: upgradeHeaders({ origin: PUBLIC_ORIGIN, cookie: SESSION_COOKIE }),
    });

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ code: 'realtime.too-many-connections' });
    first.socket.close();
  });

  it('§11.5: a closed connection frees its place', async () => {
    const { url } = start({ connectionsPerSession: 1 });
    const first = open(url, { origin: PUBLIC_ORIGIN, cookie: SESSION_COOKIE });
    await first.opened;
    first.socket.close();
    await first.closed;

    const second = open(url, { origin: PUBLIC_ORIGIN, cookie: SESSION_COOKIE });

    await second.opened;
    second.socket.close();
  });

  it('§11.5: closes a connection that sends a message over 1 KiB', async () => {
    const { url } = start();
    const client = open(url, { origin: PUBLIC_ORIGIN, cookie: SESSION_COOKIE });
    await client.opened;

    client.socket.send('x'.repeat(INBOUND_MESSAGE_LIMIT_BYTES + 1));

    expect(await client.closed).toBe(1009);
  });

  it('§11.5: a refused handshake frees its place', async () => {
    const { url, http } = start({ connectionsPerSession: 1 });

    const response = await fetch(http, {
      headers: { upgrade: 'websocket', origin: PUBLIC_ORIGIN, cookie: SESSION_COOKIE },
    });
    const client = open(url, { origin: PUBLIC_ORIGIN, cookie: SESSION_COOKIE });

    expect(response.status).toBe(426);
    await client.opened;
    client.socket.close();
  });

  it('§11.5: a catch-up larger than the backpressure limit resyncs instead of dropping the client', async () => {
    const { hub, url } = start();
    for (let seq = 1; seq <= 30; seq += 1) hub.publish('note.added', { title: 'x'.repeat(60_000) });

    const client = open(`${url}?stream=${STREAM}&lastSeq=0`, {
      origin: PUBLIC_ORIGIN,
      cookie: SESSION_COOKIE,
    });
    await until(() => client.messages.length === 1);
    hub.publish('note.added', { title: 'Live again' });
    await until(() => client.messages.length === 2);

    expect(client.messages).toEqual([
      { kind: 'resync', stream: STREAM, seq: 30 },
      { kind: 'event', seq: 31, type: 'note.added', payload: { title: 'Live again' } },
    ]);
    client.socket.close();
  });

  it('§11.5: the replay budget stays below the backpressure limit', () => {
    expect(DEFAULT_HUB_LIMITS.replayBytes).toBeLessThan(BACKPRESSURE_LIMIT_BYTES);
  });
});
