import { describe, expect, it } from 'bun:test';
import {
  HEARTBEAT_INTERVAL_MS,
  MAX_EVENT_MESSAGE_BYTES,
  REALTIME_CLOSE,
  type ResumeQuery,
} from '@taube-bot/platform/realtime/contracts';
import { createLogger, createManualClock } from '@taube-bot/platform/server-kit';
import * as z from 'zod';
import { SESSION_CHECK_TIMEOUT_MS } from './heartbeat';
import { createRealtimeHub, type HubLimits, type RealtimeConnection } from './realtime-hub';

const EVENTS = { 'note.added': z.object({ title: z.string() }) };
const STREAM = '6f1c2d3e-4a5b-4c6d-8e7f-8091a2b3c4d5';
const SESSION = 'session-a';

function setup(limits: Partial<HubLimits> = {}) {
  const clock = createManualClock(new Date('2026-03-01T10:00:00.000Z'));
  const logLines: string[] = [];
  const logger = createLogger({ level: 'info', clock, write: (line) => logLines.push(line) });
  const hub = createRealtimeHub({ events: EVENTS, clock, logger, limits, streamId: STREAM });
  const logs = () => logLines.map((line) => JSON.parse(line) as Record<string, unknown>);
  return { clock, hub, logs };
}

/** A socket as Bun gives it: `send` fails once the client stops reading. */
function connection() {
  const received: unknown[] = [];
  const closed: { code: number; reason: string }[] = [];
  const state = {
    signedIn: true,
    checkFails: false,
    checkHangs: false,
    accepts: true,
    terminated: false,
  };
  const socket: RealtimeConnection = {
    send: (text) => {
      if (state.accepts) received.push(JSON.parse(text));
      return state.accepts;
    },
    close: (code, reason) => closed.push({ code, reason }),
    terminate: () => (state.terminated = true),
    isSignedIn: () => {
      if (state.checkHangs) return new Promise<boolean>(() => undefined);
      return state.checkFails
        ? Promise.reject(new Error('database is locked'))
        : Promise.resolve(state.signedIn);
    },
  };
  return { socket, received, closed, state };
}

function open(hub: ReturnType<typeof setup>['hub'], resume: ResumeQuery = {}, sessionId = SESSION) {
  const client = connection();
  const admission = hub.admit(sessionId);
  if (!admission.ok) throw new Error(admission.code);
  admission.value.open(client.socket, resume);
  return client;
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const beat = async (clock: ReturnType<typeof setup>['clock']) => {
  clock.advance(HEARTBEAT_INTERVAL_MS);
  await settle();
};
const note = (seq: number, title: string) => ({
  kind: 'event',
  seq,
  type: 'note.added',
  payload: { title },
});

describe('realtime hub', () => {
  it('§11.5: numbers events and sends them to every open connection', () => {
    const { hub } = setup();
    const first = open(hub);
    const second = open(hub);

    hub.publish('note.added', { title: 'Synthetic note' });

    const hello = { kind: 'hello', stream: STREAM, seq: 0 };
    expect(first.received).toEqual([hello, note(1, 'Synthetic note')]);
    expect(second.received).toEqual([hello, note(1, 'Synthetic note')]);
  });

  it('§11.5: a reconnect gets the events after lastSeq', () => {
    const { hub } = setup();
    for (const title of ['One', 'Two', 'Three']) hub.publish('note.added', { title });

    const client = open(hub, { stream: STREAM, lastSeq: 1 });

    expect(client.received).toEqual([
      { kind: 'hello', stream: STREAM, seq: 3 },
      note(2, 'Two'),
      note(3, 'Three'),
    ]);
  });

  it('§11.5: a reconnect whose lastSeq left the buffer gets a resync', () => {
    const { hub } = setup({ bufferEvents: 2 });
    for (const title of ['One', 'Two', 'Three', 'Four']) hub.publish('note.added', { title });

    const client = open(hub, { stream: STREAM, lastSeq: 1 });

    expect(client.received).toEqual([{ kind: 'resync', stream: STREAM, seq: 4 }]);
  });

  it('§11.5: a reconnect from before a server restart gets a resync', () => {
    const { hub } = setup();
    hub.publish('note.added', { title: 'One' });

    const client = open(hub, { stream: '0e1d2c3b-4a59-4876-9543-210fedcba987', lastSeq: 1 });

    expect(client.received).toEqual([{ kind: 'resync', stream: STREAM, seq: 1 }]);
  });

  it('§10.4: drops and logs an event that does not match its schema', () => {
    const { hub, logs } = setup();
    const client = open(hub);

    const result = hub.publish('note.added', { title: 7 } as unknown as { title: string });

    expect(result).toEqual({ ok: false, code: 'realtime.invalid-event' });
    expect(client.received).toHaveLength(1);
    expect(logs()).toContainEqual(
      expect.objectContaining({ level: 'warn', type: 'note.added', paths: ['title'] }),
    );
  });

  it('§11.5: refuses and logs an event larger than 64 KiB', () => {
    const { hub, logs } = setup();
    const client = open(hub);

    const result = hub.publish('note.added', { title: 'x'.repeat(MAX_EVENT_MESSAGE_BYTES) });

    expect(result).toEqual({ ok: false, code: 'realtime.event-too-large' });
    expect(client.received).toHaveLength(1);
    expect(logs()).toContainEqual(expect.objectContaining({ level: 'warn', type: 'note.added' }));
    expect(hub.publish('note.added', { title: 'Next' })).toEqual({ ok: true, value: 1 });
  });

  it('§11.5: drops a client that cannot take an event, so it reconnects and catches up', () => {
    const { hub, logs } = setup();
    const slow = open(hub);
    hub.publish('note.added', { title: 'One' });
    slow.state.accepts = false;

    hub.publish('note.added', { title: 'Two' });
    slow.state.accepts = true;
    hub.publish('note.added', { title: 'Three' });
    const again = open(hub, { stream: STREAM, lastSeq: 1 });

    expect(slow.state.terminated).toBe(true);
    expect(slow.received).toEqual([{ kind: 'hello', stream: STREAM, seq: 0 }, note(1, 'One')]);
    expect(again.received.slice(1)).toEqual([note(2, 'Two'), note(3, 'Three')]);
    expect(logs()).toContainEqual(expect.objectContaining({ msg: 'realtime client too slow' }));
  });

  it('§11.5: admits a limited number of connections per session and in total', () => {
    const { hub } = setup({ connectionsPerSession: 2, connections: 3 });
    const first = open(hub);
    open(hub);

    expect(hub.admit(SESSION)).toEqual({ ok: false, code: 'realtime.too-many-connections' });
    open(hub, {}, 'session-b');
    expect(hub.admit('session-c')).toEqual({ ok: false, code: 'realtime.too-many-connections' });

    hub.close(first.socket);
    expect(hub.admit(SESSION).ok).toBe(true);
  });

  it('§11.5: a cancelled admission frees its place', () => {
    const { hub } = setup({ connectionsPerSession: 1 });
    const admission = hub.admit(SESSION);
    if (!admission.ok) throw new Error(admission.code);

    admission.value.cancel();

    expect(hub.admit(SESSION).ok).toBe(true);
  });

  it('§11.5: sends a heartbeat every 30 s', async () => {
    const { clock, hub } = setup();
    const client = open(hub);

    await beat(clock);
    await beat(clock);

    expect(client.received.slice(1)).toEqual([{ kind: 'heartbeat' }, { kind: 'heartbeat' }]);
  });

  it('§11.5: closes a connection whose session ended at the next heartbeat', async () => {
    const { clock, hub } = setup({ connectionsPerSession: 1 });
    const client = open(hub);
    client.state.signedIn = false;

    await beat(clock);
    hub.publish('note.added', { title: 'After sign-out' });

    expect(client.closed).toEqual([
      { code: REALTIME_CLOSE.sessionEnded, reason: 'realtime.session-ended' },
    ]);
    expect(client.received).toHaveLength(1);
    expect(hub.admit(SESSION).ok).toBe(true);
  });

  it('§11.5: keeps a connection after one failed session check and closes it after two', async () => {
    const { clock, hub, logs } = setup();
    const client = open(hub);
    client.state.checkFails = true;

    await beat(clock);
    expect(client.closed).toEqual([]);
    await beat(clock);

    expect(client.closed).toEqual([
      { code: REALTIME_CLOSE.sessionCheckFailed, reason: 'realtime.session-check-failed' },
    ]);
    expect(logs().filter(({ level }) => level === 'error')).toHaveLength(2);
  });

  it('§11.5: a successful check resets the count of failed session checks', async () => {
    const { clock, hub } = setup();
    const client = open(hub);

    client.state.checkFails = true;
    await beat(clock);
    client.state.checkFails = false;
    await beat(clock);
    client.state.checkFails = true;
    await beat(clock);

    expect(client.closed).toEqual([]);
  });

  it('§11.5: sends nothing more to a closed connection', () => {
    const { hub } = setup();
    const client = open(hub);

    hub.close(client.socket);
    hub.publish('note.added', { title: 'Later' });

    expect(client.received).toHaveLength(1);
  });

  it('§11.5: a reconnect whose missed events exceed the replay budget gets a resync', () => {
    const { hub } = setup({ replayBytes: 250 });
    for (let seq = 1; seq <= 4; seq += 1) hub.publish('note.added', { title: 'x'.repeat(40) });

    const tooMuch = open(hub, { stream: STREAM, lastSeq: 0 });
    const fits = open(hub, { stream: STREAM, lastSeq: 2 });

    expect(tooMuch.received).toEqual([{ kind: 'resync', stream: STREAM, seq: 4 }]);
    expect(tooMuch.state.terminated).toBe(false);
    expect(fits.received.map((message) => (message as { kind: string }).kind)).toEqual([
      'hello',
      'event',
      'event',
    ]);
  });

  it('§11.5: a session check that does not answer in 10 s counts as failed', async () => {
    const { clock, hub, logs } = setup();
    const client = open(hub);
    client.state.checkHangs = true;

    await beat(clock);
    clock.advance(SESSION_CHECK_TIMEOUT_MS);
    await settle();
    expect(logs().filter(({ level }) => level === 'error')).toHaveLength(1);
    await beat(clock);
    clock.advance(SESSION_CHECK_TIMEOUT_MS);
    await settle();

    expect(client.closed).toEqual([
      { code: REALTIME_CLOSE.sessionCheckFailed, reason: 'realtime.session-check-failed' },
    ]);
  });
});
