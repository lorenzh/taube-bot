import { CreateAgentInput } from '@taube-bot/agents/contracts';
import { openAgents } from '@taube-bot/agents/server-domain';
import { createLogger } from '@taube-bot/platform/server-kit';
import { afterEach, describe, expect, it } from 'bun:test';
import { HANDOVER } from '@taube-bot/chat/contracts';
import { AGENT, setupChat, until, type ChatTest } from './testing/chat-test-setup';

let test: ChatTest;

afterEach(() => test.close());

const messagesOf = (t: ChatTest) => t.chat.page(AGENT, { limit: 50 }).messages;
const answers = (t: ChatTest) => messagesOf(t).filter((message) => message.role === 'agent');
const dispatches = (t: ChatTest) =>
  t.fake.calls.filter(({ op }) => op === 'dispatchNew' || op === 'dispatchFollowUp');
const lastRunId = (t: ChatTest): string => [...t.fake.runs.keys()].at(-1) ?? '';

/** Sends a message and lets the agent answer it. */
async function exchange(t: ChatTest, content: string, answer: string) {
  const sent = t.chat.send(AGENT, { content, mode: 'continue' });
  if (!sent.ok) throw new Error(sent.code);
  const before = answers(t).length;
  await until(() => t.fake.run(lastRunId(t))?.prompt.endsWith(content) === true);
  t.fake.say(lastRunId(t), answer);
  t.fake.finish(lastRunId(t));
  await until(() => answers(t).length === before + 1);
  return sent.value.requestId;
}

describe('chat turns', () => {
  it('§9.4: a message runs as a detached turn with its request ID and stores the answer once', async () => {
    test = setupChat();

    const requestId = await exchange(test, 'Summarize the notes', 'Three notes.');

    expect(dispatches(test)).toEqual([
      { op: 'dispatchNew', requestId, prompt: 'Summarize the notes' },
    ]);
    expect(messagesOf(test)).toMatchObject([
      { role: 'user', text: 'Summarize the notes', status: 'complete' },
      {
        role: 'agent',
        text: 'Three notes.',
        status: 'complete',
        taubeSessionId: 'run-1',
        turnNumber: 1,
      },
    ]);
    expect(test.queue.findByRequestId(requestId)?.status).toBe('done');
    expect(test.runtime.runtime.status(AGENT).state).toBe('ready');
  });

  it('§9.4: deltas go out live over the WebSocket and are not stored', async () => {
    test = setupChat();
    test.chat.send(AGENT, { content: 'Count', mode: 'continue' });
    await until(() => test.published.some(({ type }) => type === 'chat.turn'));
    await until(() => test.fake.run('run-1')?.watchers.length === 1);

    test.fake.say('run-1', 'one, ');
    test.fake.say('run-1', 'two');
    await until(() => test.published.filter(({ type }) => type === 'chat.delta').length === 3);

    expect(
      test.published.filter(({ type }) => type === 'chat.delta').map(({ payload }) => payload),
    ).toMatchObject([
      { append: '', reset: true },
      { append: 'one, ', reset: false },
      { append: 'two', reset: false },
    ]);
    expect(answers(test)).toEqual([]);
  });

  it('§9.4: the next message continues the session with the last Taube ID of the chain', async () => {
    test = setupChat();
    await exchange(test, 'First', 'One.');

    const second = await exchange(test, 'Second', 'Two.');
    await exchange(test, 'Third', 'Three.');

    expect(dispatches(test).slice(1)).toEqual([
      { op: 'dispatchFollowUp', sessionId: 'run-1', requestId: second, prompt: 'Second' },
      expect.objectContaining({ op: 'dispatchFollowUp', sessionId: 'run-2', prompt: 'Third' }),
    ]);
    expect(new Set(messagesOf(test).map(({ chatSessionId }) => chatSessionId)).size).toBe(1);
  });

  it('§9.4: when continuing fails the turn starts anew with handover and a notice', async () => {
    test = setupChat({ taube: { loadFails: true } });
    const first = await exchange(test, 'First', 'One.');

    const second = test.chat.send(AGENT, { content: 'Second', mode: 'continue' });
    await until(() => dispatches(test).length === 3);
    test.fake.say('run-3', 'Two.');
    test.fake.finish('run-3');
    await until(() => answers(test).length === 2);

    const [, followUp, retry] = dispatches(test);
    expect(followUp).toMatchObject({ op: 'dispatchFollowUp', sessionId: 'run-1' });
    expect(retry).toMatchObject({
      op: 'dispatchNew',
      prompt: `${HANDOVER.title}\n\nUser: First\n\nAgent: One.\n\nSecond`,
    });
    expect(retry?.requestId).not.toBe(second.ok ? second.value.requestId : first);
    expect(messagesOf(test).map(({ role, errorCode }) => [role, errorCode])).toEqual([
      ['user', null],
      ['agent', null],
      ['user', null],
      ['notice', 'chat.continue-failed'],
      ['agent', null],
    ]);
  });

  it('§9.4: "Neu beginnen" starts without a handover', async () => {
    test = setupChat();
    await exchange(test, 'First', 'One.');

    test.chat.send(AGENT, { content: 'Fresh start', mode: 'new' });
    await until(() => dispatches(test).length === 2);

    expect(dispatches(test)[1]).toMatchObject({
      op: 'dispatchNew',
      prompt: 'Fresh start',
    });
  });

  it('§9.4, §9.1: a backend change forces a fresh session', async () => {
    test = setupChat();
    await exchange(test, 'First', 'One.');
    const agent = test.agents.get(AGENT);
    if (agent === undefined) throw new Error('agent missing');
    test.agents.set(AGENT, { ...agent, backend: 'claude' });

    await exchange(test, 'Second', 'Two.');

    expect(dispatches(test)[1]).toMatchObject({ op: 'dispatchNew' });
    const sessions = messagesOf(test).map(({ chatSessionId }) => chatSessionId);
    expect(sessions[2]).toBeGreaterThan(sessions[0] ?? 0);
  });

  it.each([{ model: 'synthetic' }, { effort: 'high' }])(
    '§9.1: saving %j starts a fresh session exactly once',
    async (change) => {
      test = setupChat();
      const { clock, db, dataDir, chat } = test;
      const agents = openAgents({
        db,
        dataDir,
        clock,
        logger: createLogger({ level: 'error', clock, write: () => undefined }),
        isTurnRunning: () => test.runtime.runtime.status(AGENT).state === 'working',
        startNewSession: chat.startNewSession,
      });
      agents.create(CreateAgentInput.parse({ name: AGENT, backend: 'codex', workingMode: 'self' }));
      await exchange(test, 'First', 'One.');

      const updated = agents.update(AGENT, change);
      if (!updated.ok) throw new Error(updated.code);
      test.agents.set(AGENT, updated.value);
      await exchange(test, 'Second', 'Two.');
      await exchange(test, 'Third', 'Three.');

      expect(dispatches(test)[1]).toMatchObject({
        op: 'dispatchNew',
        prompt: 'Second',
      });
      expect(dispatches(test)[2]).toMatchObject({ op: 'dispatchFollowUp', sessionId: 'run-2' });
    },
  );

  it('§9.5: an orchestrator prompt starts with the main-agent header', async () => {
    test = setupChat({ agent: { workingMode: 'orchestrator' } });

    await exchange(test, 'Plan the week', 'Done.');

    expect(dispatches(test)[0]?.prompt).toBe('Taube-Bot: main agent\n\nPlan the week');
  });

  it('§2.3: messages during a turn wait and run next in order', async () => {
    test = setupChat();
    test.chat.send(AGENT, { content: 'First', mode: 'continue' });
    await until(() => dispatches(test).length === 1);
    test.chat.send(AGENT, { content: 'Second', mode: 'continue' });
    test.chat.send(AGENT, { content: 'Third', mode: 'continue' });

    expect(test.chat.state(AGENT)).toMatchObject({
      ok: true,
      value: { waiting: [{ content: 'Second' }, { content: 'Third' }] },
    });
    for (const id of ['run-1', 'run-2']) {
      test.fake.finish(id);
      await until(() => dispatches(test).length === Number(id.at(-1)) + 1);
    }
    test.fake.finish('run-3');
    await until(() => answers(test).length === 3);

    expect(dispatches(test).map(({ prompt }) => prompt)).toEqual(['First', 'Second', 'Third']);
  });

  it('§2.3: a discarded message never runs', async () => {
    test = setupChat();
    test.chat.send(AGENT, { content: 'First', mode: 'continue' });
    await until(() => dispatches(test).length === 1);
    const second = test.chat.send(AGENT, { content: 'Second', mode: 'continue' });
    if (!second.ok) throw new Error(second.code);

    expect(test.chat.discard(AGENT, second.value.requestId)).toEqual({
      ok: true,
      value: undefined,
    });
    test.fake.finish('run-1');
    await until(() => answers(test).length === 1);

    expect(dispatches(test)).toHaveLength(1);
    expect(test.runtime.runtime.status(AGENT).state).toBe('ready');
  });
});

it('§7: a routine and its feedback use an isolated chain, leaving the chat intact', async () => {
  const events: string[] = [];
  test = setupChat({ onAnswer: (_, kind) => events.push(kind) });
  await exchange(test, 'Original', 'Private chat history');
  test.queue.enqueue({ agentId: AGENT, kind: 'routine', content: 'Daily briefing' });
  test.runtime.runtime.dispatch(AGENT, { type: 'entryQueued', kind: 'routine' });
  await until(() => test.fake.run('run-2')?.watchers.length === 1);
  expect(test.chat.state(AGENT)).toMatchObject({
    value: { chatSessionId: 1, runningSessionId: 2 },
  });
  expect(dispatches(test)[1]).toMatchObject({ op: 'dispatchNew', prompt: 'Daily briefing' });
  test.fake.say('run-2', 'News');
  test.fake.finish('run-2');
  await until(() => answers(test).length === 2);
  const chain = answers(test)[1]?.chatSessionId;
  expect(test.chat.sessions(AGENT, 0).sessions[0]).toMatchObject({
    title: 'Daily briefing',
    canResume: false,
  });
  test.queue.enqueueFeedback({
    agentId: AGENT,
    feedbackSession: 'routine:' + chain,
    content: 'Child',
  });
  expect(test.chat.state(AGENT)).toMatchObject({ value: { waiting: [{ chatSessionId: chain }] } });
  test.clock.advance(30_000);
  test.runtime.runtime.dispatch(AGENT, { type: 'entryQueued', kind: 'subagent' });
  await until(() => test.fake.run('run-3')?.watchers.length === 1);
  test.fake.say('run-3', 'More news');
  test.fake.finish('run-3');
  await until(() => answers(test).length === 3);
  expect(answers(test)[2]).toMatchObject({ kind: 'routine', chatSessionId: chain });
  expect(events).toEqual(['finished', 'routineFinished', 'routineFinished']);
  const replyTo = answers(test)[2]?.requestId;
  expect(test.chat.page(AGENT, { requestId: replyTo, limit: 10 }).canResume).toBeFalse();
  if (!replyTo) throw new Error('Missing answer');
  const sent = test.chat.send(AGENT, { content: 'Continue', mode: 'continue', replyTo });
  expect(sent).toMatchObject({ ok: true, value: { content: '> More news\n\nContinue' } });
  await until(() => test.fake.run('run-4')?.watchers.length === 1);
  test.fake.finish('run-4');
  await until(() => answers(test).length === 4);
  expect(answers(test)[3]?.chatSessionId).toBe(answers(test)[0]?.chatSessionId);
  expect(dispatches(test).slice(2)).toMatchObject([
    { op: 'dispatchFollowUp' },
    { op: 'dispatchFollowUp' },
  ]);
});
