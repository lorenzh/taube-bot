import { LAUNCHER_CLIENT_ERROR } from '@taube-bot/platform/launcher-client';
import {
  errorResponse,
  lines,
  noContent,
  streamResponse,
  useFakeLauncher,
} from '@taube-bot/platform/launcher-client/testing';
import { ExecId, LAUNCHER_ERROR } from '@taube-bot/platform/launcher-contracts';
import { AgentId, TaubeSessionId } from '@taube-bot/shared/contracts';
import { describe, expect, it } from 'bun:test';
import { createTaubeClient } from './client';
import { TAUBE_ERROR } from './error-codes.constants';
import { deltaLines, json, SESSION_IDS, sessionRecord } from './parse/fixtures';
import type { TaubeStreamItem } from './run/stream';

/** One frame is one NDJSON line, which the launcher client caps at 1 MiB. */
const FRAME_CHARS = 512 * 1024;
const EXEC_ID = ExecId.parse('agent-research.00000000-0000-4000-8000-000000000001');
const AGENT = AgentId.parse('research');
const SESSION = TaubeSessionId.parse(SESSION_IDS.a);

describe('Taube client: streams', () => {
  const startFake = useFakeLauncher();
  const streamFrom = (...parts: string[]) => {
    const [first, ...rest] = [
      { type: 'started', execId: EXEC_ID },
      ...parts.map((data) => ({ type: 'output', stream: 'stdout', data })),
      { type: 'exit', exitCode: 0 },
    ];
    return streamResponse(lines(first, ...rest));
  };
  async function drain<Value>(items: AsyncIterable<TaubeStreamItem<Value>>) {
    const all: TaubeStreamItem<Value>[] = [];
    for await (const item of items) all.push(item);
    return all;
  }

  it('§9.4: reads the answer as deltas, even when lines are cut across output frames', async () => {
    const wire =
      Object.values(deltaLines)
        .map((line) => json(line))
        .join('\n') + '\n';
    const { client } = startFake({
      exec: () => streamFrom(wire.slice(0, 40), wire.slice(40, 300), wire.slice(300)),
    });

    const stream = await createTaubeClient(client).watchDeltas({
      agentId: AGENT,
      sessionId: SESSION,
    });

    if (!stream.ok) throw new Error('stream failed');
    const items = await drain(stream.value.items);
    expect(items.map((item) => (item.type === 'value' ? item.value.type : item.type))).toEqual([
      'snapshot',
      'turn',
      'text',
      'text',
      'event',
      'turn_end',
      'session',
      'exit',
    ]);
  });

  it('§9.4: a skipped sequence number ends the stream with delta-gap', async () => {
    const wire = [deltaLines.snapshot, deltaLines.text].map((line) => json(line)).join('\n') + '\n';
    const { client, fake } = startFake({ exec: () => streamFrom(wire), kill: () => noContent() });

    const stream = await createTaubeClient(client).watchDeltas({
      agentId: AGENT,
      sessionId: SESSION,
    });

    if (!stream.ok) throw new Error('stream failed');
    const items = await drain(stream.value.items);
    expect(items.map((item) => item.type)).toEqual(['value', 'invalid']);
    expect(items.at(-1)).toEqual({
      type: 'invalid',
      code: TAUBE_ERROR.deltaGap,
      kill: { ok: true, value: undefined },
    });
    expect(fake.calls.map((call) => call.operation)).toEqual(['exec', 'kill']);
  });

  it('§9.4: a line type Taube adds later is skipped and the sequence goes on', async () => {
    const wire = [
      deltaLines.snapshot,
      { type: 'future_kind', seq: 1 },
      { ...deltaLines.session, seq: 2 },
    ]
      .map((line) => json(line))
      .join('\n');
    const { client } = startFake({ exec: () => streamFrom(`${wire}\n`) });

    const stream = await createTaubeClient(client).watchDeltas({
      agentId: AGENT,
      sessionId: SESSION,
    });

    if (!stream.ok) throw new Error('stream failed');
    const items = await drain(stream.value.items);
    expect(items.map((item) => item.type)).toEqual(['value', 'value', 'exit']);
  });

  it('§2.4: reads every session of the container with sessions watch', async () => {
    const wire = [
      { type: 'snapshot', sessions: [sessionRecord({ status: 'running' })] },
      { type: 'status', session: sessionRecord() },
    ]
      .map((line) => json(line))
      .join('\n');
    const { client, fake } = startFake({ exec: () => streamFrom(`${wire}\n`) });

    const stream = await createTaubeClient(client).watchSessions(AGENT);

    if (!stream.ok) throw new Error('stream failed');
    const items = await drain(stream.value.items);
    expect(items.map((item) => (item.type === 'value' ? item.value.type : item.type))).toEqual([
      'snapshot',
      'status',
      'exit',
    ]);
    expect((fake.calls[0]?.body as { argv: string[] }).argv).toEqual([
      'taube',
      'sessions',
      'watch',
      '--all',
    ]);
  });

  it('§10.2: stop() kills the Taube process in the container', async () => {
    const { client, fake } = startFake({
      exec: () => streamResponse(lines({ type: 'started', execId: EXEC_ID }), { hold: true }),
      kill: () => noContent(),
    });

    const stream = await createTaubeClient(client).watchSessions(AGENT);

    if (!stream.ok) throw new Error('stream failed');
    expect(await stream.value.stop()).toEqual({ ok: true, value: undefined });
    expect(fake.calls.map((call) => call.operation)).toEqual(['exec', 'kill']);
    expect(fake.calls[1]?.params).toEqual({ execId: EXEC_ID });
  });

  it('§10.2: stop() reports a kill that failed instead of dropping it', async () => {
    const { client } = startFake({
      exec: () => streamResponse(lines({ type: 'started', execId: EXEC_ID }), { hold: true }),
      kill: () => errorResponse(LAUNCHER_ERROR.execNotFound, 404),
    });

    const stream = await createTaubeClient(client).watchSessions(AGENT);

    if (!stream.ok) throw new Error('stream failed');
    expect(await stream.value.stop()).toEqual({ ok: false, code: LAUNCHER_ERROR.execNotFound });
  });

  it('§10.2: a line that never ends is refused after the line cap and the process is killed', async () => {
    const chunk = 'x'.repeat(FRAME_CHARS);
    const output = Array.from({ length: 128 }, () => ({
      type: 'output',
      stream: 'stdout',
      data: chunk,
    }));
    const { client, fake } = startFake({
      exec: () =>
        streamResponse(lines({ type: 'started', execId: EXEC_ID }, ...output), { hold: true }),
      kill: () => noContent(),
    });

    const stream = await createTaubeClient(client).watchSessions(AGENT);

    if (!stream.ok) throw new Error('stream failed');
    const items = await drain(stream.value.items);
    expect(items).toEqual([
      { type: 'invalid', code: TAUBE_ERROR.invalidOutput, kill: { ok: true, value: undefined } },
    ]);
    expect(fake.calls.map((call) => call.operation)).toEqual(['exec', 'kill']);
  });

  it('§10.2: a line that does not parse ends the stream and kills the process', async () => {
    const { client, fake } = startFake({
      exec: () =>
        streamResponse(
          lines(
            { type: 'started', execId: EXEC_ID },
            {
              type: 'output',
              stream: 'stdout',
              data: `${json({ type: 'status', session: sessionRecord() })}\nnot json\n`,
            },
          ),
          { hold: true },
        ),
      kill: () => noContent(),
    });

    const stream = await createTaubeClient(client).watchSessions(AGENT);

    if (!stream.ok) throw new Error('stream failed');
    const items = await drain(stream.value.items);
    expect(items.map((item) => item.type)).toEqual(['value', 'invalid']);
    expect(fake.calls.map((call) => call.operation)).toEqual(['exec', 'kill']);
  });

  it('§10.2: a reader that stops early kills the process too', async () => {
    const wire = `${json(deltaLines.snapshot)}\n`;
    const { client, fake } = startFake({
      exec: () =>
        streamResponse(
          lines(
            { type: 'started', execId: EXEC_ID },
            { type: 'output', stream: 'stdout', data: wire },
          ),
          { hold: true },
        ),
      kill: () => noContent(),
    });

    const stream = await createTaubeClient(client).watchDeltas({
      agentId: AGENT,
      sessionId: SESSION,
    });

    if (!stream.ok) throw new Error('stream failed');
    for await (const item of stream.value.items) {
      expect(item.type).toBe('value');
      break;
    }
    expect(fake.calls.map((call) => call.operation)).toEqual(['exec', 'kill']);
  });

  it('§9.4: two streams at once each count their own sequence', async () => {
    const wire = [deltaLines.snapshot, deltaLines.turn].map((line) => json(line)).join('\n');
    const { client } = startFake({ exec: () => streamFrom(`${wire}\n`) });
    const taube = createTaubeClient(client);

    const [first, second] = await Promise.all([
      taube.watchDeltas({ agentId: AGENT, sessionId: SESSION }),
      taube.watchDeltas({ agentId: AGENT, sessionId: SESSION }),
    ]);

    if (!first.ok || !second.ok) throw new Error('stream failed');
    const [one, two] = await Promise.all([drain(first.value.items), drain(second.value.items)]);
    expect(one.map((item) => item.type)).toEqual(['value', 'value', 'exit']);
    expect(two.map((item) => item.type)).toEqual(['value', 'value', 'exit']);
  });

  it('§10.2: a bad frame in the middle of a stream ends it with the launcher error and kills the process', async () => {
    const { client, fake } = startFake({
      exec: () =>
        streamResponse(
          [
            ...lines(
              { type: 'started', execId: EXEC_ID },
              { type: 'output', stream: 'stdout', data: `${json(deltaLines.snapshot)}\n` },
            ),
            '{"type":"out\n',
          ],
          { hold: true },
        ),
      kill: () => noContent(),
    });

    const stream = await createTaubeClient(client).watchDeltas({
      agentId: AGENT,
      sessionId: SESSION,
    });

    if (!stream.ok) throw new Error('stream failed');
    const items = await drain(stream.value.items);
    expect(items.map((item) => item.type)).toEqual(['value', 'error']);
    expect(items.at(-1)).toEqual({
      type: 'error',
      code: LAUNCHER_CLIENT_ERROR.invalidResponse,
      kill: { ok: true, value: undefined },
    });
    expect(fake.calls.map((call) => call.operation)).toEqual(['exec', 'kill']);
  });

  it('§10.2: a process that ends by itself is not killed', async () => {
    const { client, fake } = startFake({
      exec: () => streamFrom(`${json(deltaLines.snapshot)}\n`),
      kill: () => noContent(),
    });

    const stream = await createTaubeClient(client).watchDeltas({
      agentId: AGENT,
      sessionId: SESSION,
    });

    if (!stream.ok) throw new Error('stream failed');
    await drain(stream.value.items);
    expect(fake.calls.map((call) => call.operation)).toEqual(['exec']);
  });
});
