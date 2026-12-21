import {
  errorResponse,
  lines,
  noContent,
  streamResponse,
  useFakeLauncher,
} from '@taube-bot/platform/launcher-client/testing';
import { LAUNCHER_CLIENT_ERROR } from '@taube-bot/platform/launcher-client';
import { ExecId, LAUNCHER_ERROR } from '@taube-bot/platform/launcher-contracts';
import { AgentId, RequestId, TaubeSessionId } from '@taube-bot/shared/contracts';
import { describe, expect, it } from 'bun:test';
import { createTaubeClient } from './client';
import { TAUBE_ERROR } from './error-codes.constants';
import {
  json,
  receipt,
  REQUEST_IDS,
  SESSION_IDS,
  sessionRecord,
  surfacesOutput,
} from './parse/fixtures';
import { TESTED_TAUBE_VERSIONS } from './taube.constants';

/** One frame is one NDJSON line, which the launcher client caps at 1 MiB. */
const FRAME_CHARS = 512 * 1024;
const EXEC_ID = ExecId.parse('agent-research.00000000-0000-4000-8000-000000000001');

/** A fake exec that prints the chunks and exits. */
const execAnswer = (
  chunks: { stream: 'stdout' | 'stderr'; data: string }[],
  exitCode = 0,
): Response =>
  streamResponse(
    lines(
      { type: 'started', execId: EXEC_ID },
      ...chunks.map((chunk) => ({ type: 'output', ...chunk })),
      { type: 'exit', exitCode },
    ),
  );
const stdout = (data: string) => ({ stream: 'stdout' as const, data });
const stderr = (data: string) => ({ stream: 'stderr' as const, data });

const AGENT = AgentId.parse('research');
const REQUEST = RequestId.parse(REQUEST_IDS.a);
const SESSION = TaubeSessionId.parse(SESSION_IDS.a);
const DONE = { turnNumber: 1, source: 'final', text: 'Done\n' };

describe('Taube client through the launcher', () => {
  const startFake = useFakeLauncher();

  function setup(answer: () => Response) {
    const { client, fake } = startFake({ exec: answer, kill: () => noContent() });
    return { taube: createTaubeClient(client), fake };
  }

  it('§10.2: dispatches a new session in the agent container with the prompt on stdin', async () => {
    const { taube, fake } = setup(() =>
      execAnswer([stdout(json(receipt({ resumedFromSessionId: undefined })))]),
    );

    const result = await taube.dispatchNew({
      agentId: AGENT,
      target: { backend: 'codex' },
      requestId: REQUEST,
      prompt: 'Summarize the notes',
    });

    expect(result).toMatchObject({
      ok: true,
      value: { sessionId: SESSION_IDS.b, status: 'registered' },
    });
    expect(fake.calls[0]).toMatchObject({
      operation: 'exec',
      params: { name: 'agent-research' },
      body: { stdin: 'Summarize the notes' },
    });
    expect((fake.calls[0]?.body as { argv: string[] }).argv.slice(0, 3)).toEqual([
      'taube',
      'dispatch',
      'codex',
    ]);
  });

  it('§10.4: the prompt goes to stdin, never into argv', async () => {
    const { taube, fake } = setup(() => execAnswer([stdout(json(receipt()))]));

    await taube.dispatchNew({
      agentId: AGENT,
      target: { backend: 'claude' },
      requestId: REQUEST,
      prompt: 'synthetic-secret-prompt',
    });

    const body = fake.calls[0]?.body as { argv: string[]; stdin: string };
    expect(body.stdin).toBe('synthetic-secret-prompt');
    expect(body.argv.join(' ')).not.toContain('synthetic-secret-prompt');
  });

  it('§8.1: a prompt over the launcher body limit is refused by the launcher, not cut', async () => {
    const { taube, fake } = setup(() => execAnswer([stdout(json(receipt()))]));

    const result = await taube.dispatchNew({
      agentId: AGENT,
      target: { backend: 'claude' },
      requestId: REQUEST,
      prompt: 'x'.repeat(2 * 1024 * 1024),
    });

    expect(result).toEqual({ ok: false, code: LAUNCHER_ERROR.invalidRequest });
    expect(fake.calls).toHaveLength(0);
  });

  it('§10.2: aborting a wait ends it and kills the Taube process', async () => {
    const { client, fake } = startFake({
      exec: () => streamResponse(lines({ type: 'started', execId: EXEC_ID }), { hold: true }),
      kill: () => noContent(),
    });
    const abort = new AbortController();

    const waiting = createTaubeClient(client).waitForSession({
      agentId: AGENT,
      sessionId: SESSION,
      signal: abort.signal,
    });
    await Bun.sleep(30);
    abort.abort();

    expect(await waiting).toEqual({
      ok: false,
      code: LAUNCHER_CLIENT_ERROR.aborted,
      kill: { ok: true, value: undefined },
    });
    expect(fake.calls.map((call) => call.operation)).toEqual(['exec', 'kill']);
  });

  it('§9.4: a follow-up gets a new Taube ID that names the session it continues', async () => {
    const { taube, fake } = setup(() => execAnswer([stdout(json(receipt()))]));

    const result = await taube.dispatchFollowUp({
      agentId: AGENT,
      sessionId: SESSION,
      requestId: REQUEST,
      prompt: 'And now the next point',
    });

    expect(result).toMatchObject({
      ok: true,
      value: { sessionId: SESSION_IDS.b, resumedFromSessionId: SESSION_IDS.a },
    });
    expect((fake.calls[0]?.body as { argv: string[] }).argv).toContain(SESSION);
  });

  it('§10.2: a refusal comes back with the exit code and what Taube printed on stderr', async () => {
    const { taube } = setup(() => execAnswer([stderr('taube: Session x is failed.\n')], 1));

    expect(await taube.stopSession({ agentId: AGENT, sessionId: SESSION })).toEqual({
      ok: false,
      code: TAUBE_ERROR.commandFailed,
      exitCode: 1,
      stderr: 'taube: Session x is failed.\n',
    });
  });

  it('§10.2: stop runs in the scope of the main agent unless the call names another', async () => {
    const { taube, fake } = setup(() =>
      execAnswer([stdout(json({ sessionId: SESSION_IDS.a, status: 'stopping' }))]),
    );

    await taube.stopSession({ agentId: AGENT, sessionId: SESSION });
    await taube.stopSession({ agentId: AGENT, sessionId: SESSION, scope: { kind: 'all' } });

    const argvs = fake.calls.map((call) => (call.body as { argv: string[] }).argv);
    expect(argvs[0]).toContain('taube-bot:research');
    expect(argvs[1]).toContain('--all');
  });

  it('§8.1: a stopped container is the launcher error, not a Taube one', async () => {
    const { taube } = setup(() => errorResponse(LAUNCHER_ERROR.containerNotRunning, 409));

    expect(await taube.readVersion(AGENT)).toEqual({
      ok: false,
      code: LAUNCHER_ERROR.containerNotRunning,
    });
  });

  it('§10.3: reads the Taube version of the container and flags an untested one', async () => {
    const tested = setup(() => execAnswer([stdout(`${TESTED_TAUBE_VERSIONS[0]}\n`)]));
    const old = setup(() => execAnswer([stdout('0.8.0\n')]));

    expect(await tested.taube.readVersion(AGENT)).toMatchObject({
      ok: true,
      value: { tested: true },
    });
    expect(await old.taube.readVersion(AGENT)).toEqual({
      ok: true,
      value: { version: '0.8.0', tested: false },
    });
  });

  it('§10.2: output over the buffer cap is refused and the process is killed', async () => {
    const chunk = { stream: 'stdout' as const, data: 'x'.repeat(FRAME_CHARS) };
    const { client, fake } = startFake({
      exec: () =>
        streamResponse(
          lines(
            { type: 'started', execId: EXEC_ID },
            ...Array.from({ length: 64 }, () => ({ type: 'output', ...chunk })),
          ),
          { hold: true },
        ),
      kill: () => noContent(),
    });

    expect(await createTaubeClient(client).readVersion(AGENT)).toEqual({
      ok: false,
      code: TAUBE_ERROR.invalidOutput,
      kill: { ok: true, value: undefined },
    });
    expect(fake.calls.map((call) => call.operation)).toEqual(['exec', 'kill']);
  });

  it('§10.2: a bad frame in the middle of a run ends the call and kills the process', async () => {
    const { client, fake } = startFake({
      exec: () =>
        streamResponse(
          [
            ...lines({ type: 'started', execId: EXEC_ID }, { type: 'output', ...stdout('0.8') }),
            '{"type":"out\n',
          ],
          { hold: true },
        ),
      kill: () => noContent(),
    });

    expect(await createTaubeClient(client).readVersion(AGENT)).toEqual({
      ok: false,
      code: LAUNCHER_CLIENT_ERROR.invalidResponse,
      kill: { ok: true, value: undefined },
    });
    expect(fake.calls.map((call) => call.operation)).toEqual(['exec', 'kill']);
  });

  it('§10.2: a kill that fails after an abort stays visible on the result', async () => {
    const { client } = startFake({
      exec: () => streamResponse(lines({ type: 'started', execId: EXEC_ID }), { hold: true }),
      kill: () => errorResponse(LAUNCHER_ERROR.execNotFound, 404),
    });
    const abort = new AbortController();

    const waiting = createTaubeClient(client).waitForSession({
      agentId: AGENT,
      sessionId: SESSION,
      signal: abort.signal,
    });
    await Bun.sleep(30);
    abort.abort();

    expect(await waiting).toEqual({
      ok: false,
      code: LAUNCHER_CLIENT_ERROR.aborted,
      kill: { ok: false, code: LAUNCHER_ERROR.execNotFound },
    });
  });

  it('§10.2: output that is not the promised JSON is invalid-output', async () => {
    const { taube } = setup(() => execAnswer([stdout('not json\n')]));

    expect(await taube.listSessions({ agentId: AGENT })).toEqual({
      ok: false,
      code: TAUBE_ERROR.invalidOutput,
    });
  });

  it('§2.4: lists the sessions of the main agent', async () => {
    const { taube } = setup(() => execAnswer([stdout(json({ sessions: [sessionRecord()] }))]));

    const result = await taube.listSessions({ agentId: AGENT, status: 'running' });

    expect(result.ok && result.value.map(({ id }) => id)).toEqual([SESSION_IDS.a]);
  });

  it('§10.2: reads the models, efforts and modes of a backend', async () => {
    const { taube } = setup(() => execAnswer([stdout(json(surfacesOutput))]));

    expect(await taube.readSurface(AGENT, 'codex')).toMatchObject({
      ok: true,
      value: { effortIds: ['low', 'high'] },
    });
  });

  it('§10.2: waits for a sub-agent and returns its answer', async () => {
    const { taube } = setup(() =>
      execAnswer([stdout(json({ sessions: [sessionRecord({ result: DONE })] }))]),
    );

    const result = await taube.waitForSession({
      agentId: AGENT,
      sessionId: SESSION,
      scope: { kind: 'all' },
    });

    expect(result.ok && result.value[0]?.result).toEqual(DONE);
  });
});

describe('Taube client: configuration', () => {
  const startFake = useFakeLauncher();

  it('§10.2: applies the configuration calls in order and stops at the first that fails', async () => {
    let call = 0;
    const { client, fake } = startFake({
      exec: () => execAnswer([stderr('taube: bad value\n')], ++call === 3 ? 1 : 0),
    });

    const result = await createTaubeClient(client).applyConfig(AGENT, { maxSessions: 4 });

    expect(result).toMatchObject({ ok: false, code: TAUBE_ERROR.commandFailed, exitCode: 1 });
    expect(fake.calls).toHaveLength(3);
  });

  it('§10.2: applies every call when none fails', async () => {
    const { client, fake } = startFake({ exec: () => execAnswer([stdout('ok\n')]) });

    const result = await createTaubeClient(client).applyConfig(AGENT, { maxSessions: 4 });

    expect(result).toEqual({ ok: true, value: undefined });
    expect(fake.calls).toHaveLength(6);
  });

  it('§10: reads the effective configuration of a backend', async () => {
    const { client } = startFake({
      exec: () =>
        execAnswer([
          stdout(
            json({
              target: 'codex',
              values: { permissionMode: 'deny', allow: ['read'], sessionMode: 'workspace-write' },
            }),
          ),
        ]),
    });

    expect(await createTaubeClient(client).readEffectiveConfig(AGENT, 'codex')).toEqual({
      ok: true,
      value: { permissionMode: 'deny', allow: ['read'], sessionMode: 'workspace-write' },
    });
  });
});
