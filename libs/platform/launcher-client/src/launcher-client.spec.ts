import {
  ContainerName,
  LAUNCHER_ERROR,
  type EnsureRequest,
} from '@taube-bot/platform/launcher-contracts';
import { describe, expect, it } from 'bun:test';
import { LAUNCHER_CLIENT_ERROR } from './error-codes.constants';
import { errorResponse, jsonResponse, noContent } from './testing/fake-launcher';
import { useFakeLauncher } from './testing/use-fake-launcher';

const GIB = 1024 * 1024 * 1024;
const RESEARCH = ContainerName.parse('agent-research');
const LOGIN = ContainerName.parse('login-claude');
const ENSURE: EnsureRequest = {
  role: 'agent',
  limits: { memoryBytes: 3 * GIB, cpus: 2 },
  timezone: 'Europe/Berlin',
  claudeToken: 'synthetic-claude-token',
};
const CONTAINER = {
  name: 'agent-research',
  role: 'agent',
  state: 'running',
  containerId: 'c1',
  memoryBytes: 3 * GIB,
};

describe('launcher client', () => {
  const startFake = useFakeLauncher();

  it('§8.1: ensure and recreate send the settings and return the action', async () => {
    const { client, fake } = startFake({
      ensure: () => jsonResponse({ action: 'created', containerId: 'c1' }),
      recreate: () => jsonResponse({ action: 'recreated', containerId: 'c2' }),
    });

    expect(await client.ensure(RESEARCH, ENSURE)).toEqual({
      ok: true,
      value: { action: 'created', containerId: 'c1' },
    });
    expect(await client.recreate(RESEARCH, ENSURE)).toEqual({
      ok: true,
      value: { action: 'recreated', containerId: 'c2' },
    });
    expect(fake.calls.map(({ operation, params, body }) => ({ operation, params, body }))).toEqual([
      { operation: 'ensure', params: { name: 'agent-research' }, body: ENSURE },
      { operation: 'recreate', params: { name: 'agent-research' }, body: ENSURE },
    ]);
  });

  it('§8.1: start, stop and remove answer ok without a value', async () => {
    const { client, fake } = startFake({ start: noContent, stop: noContent, remove: noContent });

    expect(await client.start(RESEARCH)).toEqual({ ok: true, value: undefined });
    expect(await client.stop(RESEARCH)).toEqual({ ok: true, value: undefined });
    expect(await client.remove(LOGIN)).toEqual({ ok: true, value: undefined });
    expect(fake.calls.map(({ method, path }) => `${method} ${path}`)).toEqual([
      'POST /containers/agent-research/start',
      'POST /containers/agent-research/stop',
      'DELETE /containers/login-claude',
    ]);
  });

  it('§8.1, §8.4: status lists the containers and host gives the memory budget', async () => {
    const host = { memTotalBytes: 8 * GIB, agentBudgetBytes: 6 * GIB, cpus: 4 };
    const { client } = startFake({
      status: () => jsonResponse({ containers: [CONTAINER] }),
      host: () => jsonResponse(host),
    });

    const status = await client.status();
    expect(status.ok && status.value.map(({ name }) => name)).toEqual([RESEARCH]);
    expect(await client.host()).toEqual({ ok: true, value: host });
  });

  it('§2.4: a status request that hangs ends when its signal aborts', async () => {
    const { client } = startFake({ status: () => new Promise<Response>(() => undefined) });
    const controller = new AbortController();

    const status = client.status({ signal: controller.signal });
    controller.abort();

    expect(await status).toEqual({ ok: false, code: LAUNCHER_CLIENT_ERROR.aborted });
  });

  it('§8.1: every launcher error code comes back as a typed code, not a throw', async () => {
    const { client } = startFake({
      ensure: () => errorResponse(LAUNCHER_ERROR.containerRunning, 409),
      start: () => errorResponse(LAUNCHER_ERROR.budgetExceeded, 409),
      stop: () => errorResponse(LAUNCHER_ERROR.containerNotFound, 404),
      remove: () => errorResponse(LAUNCHER_ERROR.forbiddenContainer, 403),
      recreate: () => errorResponse(LAUNCHER_ERROR.imageMissing, 409),
      status: () => errorResponse(LAUNCHER_ERROR.dockerFailed, 502),
    });

    expect(await client.ensure(RESEARCH, ENSURE)).toEqual({
      ok: false,
      code: 'launcher.container-running',
    });
    expect(await client.start(RESEARCH)).toEqual({ ok: false, code: 'launcher.budget-exceeded' });
    expect(await client.stop(RESEARCH)).toEqual({
      ok: false,
      code: 'launcher.container-not-found',
    });
    expect(await client.remove(RESEARCH)).toEqual({
      ok: false,
      code: 'launcher.forbidden-container',
    });
    expect(await client.recreate(RESEARCH, ENSURE)).toEqual({
      ok: false,
      code: 'launcher.image-missing',
    });
    expect(await client.status()).toEqual({ ok: false, code: 'launcher.docker-failed' });
  });

  it('§8.1: a wrong secret is answered with launcher.unauthorized', async () => {
    const { client, fake } = startFake(
      { status: () => jsonResponse({ containers: [] }) },
      {
        secret: 'a-secret-the-launcher-does-not-know',
      },
    );

    expect(await client.status()).toEqual({ ok: false, code: LAUNCHER_ERROR.unauthorized });
    expect(fake.calls).toEqual([]);
  });

  it('§8.1: an answer that does not match the contract is invalid-response', async () => {
    const { client } = startFake({
      status: () => jsonResponse({ containers: [{ ...CONTAINER, name: 'nginx' }] }),
      host: () => jsonResponse({ memTotalBytes: 'a lot' }),
      ensure: () => new Response('<html>bad gateway</html>', { status: 502 }),
      stop: () => jsonResponse({ code: 'launcher.something-new' }, 409),
    });

    const invalid = { ok: false, code: LAUNCHER_CLIENT_ERROR.invalidResponse } as const;
    expect(await client.status()).toEqual(invalid);
    expect(await client.host()).toEqual(invalid);
    expect(await client.ensure(RESEARCH, ENSURE)).toEqual(invalid);
    expect(await client.stop(RESEARCH)).toEqual(invalid);
  });

  it('§8.1: an unreachable launcher is unreachable, not a throw', async () => {
    const { client, fake } = startFake({});
    await fake.stop();

    expect(await client.status()).toEqual({ ok: false, code: LAUNCHER_CLIENT_ERROR.unreachable });
  });

  it('§8.1: a launcher that does not answer in time is a timeout', async () => {
    const { client } = startFake(
      { status: () => new Promise<Response>(() => undefined) },
      {
        timeoutMs: 50,
      },
    );

    expect(await client.status()).toEqual({ ok: false, code: LAUNCHER_CLIENT_ERROR.timeout });
  });

  it('§8.1: a launcher that stalls in the middle of an answer is a timeout', async () => {
    const stalled = new ReadableStream<Uint8Array>({ pull: () => new Promise(() => undefined) });
    const { client } = startFake({ status: () => new Response(stalled) }, { timeoutMs: 50 });

    expect(await client.status()).toEqual({ ok: false, code: LAUNCHER_CLIENT_ERROR.timeout });
  });
});
