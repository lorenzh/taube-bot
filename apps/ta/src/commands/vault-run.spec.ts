import { describe, expect, it } from 'bun:test';
import {
  AGENT_API_BASE_PATH,
  AGENT_API_ERROR,
  AGENT_API_PATH,
  AGENT_API_STREAM_CONTENT_TYPE,
} from '@taube-bot/agent-api/contracts';
import { VAULT_ERROR } from '@taube-bot/vault/contracts';
import { run } from '../run';
import { ADDRESS, createTestIo, json, type Answer } from '../test-io';

const ndjson = (...frames: unknown[]): Response =>
  new Response(frames.map((frame) => `${JSON.stringify(frame)}\n`).join(''), {
    headers: { 'content-type': AGENT_API_STREAM_CONTENT_TYPE },
  });

const exitFrame = (exitCode: number, more = {}) => ({
  type: 'exit',
  exitCode,
  timedOut: false,
  outputTruncated: false,
  ...more,
});

async function ta(args: string[], answer: Answer, env: Record<string, string> = {}) {
  const t = createTestIo(answer, { env });
  const exit = await run(['vault', 'run', ...args], t.io);
  return { exit, t };
}

describe('ta vault run (spec §5.3)', () => {
  it('§5.3: sends argv, cwd, references and the forwarded variables, never PATH', async () => {
    const env = { PATH: '/agent/bin:/usr/bin', LANG: 'C.UTF-8', TAUBE_DISPATCHER: 'session-1' };
    const { exit, t } = await ta(
      [
        '--env',
        'GH_TOKEN=github.pat',
        '--stdin',
        'db.password',
        '--timeout',
        '60',
        '--',
        'gh',
        'pr',
        'list',
      ],
      () => ndjson(exitFrame(0)),
      env,
    );

    expect(exit).toBe(0);
    expect(t.requests[0]?.url.href).toBe(
      `${ADDRESS}${AGENT_API_BASE_PATH}${AGENT_API_PATH.vaultRun}`,
    );
    expect(t.requests[0]?.method).toBe('POST');
    expect(t.requests[0]?.body).toEqual({
      argv: ['gh', 'pr', 'list'],
      cwd: '/workspace',
      env: [{ variable: 'GH_TOKEN', entry: 'github', field: 'pat' }],
      stdin: { entry: 'db', field: 'password' },
      forwardedEnv: { LANG: 'C.UTF-8' },
      timeoutSeconds: 60,
      dispatcher: 'session-1',
    });
  });

  it('§5.3: everything after `--` belongs to the program, also `--help`', async () => {
    const { exit, t } = await ta(['--', 'gh', '--help'], () => ndjson(exitFrame(0)));

    expect(exit).toBe(0);
    expect((t.requests[0]?.body as { argv: string[] }).argv).toEqual(['gh', '--help']);
  });

  it('§5.3: a wrong command line exits 2 without a call', async () => {
    for (const args of [
      ['gh', 'pr', 'list'],
      ['--'],
      ['--env', 'GH_TOKEN', '--', 'gh'],
      ['--env', 'GH_TOKEN=github', '--', 'gh'],
      ['--stdin', '.pat', '--', 'gh'],
      ['--timeout', 'soon', '--', 'gh'],
    ]) {
      const { exit, t } = await ta(args, () => ndjson(exitFrame(0)));

      expect(exit).toBe(2);
      expect(t.requests).toEqual([]);
      expect(t.written.stdout).toBe('');
      expect(JSON.parse(t.written.stderr)).toMatchObject({ code: AGENT_API_ERROR.usage });
    }
  });

  it('§5.3: writes the masked output to its stream and ends with the program exit code', async () => {
    const frames = [
      { type: 'output', stream: 'stdout', data: 'token: ***\n' },
      { type: 'output', stream: 'stderr', data: 'warning\n' },
      exitFrame(3),
    ];
    const { exit, t } = await ta(['--', 'gh', 'api', 'user'], () => ndjson(...frames));

    expect(exit).toBe(3);
    expect(t.written).toEqual({ stdout: 'token: ***\n', stderr: 'warning\n' });
  });

  it('§5.3: the time limit ends with 124, a cut output says so', async () => {
    const frames = [exitFrame(-1, { timedOut: true, outputTruncated: true })];
    const { exit, t } = await ta(['--', 'gh'], () => ndjson(...frames));

    expect(exit).toBe(124);
    expect(t.written.stderr).toContain('output cut');
    expect(t.written.stderr).toContain(VAULT_ERROR.runTimeout);
  });

  it('§5.3: a refusal is JSON on stderr with exit code 125', async () => {
    const refused = { error: 'not allowed', code: VAULT_ERROR.programNotAllowed };
    const { exit, t } = await ta(['--', 'bash', '-c', 'env'], () => json(refused, 403));

    expect(exit).toBe(125);
    expect(t.written.stdout).toBe('');
    expect(JSON.parse(t.written.stderr)).toMatchObject({ code: VAULT_ERROR.programNotAllowed });
  });

  it('§5.3: an error frame or a stream without an end fails with 125', async () => {
    const failed = await ta(['--', 'gh'], () =>
      ndjson({ type: 'error', code: VAULT_ERROR.runFailed }),
    );
    const cut = await ta(['--', 'gh'], () =>
      ndjson({ type: 'output', stream: 'stdout', data: 'x' }),
    );
    const garbage = await ta(['--', 'gh'], () => new Response('{"type":"nope"}\n'));

    expect([failed.exit, cut.exit, garbage.exit]).toEqual([125, 125, 125]);
    expect(JSON.parse(failed.t.written.stderr)).toMatchObject({ code: VAULT_ERROR.runFailed });
  });

  it('§5.3: SIGINT aborts the call so the server kills the program; exit 130', async () => {
    let seen: AbortSignal | undefined;
    const t = createTestIo((request) => {
      seen = request.signal;
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(
            new TextEncoder().encode('{"type":"output","stream":"stdout","data":"a"}\n'),
          );
          request.signal?.addEventListener('abort', () => controller.error(new Error('aborted')));
          queueMicrotask(() => t.interrupt());
        },
      });
      return new Response(body);
    });
    const exit = await run(['vault', 'run', '--', 'sleep', '100'], t.io);

    expect(exit).toBe(130);
    expect(seen?.aborted).toBe(true);
  });
});
