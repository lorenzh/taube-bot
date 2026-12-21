import { beforeEach, describe, expect, it } from 'bun:test';
import {
  AGENT_API_ERROR,
  AGENT_API_LIMITS,
  AGENT_API_PATH,
  ERROR_MESSAGES,
} from '@taube-bot/agent-api/contracts';
import {
  createTestAgentApi,
  MAIL,
  RESEARCH,
  TAUBE,
  type TestAgentApi,
} from '@taube-bot/agent-api/server-domain/testing';
import { createLogger, createManualClock } from '@taube-bot/platform/server-kit';
import { SHARED_ERROR, type AgentId } from '@taube-bot/shared/contracts';
import { VAULT_ERROR } from '@taube-bot/vault/contracts';
import {
  CANARY,
  createTestVault,
  githubEntry,
  setValuesAsApp,
} from '@taube-bot/vault/server-domain/testing';
import { createAgentApiRoutes } from './agent-api-routes';

const GITHUB = {
  name: 'github',
  description: 'Pull requests',
  type: 'cli-token',
  host: 'github.com',
  programs: ['gh'],
  openFields: {},
  secretFields: ['pat'],
};

let t: TestAgentApi<ReturnType<typeof createTestVault>>;
let logged: string[];

function routes(service = t.service) {
  const clock = createManualClock(new Date('2026-03-01T10:00:00.000Z'));
  const logger = createLogger({ level: 'debug', clock, write: (line) => logged.push(line) });
  return createAgentApiRoutes({ service, logger });
}

beforeEach(() => {
  t = createTestAgentApi(createTestVault());
  logged = [];
});

interface Call {
  readonly agent?: AgentId;
  readonly method?: string;
  readonly body?: unknown;
  readonly token?: string;
}

/** A call as `ta` makes it: JSON body, the agent's container token. */
function call(path: string, { agent, method = 'GET', body, token }: Call = {}) {
  const bearer = token ?? (agent === undefined ? undefined : t.tokenOf(agent));
  return routes().request(path, {
    method,
    headers: {
      ...(bearer === undefined ? {} : { authorization: `Bearer ${bearer}` }),
      'content-type': 'application/json',
    },
    ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
  });
}

const ALL_ROUTES: readonly [string, string][] = [
  ['POST', AGENT_API_PATH.notify],
  ['GET', AGENT_API_PATH.vault],
  ['GET', `${AGENT_API_PATH.vault}/github`],
  ['POST', AGENT_API_PATH.vault],
  ['PATCH', `${AGENT_API_PATH.vault}/github`],
  ['GET', AGENT_API_PATH.agents],
  ['GET', `${AGENT_API_PATH.chat}/research`],
  ['POST', AGENT_API_PATH.agents],
  ['PATCH', `${AGENT_API_PATH.agents}/research`],
  ['DELETE', `${AGENT_API_PATH.agents}/research`],
  ['PUT', AGENT_API_PATH.globalInstructions],
  ['PUT', AGENT_API_PATH.globalSetup],
  ['GET', '/no-such-route'],
];

describe('every route needs the container token (spec §8.2)', () => {
  it.each(ALL_ROUTES)('§8.2: %s %s without a token is 401', async (method, path) => {
    const response = await call(path, { method, body: '{}' });

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({
      error: ERROR_MESSAGES[AGENT_API_ERROR.unauthorized],
      code: AGENT_API_ERROR.unauthorized,
    });
  });

  it('§8.2: a revoked token is 401 and the log names no token', async () => {
    const token = t.tokenOf(RESEARCH);
    t.revoke(RESEARCH);

    const response = await call(AGENT_API_PATH.vault, { token });

    expect(response.status).toBe(401);
    expect(logged.join('\n')).not.toContain(token);
  });

  it('§8.2: a token over the length cap is 401', async () => {
    const token = 'a'.repeat(AGENT_API_LIMITS.tokenMaxLength + 1);

    expect((await call(AGENT_API_PATH.vault, { token })).status).toBe(401);
  });

  it('§4.1: an unknown route with a token is a JSON 404', async () => {
    const response = await call('/no-such-route', { agent: RESEARCH });

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ code: AGENT_API_ERROR.notFound });
  });

  it('§8.2: answers are not cached', async () => {
    const response = await call(AGENT_API_PATH.vault, { agent: RESEARCH });

    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('§4.1: a failure inside a handler is a JSON 500 without its message in the log', async () => {
    const service = {
      ...t.service,
      notify: () => {
        throw new Error(`leak ${CANARY}`);
      },
    };

    const response = await routes(service).request(AGENT_API_PATH.notify, {
      method: 'POST',
      headers: { authorization: `Bearer ${t.tokenOf(RESEARCH)}` },
      body: '{"text":"hi"}',
    });

    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({ code: AGENT_API_ERROR.internal });
    expect(logged.join('\n')).not.toContain(CANARY);
    expect(logged.join('\n')).toContain('agent api call failed');
  });
});

describe('POST /notify', () => {
  it('§4.2: sends the notification and answers what is left', async () => {
    const response = await call(AGENT_API_PATH.notify, {
      agent: RESEARCH,
      method: 'POST',
      body: { text: '  Done.  ' },
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ sent: true, remaining: 29 });
    expect(t.notifications).toMatchObject([{ agentId: RESEARCH, text: 'Done.' }]);
  });

  it('§4.2: the 31st call within an hour is 429 notify-limit', async () => {
    const send = () =>
      call(AGENT_API_PATH.notify, { agent: RESEARCH, method: 'POST', body: { text: 'Hi' } });
    for (let count = 0; count < AGENT_API_LIMITS.notifyPerHour; count += 1) await send();

    const response = await send();

    expect(response.status).toBe(429);
    expect(await response.json()).toMatchObject({ code: AGENT_API_ERROR.notifyLimit });
    expect(t.notifications).toHaveLength(AGENT_API_LIMITS.notifyPerHour);
  });

  it('§10.4: refuses a missing text, an unknown field, too long a text and no JSON', async () => {
    const bodies = [
      '{}',
      '{"text":"Hi","extra":1}',
      `{"text":"${'x'.repeat(AGENT_API_LIMITS.notifyTextChars + 1)}"}`,
      '{"text":"   "}',
      'not json',
    ];

    const statuses = await Promise.all(
      bodies.map(async (body) => {
        const response = await call(AGENT_API_PATH.notify, {
          agent: RESEARCH,
          method: 'POST',
          body,
        });
        expect(await response.json()).toMatchObject({ code: SHARED_ERROR.invalidInput });
        return response.status;
      }),
    );

    expect(statuses).toEqual([400, 400, 400, 400, 400]);
    expect(t.notifications).toEqual([]);
  });

  it('§8.2: a body over the cap is 413 and not read', async () => {
    const body = JSON.stringify({ text: 'x'.repeat(AGENT_API_LIMITS.notifyBodyBytes) });

    const response = await call(AGENT_API_PATH.notify, { agent: RESEARCH, method: 'POST', body });

    expect(response.status).toBe(413);
    expect(await response.json()).toMatchObject({ code: AGENT_API_ERROR.payloadTooLarge });
    expect(t.notifications).toEqual([]);
  });
});

describe('notify body cap', () => {
  it('§8.2: the notify cap is 8 KiB, and a longest text with JSON escapes fits under it', async () => {
    const text = '\u0001'.repeat(AGENT_API_LIMITS.notifyTextChars);
    const body = JSON.stringify({ text });

    const response = await call(AGENT_API_PATH.notify, { agent: RESEARCH, method: 'POST', body });

    expect(AGENT_API_LIMITS.notifyBodyBytes).toBe(8 * 1024);
    expect(body.length).toBeGreaterThan(3000);
    expect(response.status).toBe(200);
  });
});

describe('Taube commands', () => {
  const PROPOSAL_ROUTES = ALL_ROUTES.slice(7, 12);
  const TAUBE_ROUTES = ALL_ROUTES.slice(5, 12);

  it.each(TAUBE_ROUTES)(
    '§4.2: %s %s is forbidden for an agent that is not Taube',
    async (method, path) => {
      // An invalid body or query must not decide before the check does.
      const response = await call(path, { agent: MAIL, method, body: '{"broken":' });

      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({
        error: ERROR_MESSAGES[AGENT_API_ERROR.forbidden],
        code: AGENT_API_ERROR.forbidden,
      });
    },
  );

  it('§4.2: chat history with an invalid query is forbidden for another agent, 400 for Taube', async () => {
    const path = `${AGENT_API_PATH.chat}/research?limit=0&nonsense=1`;

    expect((await call(path, { agent: MAIL })).status).toBe(403);
    expect((await call(path, { agent: TAUBE })).status).toBe(400);
  });

  it('§4.2: Taube lists the agents', async () => {
    const response = await call(AGENT_API_PATH.agents, { agent: TAUBE });

    expect(response.status).toBe(200);
    const body = (await response.json()) as { agents: { id: string; state: string }[] };
    expect(body.agents.map(({ id }) => id)).toEqual(['taube', 'research', 'mail']);
  });

  it('§4.2: Taube reads the chat of another agent', async () => {
    const response = await call(`${AGENT_API_PATH.chat}/research?limit=5`, { agent: TAUBE });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ agentId: RESEARCH, messages: [], nextBefore: null });
  });

  it('§4.3: the proposals are 501 not-available for Taube until they exist', async () => {
    for (const [method, path] of PROPOSAL_ROUTES) {
      const response = await call(path, { agent: TAUBE, method });

      expect(response.status).toBe(501);
      expect(await response.json()).toMatchObject({ code: AGENT_API_ERROR.notAvailable });
    }
  });

  it('§8.2: a proposal call with a large body is 413', async () => {
    const body = 'x'.repeat(AGENT_API_LIMITS.emptyBodyBytes + 1);

    const response = await call(AGENT_API_PATH.agents, { agent: TAUBE, method: 'POST', body });

    expect(response.status).toBe(413);
  });
});

describe('vault routes', () => {
  it('§5.2: an agent requests an entry and reads it back', async () => {
    const created = await call(AGENT_API_PATH.vault, {
      agent: RESEARCH,
      method: 'POST',
      body: GITHUB,
    });
    const listed = await call(AGENT_API_PATH.vault, { agent: RESEARCH });
    const one = await call(`${AGENT_API_PATH.vault}/github`, { agent: RESEARCH });

    expect(created.status).toBe(201);
    expect(await created.json()).toMatchObject({ name: 'github', state: 'requested' });
    expect(await listed.json()).toMatchObject({ entries: [{ name: 'github' }] });
    expect(await one.json()).toMatchObject({ name: 'github' });
  });

  it('§5.2: an agent changes the description of its entry', async () => {
    await call(AGENT_API_PATH.vault, { agent: RESEARCH, method: 'POST', body: GITHUB });

    const response = await call(`${AGENT_API_PATH.vault}/github`, {
      agent: RESEARCH,
      method: 'PATCH',
      body: { description: 'New text' },
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ description: 'New text' });
  });

  it('§5.1: no answer carries a secret value, however the user sealed it', async () => {
    const entry = t.world.vault.user.create(githubEntry());
    if (!entry.ok) throw new Error(entry.code);
    t.world.vault.user.assign(entry.value.id, RESEARCH);
    setValuesAsApp(t.world.vault, entry.value.id, { pat: CANARY });

    const listed = await call(AGENT_API_PATH.vault, { agent: RESEARCH });
    const one = await call(`${AGENT_API_PATH.vault}/github`, { agent: RESEARCH });

    expect(await listed.text()).not.toContain(CANARY);
    const text = await one.text();
    expect(text).not.toContain(CANARY);
    expect(JSON.parse(text)).toMatchObject({ state: 'set' });
    expect(logged.join('\n')).not.toContain(CANARY);
  });

  it('§5.1 rule 1: an entry of another agent is 404 vault.not-found', async () => {
    await call(AGENT_API_PATH.vault, { agent: RESEARCH, method: 'POST', body: GITHUB });

    const response = await call(`${AGENT_API_PATH.vault}/github`, { agent: MAIL });

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ code: VAULT_ERROR.notFound });
  });

  it('§5.2: an agent cannot put a shell on the program list', async () => {
    const body = { ...GITHUB, programs: ['gh', 'bash'] };

    const response = await call(AGENT_API_PATH.vault, { agent: RESEARCH, method: 'POST', body });

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: VAULT_ERROR.interpreterNotAllowed });
  });

  it('§10.4: refuses a secret value in the request, an unknown field and a bad name', async () => {
    const withValue = { ...GITHUB, values: { pat: CANARY } };

    const responses = [
      await call(AGENT_API_PATH.vault, { agent: RESEARCH, method: 'POST', body: withValue }),
      await call(AGENT_API_PATH.vault, { agent: RESEARCH, method: 'POST', body: {} }),
      await call(`${AGENT_API_PATH.vault}/Bad%20Name`, { agent: RESEARCH }),
      await call(`${AGENT_API_PATH.vault}/github`, { agent: RESEARCH, method: 'PATCH', body: {} }),
    ];

    expect(responses.map(({ status }) => status)).toEqual([400, 400, 400, 400]);
    expect(t.world.vault.user.list()).toEqual([]);
  });

  it('§8.2: a vault body over the cap is 413', async () => {
    const body = JSON.stringify({
      ...GITHUB,
      description: 'x'.repeat(AGENT_API_LIMITS.vaultBodyBytes),
    });

    const response = await call(AGENT_API_PATH.vault, { agent: RESEARCH, method: 'POST', body });

    expect(response.status).toBe(413);
    expect(t.world.vault.user.list()).toEqual([]);
  });

  it('§6: the calls of a turn reach the audit when the turn ends', async () => {
    const turn = t.startTurn(RESEARCH, 'req-5', 'session-5');
    await call(AGENT_API_PATH.vault, { agent: RESEARCH });

    t.endTurn(turn);

    expect(t.world.audit.list({ limit: 10 }).events[0]).toMatchObject({
      type: 'queried',
      link: { kind: 'turn', turnId: 'req-5' },
    });
  });
});
