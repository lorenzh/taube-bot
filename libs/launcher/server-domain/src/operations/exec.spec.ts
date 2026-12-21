import { afterEach, describe, expect, it } from 'bun:test';
import { muxFrame } from '@taube-bot/launcher/server-data';
import { ExecId } from '@taube-bot/platform/launcher-contracts';
import {
  EXEC_UUID,
  inspected,
  launcherFixture,
  managedBy,
  readFrames,
  RESEARCH,
  stopFixture,
} from '../testing/launcher-fixture';

const EXEC_ID = `agent-research.${EXEC_UUID}`;

const MANAGED = { 'GET /containers/agent-research/json': inspected(managedBy('agent'), true) };

function execRoutes(output: Uint8Array, exitCode = 0, waitForStdinEnd = false) {
  return {
    ...MANAGED,
    'POST /containers/agent-research/exec': { status: 201, json: { Id: 'd-exec' } },
    'POST /exec/d-exec/start': { hijack: output, waitForStdinEnd },
    'GET /exec/d-exec/json': { status: 200, json: { Running: false, ExitCode: exitCode } },
  };
}

afterEach(stopFixture);

describe('exec', () => {
  it('§2.2: streams the output of an exec and ends with its exit code', async () => {
    const output = Buffer.concat([muxFrame(1, 'setup: ok\n'), muxFrame(2, 'apt: warning\n')]);
    const { launcher, find } = launcherFixture(execRoutes(output, 3));

    const session = await launcher.exec(RESEARCH, {
      argv: ['taube-bot-setup', 'global'],
      cwd: '/workspace',
    });

    if (!session.ok) throw new Error(session.code);
    expect(await readFrames(session.value.frames)).toEqual([
      { type: 'started', execId: ExecId.parse(EXEC_ID) },
      { type: 'output', stream: 'stdout', data: 'setup: ok\n' },
      { type: 'output', stream: 'stderr', data: 'apt: warning\n' },
      { type: 'exit', exitCode: 3 },
    ]);
    expect(find('POST /containers/agent-research/exec')?.body).toEqual({
      Cmd: ['taube-bot-setup', 'global'],
      Env: [`TAUBE_BOT_EXEC_ID=${EXEC_ID}`],
      WorkingDir: '/workspace',
      Tty: false,
      AttachStdin: false,
      AttachStdout: true,
      AttachStderr: true,
    });
  });

  it('§8.2: writes the token on stdin and closes stdin', async () => {
    const { launcher, find } = launcherFixture(execRoutes(new Uint8Array(0), 0, true));

    const session = await launcher.exec(RESEARCH, {
      argv: ['sh', '-c', 'umask 377 && cat > /run/taube-bot/token'],
      stdin: 'synthetic-agent-token',
    });

    if (!session.ok) throw new Error(session.code);
    expect((await readFrames(session.value.frames)).at(-1)).toEqual({ type: 'exit', exitCode: 0 });
    expect(find('POST /exec/d-exec/start')).toMatchObject({
      stdin: 'synthetic-agent-token',
      stdinClosed: true,
    });
  });

  it('§11.7: forwards input to a running exec with a TTY', async () => {
    const prompt = new TextEncoder().encode('Paste code here: ');
    const { launcher, find } = launcherFixture(execRoutes(prompt, 0, true));

    const session = await launcher.exec(RESEARCH, { argv: ['claude', 'setup-token'], tty: true });
    if (!session.ok) throw new Error(session.code);
    const input = await launcher.input(session.value.execId, 'SYN-CODE\r');

    expect(input).toEqual({ ok: true, value: undefined });
    const start = find('POST /exec/d-exec/start');
    // The fake reads the socket on its own; wait until the input has arrived.
    for (let tries = 0; start?.stdin === '' && tries < 100; tries += 1) await Bun.sleep(5);
    expect(start).toMatchObject({ stdin: 'SYN-CODE\r', stdinClosed: false });
    session.value.detach();
  });

  it('§8.1: an exec in a stopped container fails with container-not-running', async () => {
    const { launcher } = launcherFixture({
      ...MANAGED,
      'POST /containers/agent-research/exec': { status: 409, json: {} },
    });

    expect(await launcher.exec(RESEARCH, { argv: ['true'] })).toEqual({
      ok: false,
      code: 'launcher.container-not-running',
    });
  });

  it('§8.1: logs neither environment values nor stdin', async () => {
    const { launcher, logLines } = launcherFixture(execRoutes(new Uint8Array(0), 0, true));

    const session = await launcher.exec(RESEARCH, {
      argv: ['vault-run-helper'],
      env: { SYNTHETIC_API_KEY: 'synthetic-vault-value' },
      stdin: 'synthetic-stdin-secret',
    });
    if (!session.ok) throw new Error(session.code);
    await readFrames(session.value.frames);

    expect(logLines.join('\n')).not.toMatch(/synthetic-vault-value|synthetic-stdin-secret/);
  });
});

describe('exec safeguards', () => {
  it('§8.1: refuses exec in an agent-* container that the launcher did not create', async () => {
    const { launcher, calls } = launcherFixture({
      ...execRoutes(new Uint8Array(0)),
      'GET /containers/agent-research/json': inspected({}, true),
    });

    expect(await launcher.exec(RESEARCH, { argv: ['id'] })).toEqual({
      ok: false,
      code: 'launcher.forbidden-container',
    });
    expect(calls()).not.toContain('POST /containers/agent-research/exec');
  });

  it('§8.5: ends an exec whose output nobody reads with exec-output-overflow', async () => {
    const output = Buffer.concat([muxFrame(1, 'x'.repeat(600)), muxFrame(1, 'y'.repeat(600))]);
    const { launcher } = launcherFixture(execRoutes(output), { maxBufferedBytes: 1000 });

    const session = await launcher.exec(RESEARCH, { argv: ['yes'] });
    if (!session.ok) throw new Error(session.code);
    await Bun.sleep(50);

    expect((await readFrames(session.value.frames)).slice(-2)).toEqual([
      { type: 'output', stream: 'stdout', data: 'x'.repeat(600) },
      { type: 'error', code: 'launcher.exec-output-overflow' },
    ]);
  });

  it('§2.2: waits for Docker to report the exit code after the output ended', async () => {
    let looks = 0;
    const { launcher } = launcherFixture({
      ...execRoutes(muxFrame(1, 'done\n')),
      'GET /exec/d-exec/json': () => {
        looks += 1;
        return looks < 3
          ? { status: 200, json: { Running: true, ExitCode: null } }
          : { status: 200, json: { Running: false, ExitCode: 0 } };
      },
    });

    const session = await launcher.exec(RESEARCH, { argv: ['true'] });
    if (!session.ok) throw new Error(session.code);

    expect((await readFrames(session.value.frames)).at(-1)).toEqual({ type: 'exit', exitCode: 0 });
  });

  it('§2.2: ends with an error when Docker never reports an exit code', async () => {
    const { launcher } = launcherFixture({
      ...execRoutes(new Uint8Array(0)),
      'GET /exec/d-exec/json': { status: 200, json: { Running: true, ExitCode: null } },
    });

    const session = await launcher.exec(RESEARCH, { argv: ['true'] });
    if (!session.ok) throw new Error(session.code);

    expect((await readFrames(session.value.frames)).at(-1)).toEqual({
      type: 'error',
      code: 'launcher.docker-failed',
    });
  });

  it('§11.7: an exec whose caller left before reading takes no more input', async () => {
    const { launcher } = launcherFixture(execRoutes(new Uint8Array(0), 0, true));

    const session = await launcher.exec(RESEARCH, { argv: ['claude', 'setup-token'], tty: true });
    if (!session.ok) throw new Error(session.code);
    session.value.detach();

    expect(await launcher.input(session.value.execId, 'SYN-CODE\r')).toEqual({
      ok: false,
      code: 'launcher.exec-not-found',
    });
  });
});

describe('kill', () => {
  it('§8.1: signals the processes of that exec inside its own container', async () => {
    const { launcher, find } = launcherFixture(execRoutes(new Uint8Array(0)));

    const killed = await launcher.kill(ExecId.parse(EXEC_ID), 'TERM');

    expect(killed).toEqual({ ok: true, value: undefined });
    const cmd = (find('POST /containers/agent-research/exec')?.body as { Cmd: string[] }).Cmd;
    expect(cmd.slice(0, 2)).toEqual(['sh', '-c']);
    expect(cmd.slice(3)).toEqual(['sh', EXEC_ID, 'TERM']);
  });
});
