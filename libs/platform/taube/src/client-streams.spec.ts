import {
  lines,
  noContent,
  streamResponse,
  useFakeLauncher,
} from '@taube-bot/platform/launcher-client/testing';
import { ExecId } from '@taube-bot/platform/launcher-contracts';
import { AgentId, TaubeSessionId } from '@taube-bot/shared/contracts';
import { describe, expect, it } from 'bun:test';
import { createTaubeClient } from './client';
import { TAUBE_ERROR } from './error-codes.constants';
import { deltaLines, json, SESSION_IDS, sessionRecord } from './parse/fixtures';
import type { TaubeStreamItem } from './run/stream';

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
    const { client } = startFake({ exec: () => streamFrom(wire) });

    const stream = await createTaubeClient(client).watchDeltas({
      agentId: AGENT,
      sessionId: SESSION,
    });

    if (!stream.ok) throw new Error('stream failed');
    const items = await drain(stream.value.items);
    expect(items.map((item) => item.type)).toEqual(['value', 'invalid']);
    expect(items.at(-1)).toEqual({ type: 'invalid', code: TAUBE_ERROR.deltaGap });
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
    await stream.value.stop();
    expect(fake.calls.map((call) => call.operation)).toEqual(['exec', 'kill']);
    expect(fake.calls[1]?.params).toEqual({ execId: EXEC_ID });
  });
});
