import { systemClock } from '@taube-bot/platform/server-kit';
import { afterEach, describe, expect, it } from 'bun:test';
import { createDockerEngine } from './docker-engine';
import type { ExecChunk } from './exec/demux';
import {
  muxFrame,
  startFakeDockerEngine,
  type FakeDockerEngine,
  type FakeRoutes,
} from './testing/fake-docker-engine';

const EXEC_ID = 'e0e0e0e0';
let fake: FakeDockerEngine | undefined;

function engineWith(
  routes: FakeRoutes,
  limits: { headTimeoutMs?: number; maxBufferedBytes?: number } = {},
) {
  fake = startFakeDockerEngine(routes);
  return {
    engine: createDockerEngine({ socketPath: fake.socketPath, clock: systemClock, ...limits }),
    fake,
  };
}

async function collect(output: AsyncIterable<ExecChunk>): Promise<string[]> {
  const lines: string[] = [];
  for await (const { stream, data } of output) {
    lines.push(`${stream}:${new TextDecoder().decode(data)}`);
  }
  return lines;
}

afterEach(() => fake?.stop());

describe('createDockerEngine', () => {
  it('§8.4: reads MemTotal and the CPU count from Docker over the unix socket', async () => {
    const { engine } = engineWith({
      'GET /info': { status: 200, json: { MemTotal: 8_000_000_000, NCPU: 4, Name: 'host' } },
    });

    expect(await engine.info()).toEqual({ ok: true, value: { MemTotal: 8_000_000_000, NCPU: 4 } });
  });

  it('§10.3: reports a missing agent image and never asks Docker to pull it', async () => {
    const { engine, fake } = engineWith({});

    expect(await engine.imageId('taube-bot/agent:current')).toEqual({
      ok: false,
      code: 'not-found',
    });
    expect(fake.requests.map(({ method, path }) => `${method} ${path}`)).toEqual([
      'GET /images/taube-bot/agent:current/json',
    ]);
  });

  it('§2.2: streams the multiplexed output of an exec and ends with the process', async () => {
    const output = Buffer.concat([muxFrame(1, '{"phase":"init"}\n'), muxFrame(2, 'note\n')]);
    const { engine, fake } = engineWith({ [`POST /exec/${EXEC_ID}/start`]: { hijack: output } });

    const stream = await engine.startExec(EXEC_ID, false);

    if (!stream.ok) throw new Error(stream.code);
    expect(await collect(stream.value.output)).toEqual([
      'stdout:{"phase":"init"}\n',
      'stderr:note\n',
    ]);
    expect(fake.requests[0]?.body).toEqual({ Detach: false, Tty: false });
  });

  it('§8.2: writes stdin to the process and then closes it', async () => {
    const { engine, fake } = engineWith({
      [`POST /exec/${EXEC_ID}/start`]: { hijack: new Uint8Array(0), waitForStdinEnd: true },
    });

    const stream = await engine.startExec(EXEC_ID, false);
    if (!stream.ok) throw new Error(stream.code);
    await stream.value.write('synthetic-token');
    await stream.value.closeStdin();

    expect(await collect(stream.value.output)).toEqual([]);
    expect(fake.requests[0]).toMatchObject({ stdin: 'synthetic-token', stdinClosed: true });
  });

  it('§11.7: passes the raw output of an exec with a TTY through', async () => {
    const { engine } = engineWith({
      [`POST /exec/${EXEC_ID}/start`]: { hijack: new TextEncoder().encode('Code: SYN-1234\r\n') },
    });

    const stream = await engine.startExec(EXEC_ID, true);

    if (!stream.ok) throw new Error(stream.code);
    expect(await collect(stream.value.output)).toEqual(['stdout:Code: SYN-1234\r\n']);
  });

  it('§8.5: drops an exec whose output the caller does not read in time', async () => {
    const output = Buffer.concat([muxFrame(1, 'a'.repeat(600)), muxFrame(1, 'b'.repeat(600))]);
    const { engine } = engineWith(
      { [`POST /exec/${EXEC_ID}/start`]: { hijack: output } },
      { maxBufferedBytes: 1000 },
    );

    const stream = await engine.startExec(EXEC_ID, false);
    if (!stream.ok) throw new Error(stream.code);
    await Bun.sleep(50);

    expect(await collect(stream.value.output)).toEqual([`stdout:${'a'.repeat(600)}`]);
    expect(stream.value.overflowed()).toBe(true);
  });

  it('§2.2: gives up on an exec start that Docker never answers', async () => {
    const { engine } = engineWith(
      { [`POST /exec/${EXEC_ID}/start`]: { silent: true } },
      { headTimeoutMs: 50 },
    );

    expect(await engine.startExec(EXEC_ID, false)).toEqual({ ok: false, code: 'failed' });
  });

  it('§2.2: reads container events line by line', async () => {
    const event = (Action: string) => ({
      Type: 'container',
      Action,
      Actor: { ID: 'c1', Attributes: { name: 'agent-research' } },
      time: 1_700_000_000,
    });
    const { engine, fake } = engineWith({
      'GET /events': { status: 200, lines: [event('start'), event('die')] },
    });

    const actions: string[] = [];
    for await (const received of engine.events(
      { type: ['container'] },
      new AbortController().signal,
    )) {
      actions.push(received.Action);
    }

    expect(actions).toEqual(['start', 'die']);
    expect(fake.requests[0]?.query.get('filters')).toBe('{"type":["container"]}');
  });
});
