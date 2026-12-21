import { beforeEach, describe, expect, it } from 'bun:test';
import { AGENT_API_ERROR, AGENT_API_LIMITS } from '@taube-bot/agent-api/contracts';
import type { AuditEvent } from '@taube-bot/audit/contracts';
import type { ChatMessage } from '@taube-bot/chat/contracts';
import { err, RequestId } from '@taube-bot/shared/contracts';
import { VAULT_ERROR } from '@taube-bot/vault/contracts';
import { createTestVault, githubEntry } from '@taube-bot/vault/server-domain/testing';
import { createAgentApiService } from './agent-api-service';
import { createTestAgentApi, MAIL, RESEARCH, TAUBE, type TestAgentApi } from './testing';

const createWorld = () => createTestAgentApi(createTestVault());

const HOUR_MS = 60 * 60 * 1000;
const NOTE = { text: 'The build is green.' };
const LIMIT = AGENT_API_LIMITS.notifyPerHour;

let t: TestAgentApi<ReturnType<typeof createTestVault>>;

beforeEach(() => {
  t = createWorld();
});

function sendNotes(agent: typeof RESEARCH, count: number) {
  return Array.from({ length: count }, () => t.service.notify(agent, NOTE));
}

describe('ta notify (spec §4.2)', () => {
  it('§4.2: sends the text with the agent name and counts down the hour', () => {
    const first = t.service.notify(RESEARCH, NOTE);

    expect(first).toEqual({ ok: true, value: { sent: true, remaining: LIMIT - 1 } });
    expect(t.notifications).toEqual([
      { agentId: RESEARCH, agentName: 'Research', text: NOTE.text },
    ]);
  });

  it('§4.2: the 31st notification within an hour is refused and sends nothing', () => {
    const results = sendNotes(RESEARCH, LIMIT + 1);

    expect(results.filter(({ ok }) => ok)).toHaveLength(LIMIT);
    expect(results.at(-1)).toEqual(err(AGENT_API_ERROR.notifyLimit));
    expect(t.notifications).toHaveLength(LIMIT);
  });

  it('§4.2: the limit counts per agent', () => {
    sendNotes(RESEARCH, LIMIT);

    expect(t.service.notify(MAIL, NOTE)).toMatchObject({ ok: true });
  });

  it('§4.2: a notification is possible again once the oldest one is an hour old', () => {
    sendNotes(RESEARCH, LIMIT);
    t.world.clock.advance(HOUR_MS - 1);
    expect(t.service.notify(RESEARCH, NOTE).ok).toBe(false);

    t.world.clock.advance(1);

    expect(t.service.notify(RESEARCH, NOTE)).toMatchObject({ ok: true, value: { remaining: 29 } });
  });

  it('§4.2: refused calls do not extend the block', () => {
    sendNotes(RESEARCH, LIMIT);
    t.world.clock.advance(HOUR_MS / 2);
    sendNotes(RESEARCH, 5);
    t.world.clock.advance(HOUR_MS / 2);

    expect(t.service.notify(RESEARCH, NOTE).ok).toBe(true);
  });

  it('§4.2: 40 calls at once send exactly 30', async () => {
    const calls = Array.from({ length: 40 }, () =>
      Promise.resolve().then(() => t.service.notify(RESEARCH, NOTE)),
    );

    const results = await Promise.all(calls);

    expect(results.filter(({ ok }) => ok)).toHaveLength(LIMIT);
    expect(t.notifications).toHaveLength(LIMIT);
  });

  it('§9.1: a deleted agent leaves no count behind', () => {
    sendNotes(RESEARCH, LIMIT);

    t.service.onAgentDeleted(RESEARCH);

    expect(t.service.notify(RESEARCH, NOTE).ok).toBe(true);
  });
});

describe('commands only Taube may use (spec §4.2)', () => {
  const forbidden = err(AGENT_API_ERROR.forbidden);

  it('§4.2: another agent gets forbidden on every Taube command', () => {
    for (const agent of [RESEARCH, MAIL]) {
      expect(t.service.requireTaube(agent)).toEqual(forbidden);
      expect(t.service.listAgents(agent)).toEqual(forbidden);
      expect(t.service.chatHistory(agent, TAUBE, { limit: 10 })).toEqual(forbidden);
      expect(t.service.proposeChange(agent, { action: 'global-setup', text: 'sample' })).toEqual(
        forbidden,
      );
    }
  });

  it('§4.2: Taube lists the agents with their container state', () => {
    t.states.set(RESEARCH, {
      state: 'starting',
      phase: 'waiting-for-slot',
      attempt: 0,
      startId: null,
    });

    const listed = t.service.listAgents(TAUBE);

    expect(listed).toMatchObject({ ok: true });
    expect(listed.ok && listed.value.agents.map(({ id, state }) => `${id}:${state}`)).toEqual([
      'taube:stopped',
      'research:starting',
      'mail:stopped',
    ]);
  });

  it('§4.2: Taube reads another agent chat, long texts cut and marked', () => {
    const message = (id: number, text: string): ChatMessage => ({
      id,
      agentId: RESEARCH,
      chatSessionId: 1,
      role: 'agent',
      kind: 'message',
      requestId: RequestId.parse(`req-${id}`),
      text,
      status: 'complete',
      abortReason: null,
      errorCode: null,
      tools: [],
      omittedTools: 0,
      taubeSessionId: null,
      turnNumber: 1,
      createdAt: '2026-03-01T10:00:00.000Z',
    });
    const long = 'x'.repeat(AGENT_API_LIMITS.historyTextChars + 1);
    t.chatPages.set(RESEARCH, { messages: [message(1, 'short'), message(2, long)], nextBefore: 1 });

    const history = t.service.chatHistory(TAUBE, RESEARCH, { limit: 10 });

    expect(history).toMatchObject({ ok: true, value: { agentId: RESEARCH, nextBefore: 1 } });
    const messages = history.ok ? history.value.messages : [];
    expect(messages.map(({ truncated, text }) => [truncated, text.length])).toEqual([
      [false, 5],
      [true, AGENT_API_LIMITS.historyTextChars],
    ]);
  });

  it('§4.3: Taube receives a pending proposal receipt', () => {
    expect(
      t.service.proposeChange(TAUBE, { action: 'global-setup', text: 'sample' }),
    ).toMatchObject({ ok: true, value: { id: 1 } });
  });
});

function audited(): AuditEvent[] {
  return t.world.audit
    .list({ limit: 200 })
    .events.filter((event): event is AuditEvent => event.type !== 'unknown')
    .reverse();
}

function assignGithub() {
  const entry = t.world.vault.user.create(githubEntry());
  if (!entry.ok) throw new Error(entry.code);
  t.world.vault.user.assign(entry.value.id, RESEARCH);
  return entry.value;
}

describe('ta vault (spec §4.2, §6)', () => {
  it('§4.2: lists and gets the assigned entries without values', () => {
    assignGithub();

    const listed = t.service.vault.list(RESEARCH);
    const entry = t.service.vault.get(RESEARCH, 'github');

    expect(listed).toMatchObject({ ok: true, value: { entries: [{ name: 'github' }] } });
    expect(entry).toMatchObject({ ok: true, value: { name: 'github', state: 'requested' } });
    expect(JSON.stringify([listed, entry])).not.toContain('rulesHash');
  });

  it('§5.1: an entry that is assigned to another agent is not found', () => {
    assignGithub();

    expect(t.service.vault.get(MAIL, 'github')).toEqual(err(VAULT_ERROR.notFound));
    expect(t.service.vault.list(MAIL)).toEqual({ ok: true, value: { entries: [] } });
  });

  it('§6: the calls of one turn are written as one queried event when the turn ends', () => {
    const entry = assignGithub();
    const turn = t.startTurn(RESEARCH, 'req-7', 'session-7');
    t.service.vault.list(RESEARCH);
    t.service.vault.get(RESEARCH, 'github');
    expect(audited().filter(({ type }) => type === 'queried')).toEqual([]);

    t.endTurn(turn);

    const queried = audited().filter(({ type }) => type === 'queried');
    expect(queried).toMatchObject([
      {
        actor: RESEARCH,
        taubeSessionId: 'session-7',
        link: { kind: 'turn', turnId: 'req-7' },
        payload: {
          turnId: 'req-7',
          queries: [{ command: 'list' }, { command: 'get', entryId: entry.id }],
        },
      },
    ]);
  });

  it('§6: the turn id comes from the server queue, never from the call', () => {
    assignGithub();
    const first = t.startTurn(RESEARCH, 'req-1', 'session-1');
    t.service.vault.list(RESEARCH);
    t.endTurn(first);
    const second = t.startTurn(RESEARCH, 'req-2', 'session-2');
    t.service.vault.list(RESEARCH);
    t.endTurn(second);

    const turns = audited()
      .filter(({ type }) => type === 'queried')
      .map((event) => (event.type === 'queried' ? event.payload.turnId : ''));

    expect(turns).toEqual(['req-1', 'req-2']);
  });

  it('§6: a call while no turn runs is written at the end of the next turn, without a link', () => {
    assignGithub();
    t.service.vault.list(RESEARCH);
    const turn = t.startTurn(RESEARCH);
    t.endTurn(turn);

    expect(audited().filter(({ type }) => type === 'queried')).toMatchObject([
      { link: null, payload: { queries: [{ command: 'list' }] } },
    ]);
  });

  it("§6: a turn of another agent does not write this agent's calls", () => {
    assignGithub();
    t.startTurn(RESEARCH);
    t.service.vault.list(RESEARCH);
    const mail = t.startTurn(MAIL, 'req-9', 'session-9');

    t.endTurn(mail);

    expect(audited().filter(({ type }) => type === 'queried')).toEqual([]);
  });

  it('§6: refused calls of the turn are written as one refused event', () => {
    assignGithub();
    const turn = t.startTurn(MAIL);
    t.service.vault.get(MAIL, 'github');
    t.service.vault.get(MAIL, 'github');

    t.endTurn(turn);

    expect(audited().filter(({ type }) => type === 'refused')).toMatchObject([
      { actor: MAIL, payload: { refusals: [{ command: 'get', name: 'github', count: 2 }] } },
    ]);
  });

  it('§5.2: an agent requests an entry and the user sees it requested', () => {
    const created = t.service.vault.create(RESEARCH, {
      name: 'github',
      description: '',
      type: 'cli-token',
      host: 'github.com',
      programs: ['gh'],
      openFields: {},
      secretFields: ['pat'],
    });

    expect(created).toMatchObject({ ok: true, value: { state: 'requested' } });
    expect(t.world.vault.user.list()).toMatchObject([{ name: 'github', assignedTo: [RESEARCH] }]);
  });

  it('§5.4: without a vault key every call is vault.key-missing', () => {
    const service = createAgentApiService({
      submitProposal: () => ({ id: 1, message: 'Proposal #1 awaits confirmation' }),
      verifyToken: () => undefined,
      agents: { list: () => [], get: () => err('agents.not-found') },
      chat: { page: () => ({ messages: [], nextBefore: null }) },
      queue: { listSent: () => [] },
      statusOf: () => ({ state: 'stopped' }),
      vault: undefined,
      vaultRunner: undefined,
      queries: t.world.queries,
      notify: () => undefined,
      clock: t.world.clock,
      logger: {
        debug: () => undefined,
        info: () => undefined,
        warn: () => undefined,
        error: () => undefined,
      },
    });

    expect(service.vault.list(RESEARCH)).toEqual(err(VAULT_ERROR.keyMissing));
    expect(service.vault.get(RESEARCH, 'github')).toEqual(err(VAULT_ERROR.keyMissing));
  });

  it('§5.4: without a vault key `vault run` is vault.key-missing', async () => {
    const input = {
      argv: ['gh'],
      cwd: '/workspace',
      env: [{ variable: 'GH_TOKEN', entry: 'github', field: 'pat' }],
      stdin: null,
      forwardedEnv: {},
      timeoutSeconds: 60,
      dispatcher: null,
    };

    const answer = await t.service.vaultRun(RESEARCH, input, new AbortController().signal);

    expect(answer).toEqual(err(VAULT_ERROR.keyMissing));
  });
});
