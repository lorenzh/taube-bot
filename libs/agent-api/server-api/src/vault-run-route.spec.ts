import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import {
  AGENT_API_BASE_PATH,
  AGENT_API_LIMITS,
  AGENT_API_PATH,
  AGENT_API_STREAM_CONTENT_TYPE,
} from '@taube-bot/agent-api/contracts';
import { createTestAgentApi, RESEARCH } from '@taube-bot/agent-api/server-domain/testing';
import { AUDIT_EVENT_TYPE, type AuditEvent } from '@taube-bot/audit/contracts';
import {
  lines,
  noContent,
  streamResponse,
  useFakeLauncher,
  type Handler,
} from '@taube-bot/platform/launcher-client/testing';
import { createLogger } from '@taube-bot/platform/server-kit';
import { SHARED_ERROR } from '@taube-bot/shared/contracts';
import { VAULT_ERROR } from '@taube-bot/vault/contracts';
import { createVaultRunner } from '@taube-bot/vault/server-domain';
import {
  CANARY,
  createTestVault,
  githubEntry,
  setValuesAsApp,
  type TestVault,
} from '@taube-bot/vault/server-domain/testing';
import { Hono } from 'hono';
import { createAgentApiRoutes } from './agent-api-routes';

const EXEC_ID = 'agent-research.00000000-0000-4000-8000-000000000003';
const STARTED = { type: 'started', execId: EXEC_ID };
const PATH = `${AGENT_API_BASE_PATH}${AGENT_API_PATH.vaultRun}`;

const INPUT = {
  argv: ['gh', 'pr', 'list'],
  cwd: '/workspace',
  env: [{ variable: 'GH_TOKEN', entry: 'github', field: 'pat' }],
  stdin: null,
  forwardedEnv: { LANG: 'C.UTF-8' },
  dispatcher: 'session-of-subagent',
};

let vault: TestVault;
let logged: string[];
const servers: ReturnType<typeof Bun.serve>[] = [];

beforeEach(() => {
  vault = createTestVault();
  logged = [];
  const entry = vault.vault.user.create(githubEntry());
  if (!entry.ok) throw new Error(entry.code);
  setValuesAsApp(vault.vault, entry.value.id, { pat: CANARY });
  vault.vault.user.assign(entry.value.id, RESEARCH);
});

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.stop(true)));
});

const runEvents = (): AuditEvent[] =>
  vault.audit
    .list({ limit: 100 })
    .events.filter((event): event is AuditEvent => event.type.startsWith('run-'))
    .reverse();

describe('POST /vault-run (spec §5.3)', () => {
  const startFake = useFakeLauncher();

  /** The agent API on a real port, with a vault runner on the fake launcher. */
  function serve(handlers: Partial<Record<'exec' | 'kill', Handler>>) {
    const { client, fake } = startFake(handlers);
    const logger = createLogger({
      level: 'debug',
      clock: vault.clock,
      write: (line) => logged.push(line),
    });
    const vaultRunner = createVaultRunner({
      vault: vault.vault,
      audit: vault.audit,
      launcher: client,
      clock: vault.clock,
      logger,
      onRunStarted: () => undefined,
      onRunEnded: () => undefined,
      killWaitMs: 1_000,
    });
    const api = createTestAgentApi({ ...vault, vaultRunner });
    const app = new Hono().route(
      AGENT_API_BASE_PATH,
      createAgentApiRoutes({ service: api.service, logger }),
    );
    const server = Bun.serve({ port: 0, idleTimeout: 0, fetch: app.fetch });
    servers.push(server);
    const post = (body: unknown, signal?: AbortSignal) =>
      fetch(new URL(PATH, server.url), {
        method: 'POST',
        headers: {
          authorization: `Bearer ${api.tokenOf(RESEARCH)}`,
          'content-type': 'application/json',
        },
        body: typeof body === 'string' ? body : JSON.stringify(body),
        ...(signal === undefined ? {} : { signal }),
      });
    return { api, fake, post };
  }

  it('§5.3: a started run streams masked output and the exit code; no value in the answer', async () => {
    const { post } = serve({
      exec: () =>
        streamResponse(
          lines(
            STARTED,
            { type: 'output', stream: 'stdout', data: `token=${CANARY}\n` },
            { type: 'exit', exitCode: 0 },
          ),
        ),
    });

    const response = await post(INPUT);
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe(AGENT_API_STREAM_CONTENT_TYPE);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(
      body
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line) as unknown),
    ).toEqual([
      { type: 'output', stream: 'stdout', data: 'token=***\n' },
      { type: 'exit', exitCode: 0, timedOut: false, outputTruncated: false },
    ]);
    expect(body).not.toContain(CANARY);
    expect(logged.join('\n')).not.toContain(CANARY);
  });

  it("§5: `sh -c 'echo $GH_TOKEN'` is 403 program-not-allowed and audited", async () => {
    const { fake, post } = serve({});

    const response = await post({ ...INPUT, argv: ['sh', '-c', 'echo $GH_TOKEN'] });

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: VAULT_ERROR.programNotAllowed });
    expect(fake.calls).toEqual([]);
    expect(runEvents()).toMatchObject([{ type: AUDIT_EVENT_TYPE.runRejected }]);
  });

  it('§6: a run in a turn links to the turn and names the Taube session of the caller', async () => {
    const { api, post } = serve({
      exec: () => streamResponse(lines(STARTED, { type: 'exit', exitCode: 0 })),
    });
    api.startTurn(RESEARCH, 'req-7', 'session-main');

    await (await post(INPUT)).text();

    expect(runEvents()[0]).toMatchObject({
      type: AUDIT_EVENT_TYPE.runStarted,
      taubeSessionId: 'session-of-subagent',
      link: { kind: 'turn', turnId: 'req-7' },
    });
  });

  it('§10.4: refuses PATH among the forwarded variables, a body over the cap and no JSON', async () => {
    const { fake, post } = serve({});

    const withPath = await post({ ...INPUT, forwardedEnv: { PATH: '/tmp/attacker' } });
    const large = await post({
      ...INPUT,
      argv: ['gh', 'x'.repeat(AGENT_API_LIMITS.vaultRunBodyBytes)],
    });
    const notJson = await post('gh pr list');

    expect(withPath.status).toBe(400);
    expect(await withPath.json()).toMatchObject({ code: SHARED_ERROR.invalidInput });
    expect(large.status).toBe(413);
    expect(notJson.status).toBe(400);
    expect(fake.calls).toEqual([]);
    expect(runEvents()).toEqual([]);
  });

  it('§5.3: when `ta` leaves mid-way the launcher kills the program and the run is audited', async () => {
    const { fake, post } = serve({
      exec: () =>
        streamResponse(
          lines(STARTED, { type: 'output', stream: 'stdout', data: 'working…\n'.repeat(20) }),
          {
            hold: true,
          },
        ),
      kill: () => noContent(),
    });
    const ta = new AbortController();
    const response = await post(INPUT, ta.signal);
    const reader = response.body?.getReader();
    await reader?.read();

    ta.abort();
    for (let waited = 0; !fake.calls.some(({ operation }) => operation === 'kill'); waited += 5) {
      if (waited > 2_000) throw new Error('no kill');
      await Bun.sleep(5);
    }
    await Bun.sleep(20);
    vault.clock.advance(1_000);
    for (let waited = 0; runEvents().length < 2; waited += 5) {
      if (waited > 2_000) throw new Error('no finished event');
      await Bun.sleep(5);
    }

    expect(runEvents().map(({ type }) => type)).toEqual([
      AUDIT_EVENT_TYPE.runStarted,
      AUDIT_EVENT_TYPE.runFinished,
    ]);
  });
});
