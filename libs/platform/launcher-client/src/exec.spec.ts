import {
  ContainerName,
  ExecId,
  LAUNCHER_ERROR,
  type ExecRequest,
} from '@taube-bot/platform/launcher-contracts';
import { describe, expect, it } from 'bun:test';
import { LAUNCHER_CLIENT_ERROR } from './error-codes.constants';
import type { LauncherClient } from './launcher-client';
import type { ExecClientFrame, ExecSession } from './operations/exec';
import { errorResponse, lines, noContent, streamResponse } from './testing/fake-launcher';
import { useFakeLauncher } from './testing/use-fake-launcher';

const RESEARCH = ContainerName.parse('agent-research');
const EXEC_ID = ExecId.parse('agent-research.00000000-0000-4000-8000-000000000001');
const STARTED = { type: 'started', execId: EXEC_ID };
const REQUEST: ExecRequest = {
  argv: ['sh', '-c', 'cat'],
  stdin: 'synthetic stdin',
  env: { SYNTHETIC: 'value' },
  cwd: '/workspace',
};

async function collect(session: ExecSession): Promise<ExecClientFrame[]> {
  const frames: ExecClientFrame[] = [];
  for await (const frame of session.frames) frames.push(frame);
  return frames;
}

async function openSession(opening: ReturnType<LauncherClient['exec']>): Promise<ExecSession> {
  const opened = await opening;
  if (!opened.ok) throw new Error(`exec failed: ${opened.code}`);
  return opened.value;
}

describe('launcher client: exec', () => {
  const startFake = useFakeLauncher();

  it('§8.1: exec sends argv, stdin, env and cwd and streams stdout, stderr and the exit code', async () => {
    const { client, fake } = startFake({
      exec: () =>
        streamResponse(
          lines(
            STARTED,
            { type: 'output', stream: 'stdout', data: 'hello\n' },
            { type: 'output', stream: 'stderr', data: 'warn\n' },
            { type: 'exit', exitCode: 3 },
          ),
        ),
    });

    const session = await openSession(client.exec(RESEARCH, REQUEST));

    expect(session.execId).toBe(EXEC_ID);
    expect(await collect(session)).toEqual([
      { type: 'output', stream: 'stdout', data: 'hello\n' },
      { type: 'output', stream: 'stderr', data: 'warn\n' },
      { type: 'exit', exitCode: 3 },
    ]);
    expect(fake.calls[0]?.body).toEqual(REQUEST);
  });

  it('§8.1: frames split across chunks, even inside a multi-byte character, arrive whole', async () => {
    const bytes = new TextEncoder().encode(
      lines(
        STARTED,
        { type: 'output', stream: 'stdout', data: 'grüße 日本' },
        { type: 'exit', exitCode: 0 },
      ).join(''),
    );
    const cut = bytes.indexOf(0xc3) + 1;
    const { client } = startFake({
      exec: () => streamResponse([bytes.slice(0, 7), bytes.slice(7, cut), bytes.slice(cut)]),
    });

    const session = await openSession(client.exec(RESEARCH, REQUEST));

    expect(await collect(session)).toEqual([
      { type: 'output', stream: 'stdout', data: 'grüße 日本' },
      { type: 'exit', exitCode: 0 },
    ]);
  });

  it('§8.1: the launcher error frame ends the stream with its code', async () => {
    const { client } = startFake({
      exec: () =>
        streamResponse(lines(STARTED, { type: 'error', code: LAUNCHER_ERROR.execOutputOverflow })),
    });

    const session = await openSession(client.exec(RESEARCH, REQUEST));

    expect(await collect(session)).toEqual([
      { type: 'error', code: LAUNCHER_ERROR.execOutputOverflow },
    ]);
  });

  it('§8.1: errors before the stream starts come back as a result', async () => {
    const { client } = startFake({
      exec: () => errorResponse(LAUNCHER_ERROR.containerNotRunning, 409),
    });

    expect(await client.exec(RESEARCH, REQUEST)).toEqual({
      ok: false,
      code: LAUNCHER_ERROR.containerNotRunning,
    });
  });

  it('§8.1: a malformed frame ends the stream with invalid-response and closes the connection', async () => {
    let closed = false;
    const { client } = startFake({
      exec: () =>
        streamResponse(
          [...lines(STARTED, { type: 'output', stream: 'stdout', data: 'ok' }), '{"type":"out\n'],
          { hold: true, onCancel: () => (closed = true) },
        ),
    });

    const session = await openSession(client.exec(RESEARCH, REQUEST));

    expect(await collect(session)).toEqual([
      { type: 'output', stream: 'stdout', data: 'ok' },
      { type: 'error', code: LAUNCHER_CLIENT_ERROR.invalidResponse },
    ]);
    await Bun.sleep(20);
    expect(closed).toBe(true);
  });

  it('§8.1: a frame the contract does not know ends the stream with invalid-response', async () => {
    const { client } = startFake({
      exec: () =>
        streamResponse(lines(STARTED, { type: 'output', stream: 'stdout' }), { hold: true }),
    });

    const session = await openSession(client.exec(RESEARCH, REQUEST));

    expect(await collect(session)).toEqual([
      { type: 'error', code: LAUNCHER_CLIENT_ERROR.invalidResponse },
    ]);
  });

  it('§8.1: an answer that does not begin with started is invalid-response', async () => {
    const { client } = startFake({
      exec: () => streamResponse(lines({ type: 'exit', exitCode: 0 })),
    });

    expect(await client.exec(RESEARCH, REQUEST)).toEqual({
      ok: false,
      code: LAUNCHER_CLIENT_ERROR.invalidResponse,
    });
  });

  it('§8.1: a stream that ends without exit or error is interrupted', async () => {
    const { client } = startFake({
      exec: () =>
        streamResponse(lines(STARTED, { type: 'output', stream: 'stdout', data: 'half' })),
    });

    const session = await openSession(client.exec(RESEARCH, REQUEST));

    expect(await collect(session)).toEqual([
      { type: 'output', stream: 'stdout', data: 'half' },
      { type: 'error', code: LAUNCHER_CLIENT_ERROR.interrupted },
    ]);
  });

  it('§8.1: a broken connection ends the stream with unreachable', async () => {
    const { client } = startFake({
      exec: () => streamResponse(lines(STARTED), { breakAfter: true }),
    });

    const session = await openSession(client.exec(RESEARCH, REQUEST));

    expect(await collect(session)).toEqual([
      { type: 'error', code: LAUNCHER_CLIENT_ERROR.unreachable },
    ]);
  });

  it('§8.1: aborting the signal ends the iteration and closes the connection', async () => {
    let closed = false;
    const { client } = startFake({
      exec: () =>
        streamResponse(lines(STARTED, { type: 'output', stream: 'stdout', data: 'tick' }), {
          hold: true,
          onCancel: () => (closed = true),
        }),
    });
    const controller = new AbortController();
    const session = await openSession(
      client.exec(RESEARCH, REQUEST, { signal: controller.signal }),
    );

    const frames: ExecClientFrame[] = [];
    for await (const frame of session.frames) {
      frames.push(frame);
      controller.abort();
    }

    expect(frames).toEqual([{ type: 'output', stream: 'stdout', data: 'tick' }]);
    await Bun.sleep(20);
    expect(closed).toBe(true);
  });

  it('§8.1: a launcher that never starts the exec is a timeout', async () => {
    const { client } = startFake(
      { exec: () => new Promise<Response>(() => undefined) },
      {
        timeoutMs: 50,
      },
    );

    expect(await client.exec(RESEARCH, REQUEST)).toEqual({
      ok: false,
      code: LAUNCHER_CLIENT_ERROR.timeout,
    });
  });

  it('§8.1, §11.7: input sends more stdin and kill sends the signal for the exec ID', async () => {
    const { client, fake } = startFake({
      exec: () => streamResponse(lines(STARTED), { hold: true }),
      input: noContent,
      kill: noContent,
    });
    const controller = new AbortController();
    const session = await openSession(
      client.exec(RESEARCH, { ...REQUEST, tty: true }, { signal: controller.signal }),
    );

    expect(await session.input('123456\n')).toEqual({ ok: true, value: undefined });
    expect(await session.kill()).toEqual({ ok: true, value: undefined });
    expect(await client.kill(EXEC_ID, 'KILL')).toEqual({ ok: true, value: undefined });
    controller.abort();

    const [, input, term, kill] = fake.calls;
    expect([input?.path, input?.body]).toEqual([`/execs/${EXEC_ID}/input`, { data: '123456\n' }]);
    expect([term?.path, term?.body]).toEqual([`/execs/${EXEC_ID}/kill`, { signal: 'TERM' }]);
    expect(kill?.body).toEqual({ signal: 'KILL' });
  });

  it('§8.1: input and kill for an exec that is gone answer launcher.exec-not-found', async () => {
    const { client } = startFake({
      input: () => errorResponse(LAUNCHER_ERROR.execNotFound, 404),
      kill: () => errorResponse(LAUNCHER_ERROR.containerNotFound, 404),
    });

    expect(await client.input(EXEC_ID, 'x')).toEqual({
      ok: false,
      code: LAUNCHER_ERROR.execNotFound,
    });
    expect(await client.kill(EXEC_ID)).toEqual({
      ok: false,
      code: LAUNCHER_ERROR.containerNotFound,
    });
  });

  it('§8.1: a line without end, longer than the limit, ends the stream with invalid-response', async () => {
    let closed = false;
    const huge = 'x'.repeat(256 * 1024);
    const { client } = startFake({
      exec: () =>
        streamResponse([...lines(STARTED), huge, huge, huge, huge, huge], {
          hold: true,
          onCancel: () => (closed = true),
        }),
    });

    const session = await openSession(client.exec(RESEARCH, REQUEST));

    expect(await collect(session)).toEqual([
      { type: 'error', code: LAUNCHER_CLIENT_ERROR.invalidResponse },
    ]);
    await Bun.sleep(20);
    expect(closed).toBe(true);
  });

  it('§8.1: a request over 1 MiB is answered with launcher.invalid-request', async () => {
    const { client } = startFake({ exec: () => streamResponse(lines(STARTED)) });

    expect(await client.exec(RESEARCH, { ...REQUEST, stdin: 'x'.repeat(2 * 1024 * 1024) })).toEqual(
      {
        ok: false,
        code: LAUNCHER_ERROR.invalidRequest,
      },
    );
  });
});
