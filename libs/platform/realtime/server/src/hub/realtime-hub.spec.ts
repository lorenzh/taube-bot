import { describe, expect, it } from 'bun:test';
import { HEARTBEAT_INTERVAL_MS, REALTIME_CLOSE } from '@taube-bot/platform/realtime/contracts';
import { createLogger, createManualClock } from '@taube-bot/platform/server-kit';
import * as z from 'zod';
import { createRealtimeHub } from './realtime-hub';
import type { RealtimeConnection } from './realtime-hub';

const EVENTS = {
  'note.added': z.object({ title: z.string() }),
};
const STREAM = '6f1c2d3e-4a5b-4c6d-8e7f-8091a2b3c4d5';

function setup(bufferSize = 100) {
  const clock = createManualClock(new Date('2026-03-01T10:00:00.000Z'));
  const logLines: string[] = [];
  const logger = createLogger({ level: 'info', clock, write: (line) => logLines.push(line) });
  const hub = createRealtimeHub({ events: EVENTS, clock, logger, bufferSize, streamId: STREAM });
  return { clock, hub, logLines };
}

function connection(signedIn = true) {
  const received: unknown[] = [];
  const closed: { code: number; reason: string }[] = [];
  const state = { signedIn };
  const socket: RealtimeConnection = {
    send: (text) => received.push(JSON.parse(text)),
    close: (code, reason) => closed.push({ code, reason }),
    isSignedIn: () => Promise.resolve(state.signedIn),
  };
  return { socket, received, closed, state };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('realtime hub', () => {
  it('§11.5: numbers events and sends them to every open connection', () => {
    const { hub } = setup();
    const first = connection();
    const second = connection();
    hub.open(first.socket, {});
    hub.open(second.socket, {});

    hub.publish('note.added', { title: 'Synthetic note' });

    const event = {
      kind: 'event',
      seq: 1,
      type: 'note.added',
      payload: { title: 'Synthetic note' },
    };
    expect(first.received).toEqual([{ kind: 'hello', stream: STREAM, seq: 0 }, event]);
    expect(second.received).toEqual([{ kind: 'hello', stream: STREAM, seq: 0 }, event]);
  });

  it('§11.5: a reconnect gets the events after lastSeq', () => {
    const { hub } = setup();
    for (const title of ['One', 'Two', 'Three']) hub.publish('note.added', { title });
    const client = connection();

    hub.open(client.socket, { stream: STREAM, lastSeq: 1 });

    expect(client.received).toEqual([
      { kind: 'hello', stream: STREAM, seq: 3 },
      { kind: 'event', seq: 2, type: 'note.added', payload: { title: 'Two' } },
      { kind: 'event', seq: 3, type: 'note.added', payload: { title: 'Three' } },
    ]);
  });

  it('§11.5: a reconnect whose lastSeq left the buffer gets a resync', () => {
    const { hub } = setup(2);
    for (const title of ['One', 'Two', 'Three', 'Four']) hub.publish('note.added', { title });
    const client = connection();

    hub.open(client.socket, { stream: STREAM, lastSeq: 1 });

    expect(client.received).toEqual([{ kind: 'resync', stream: STREAM, seq: 4 }]);
  });

  it('§11.5: a reconnect from before a server restart gets a resync', () => {
    const { hub } = setup();
    hub.publish('note.added', { title: 'One' });
    const client = connection();

    hub.open(client.socket, { stream: '0e1d2c3b-4a59-4876-9543-210fedcba987', lastSeq: 1 });

    expect(client.received).toEqual([{ kind: 'resync', stream: STREAM, seq: 1 }]);
  });

  it('§10.4: drops and logs an event that does not match its schema', () => {
    const { hub, logLines } = setup();
    const client = connection();
    hub.open(client.socket, {});

    const result = hub.publish('note.added', { title: 7 } as unknown as { title: string });

    expect(result).toEqual({ ok: false, code: 'realtime.invalid-event' });
    expect(client.received).toHaveLength(1);
    expect(logLines.map((line) => JSON.parse(line) as object)).toContainEqual(
      expect.objectContaining({ level: 'warn', type: 'note.added', paths: ['title'] }),
    );
  });

  it('§11.5: sends a heartbeat every 30 s', async () => {
    const { clock, hub } = setup();
    const client = connection();
    hub.open(client.socket, {});

    clock.advance(HEARTBEAT_INTERVAL_MS);
    await settle();
    clock.advance(HEARTBEAT_INTERVAL_MS);
    await settle();

    expect(client.received.slice(1)).toEqual([{ kind: 'heartbeat' }, { kind: 'heartbeat' }]);
  });

  it('§11.5: closes a connection whose session ended at the next heartbeat', async () => {
    const { clock, hub } = setup();
    const client = connection();
    hub.open(client.socket, {});
    client.state.signedIn = false;

    clock.advance(HEARTBEAT_INTERVAL_MS);
    await settle();
    hub.publish('note.added', { title: 'After sign-out' });

    expect(client.closed).toEqual([
      { code: REALTIME_CLOSE.sessionEnded, reason: 'realtime.session-ended' },
    ]);
    expect(client.received).toHaveLength(1);
  });

  it('§11.5: sends nothing more to a closed connection', () => {
    const { hub } = setup();
    const client = connection();
    hub.open(client.socket, {});

    hub.close(client.socket);
    hub.publish('note.added', { title: 'Later' });

    expect(client.received).toHaveLength(1);
  });
});
