import { describe, expect, it } from 'bun:test';
import {
  HEARTBEAT_INTERVAL_MS,
  MAX_EVENT_MESSAGE_BYTES,
  REALTIME_CLOSE,
} from '@taube-bot/platform/realtime/contracts';
import * as z from 'zod';
import {
  createRealtimeClient,
  RECONNECT_DELAYS_MS,
  SESSION_CHECK_AFTER_FAILURES,
  SILENCE_LIMIT_MS,
} from './realtime-client';
import type { RealtimeSocket } from './realtime-client';
import { createFakeTimers } from './testing/fake-timers';

const URL = 'wss://bot.example.com/ws';
const STREAM = '6f1c2d3e-4a5b-4c6d-8e7f-8091a2b3c4d5';
const EVENTS = { 'note.added': z.object({ title: z.string() }) };

class FakeSocket implements RealtimeSocket {
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  closedByClient = false;

  constructor(readonly url: string) {}

  close(): void {
    this.closedByClient = true;
    this.serverCloses(1000);
  }

  receive(message: unknown): void {
    const data = typeof message === 'string' ? message : JSON.stringify(message);
    this.onmessage?.(new MessageEvent('message', { data }));
  }

  serverCloses(code: number): void {
    this.onclose?.(new CloseEvent('close', { code }));
  }
}

function setup() {
  const session = { signedIn: true, checks: 0 };
  const sockets: FakeSocket[] = [];
  const timers = createFakeTimers();
  const events: unknown[] = [];
  const logs: { message: string; fields: object }[] = [];
  const statuses: string[] = [];
  let resyncs = 0;
  const client = createRealtimeClient({
    url: URL,
    events: EVENTS,
    onEvent: (event) => events.push(event),
    onResync: () => (resyncs += 1),
    onStatus: (status) => statuses.push(status),
    createSocket: (url) => {
      const socket = new FakeSocket(url);
      sockets.push(socket);
      return socket;
    },
    timers,
    isSignedIn: () => {
      session.checks += 1;
      return Promise.resolve(session.signedIn);
    },
    log: (message, fields) => logs.push({ message, fields }),
  });
  const latest = () => {
    const socket = sockets.at(-1);
    if (socket === undefined) throw new Error('no socket yet');
    return socket;
  };
  return {
    client,
    sockets,
    latest,
    timers,
    events,
    logs,
    statuses,
    session,
    resyncs: () => resyncs,
  };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const note = (seq: number, title: string) => ({
  kind: 'event',
  seq,
  type: 'note.added',
  payload: { title },
});

describe('realtime client', () => {
  it('§11.5: hands checked events on', () => {
    const { client, latest, events } = setup();
    client.start();
    latest().receive({ kind: 'hello', stream: STREAM, seq: 0 });

    latest().receive(note(1, 'Synthetic note'));

    expect(events).toEqual([{ seq: 1, type: 'note.added', payload: { title: 'Synthetic note' } }]);
  });

  it('§10.4: drops and logs an event with a wrong schema instead of handing it on', () => {
    const { client, latest, events, logs } = setup();
    client.start();
    latest().receive({ kind: 'hello', stream: STREAM, seq: 0 });

    latest().receive({ kind: 'event', seq: 1, type: 'note.added', payload: { title: 7 } });

    expect(events).toEqual([]);
    expect(logs).toEqual([
      { message: 'realtime event dropped', fields: { type: 'note.added', seq: 1 } },
    ]);
  });

  it('§10.4: drops and logs a message that is not a server message', () => {
    const { client, latest, events, logs } = setup();
    client.start();

    latest().receive('not json');

    expect(events).toEqual([]);
    expect(logs).toHaveLength(1);
  });

  it('§11.5: reconnects with backoff and resumes after lastSeq', () => {
    const { client, sockets, latest, timers } = setup();
    client.start();
    latest().receive({ kind: 'hello', stream: STREAM, seq: 4 });
    latest().receive(note(5, 'Five'));

    latest().serverCloses(1006);
    timers.advance((RECONNECT_DELAYS_MS[0] ?? 0) - 1);
    expect(sockets).toHaveLength(1);
    timers.advance(1);

    expect(latest().url).toBe(`${URL}?stream=${STREAM}&lastSeq=5`);
  });

  it('§11.5: waits longer after each failed attempt, up to the last delay', async () => {
    const { client, sockets, latest, timers } = setup();
    client.start();

    for (const delay of [...RECONNECT_DELAYS_MS, RECONNECT_DELAYS_MS.at(-1) ?? 0]) {
      const before = sockets.length;
      latest().serverCloses(1006);
      await settle();
      timers.advance(delay - 1);
      expect(sockets).toHaveLength(before);
      timers.advance(1);
      expect(sockets).toHaveLength(before + 1);
    }
  });

  it('§11.5: a resync asks the app to reload and continues from the new seq', () => {
    const { client, latest, events, resyncs } = setup();
    client.start();
    latest().receive({ kind: 'resync', stream: STREAM, seq: 40 });

    latest().receive(note(41, 'After resync'));

    expect(resyncs()).toBe(1);
    expect(events).toEqual([{ seq: 41, type: 'note.added', payload: { title: 'After resync' } }]);
  });

  it('§11.5: reconnects when no heartbeat arrives', () => {
    const { client, sockets, latest, timers } = setup();
    client.start();
    latest().receive({ kind: 'hello', stream: STREAM, seq: 0 });

    timers.advance(2 * HEARTBEAT_INTERVAL_MS);

    expect(sockets[0]?.closedByClient).toBe(true);
    timers.advance(RECONNECT_DELAYS_MS[0] ?? 0);
    expect(sockets).toHaveLength(2);
  });

  it('§11.5: stays closed after the server ended the session', () => {
    const { client, sockets, latest, timers, statuses } = setup();
    client.start();
    latest().receive({ kind: 'hello', stream: STREAM, seq: 0 });

    latest().serverCloses(REALTIME_CLOSE.sessionEnded);
    timers.advance(10 * HEARTBEAT_INTERVAL_MS);

    expect(sockets).toHaveLength(1);
    expect(statuses.at(-1)).toBe('signed-out');
  });

  it('§11.5: a gap in seq reconnects and resumes after the last event it got', () => {
    const { client, sockets, latest, timers, events, logs } = setup();
    client.start();
    latest().receive({ kind: 'hello', stream: STREAM, seq: 0 });
    latest().receive(note(1, 'One'));

    latest().receive(note(3, 'Three'));
    timers.advance(RECONNECT_DELAYS_MS[0] ?? 0);

    expect(events).toEqual([{ seq: 1, type: 'note.added', payload: { title: 'One' } }]);
    expect(sockets[0]?.closedByClient).toBe(true);
    expect(latest().url).toBe(`${URL}?stream=${STREAM}&lastSeq=1`);
    expect(logs).toContainEqual({
      message: 'realtime events missing',
      fields: { lastSeq: 1, seq: 3 },
    });
  });

  it('§11.5: drops a message larger than the server ever sends without parsing it', () => {
    const { client, latest, events, logs } = setup();
    client.start();
    latest().receive({ kind: 'hello', stream: STREAM, seq: 0 });

    latest().receive(note(1, 'x'.repeat(MAX_EVENT_MESSAGE_BYTES)));

    expect(events).toEqual([]);
    expect(logs).toEqual([{ message: 'realtime message dropped', fields: {} }]);
  });

  it('§11.5: stops as signed out when the session is gone after failed connects', async () => {
    const { client, sockets, latest, timers, statuses, session } = setup();
    session.signedIn = false;
    client.start();

    for (let failure = 1; failure <= SESSION_CHECK_AFTER_FAILURES; failure += 1) {
      latest().serverCloses(1006);
      await settle();
      timers.advance(30_000);
    }

    expect(session.checks).toBe(1);
    expect(sockets).toHaveLength(SESSION_CHECK_AFTER_FAILURES);
    expect(statuses.at(-1)).toBe('signed-out');
  });

  it('§11.5: keeps retrying when the session still exists after failed connects', async () => {
    const { client, sockets, latest, timers, session } = setup();
    client.start();

    for (let failure = 1; failure <= SESSION_CHECK_AFTER_FAILURES; failure += 1) {
      latest().serverCloses(1006);
      await settle();
      timers.advance(30_000);
    }

    expect(session.checks).toBe(1);
    expect(sockets).toHaveLength(SESSION_CHECK_AFTER_FAILURES + 1);
  });

  it('§11.5: gives up a connect that never opens', () => {
    const { client, sockets, timers } = setup();
    client.start();

    timers.advance(SILENCE_LIMIT_MS + (RECONNECT_DELAYS_MS[0] ?? 0));

    expect(sockets[0]?.closedByClient).toBe(true);
    expect(sockets).toHaveLength(2);
  });

  it('§11.5: a stop during the session check stays stopped', async () => {
    const { client, sockets, latest, timers } = setup();
    client.start();
    for (let failure = 1; failure < SESSION_CHECK_AFTER_FAILURES; failure += 1) {
      latest().serverCloses(1006);
      timers.advance(30_000);
    }

    latest().serverCloses(1006);
    client.stop();
    await settle();
    timers.advance(30_000);

    expect(sockets).toHaveLength(SESSION_CHECK_AFTER_FAILURES);
  });
});
