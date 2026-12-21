import { CHAT_TEXT_MAX_CHARS } from '@taube-bot/chat/contracts';
import { setupChatStore, settle } from '../testing/chat-store-setup';
import { agent, AGENT_ID, chatState, message, OTHER_AGENT_ID, STOPPED } from '../testing/fixtures';

const delta = (append: string, reset = false, id = 'req-9') => ({
  agentId: AGENT_ID,
  requestId: id,
  append,
  reset,
});

describe('ChatStore', () => {
  it('§11.1: opens a chat with the agent, its state and the newest 50 messages', async () => {
    const { api, store, history } = setupChatStore();
    history(60);

    await store.open(AGENT_ID);

    expect(store.phase()).toBe('ready');
    expect(store.agent()).toEqual(agent());
    expect(store.messages()).toHaveLength(50);
    expect(store.messages()[0]?.id).toBe(11);
    expect(store.nextBefore()).toBe(11);
    expect(api.callsOf('page')).toEqual([`page ${AGENT_ID} newest 50`]);
  });

  it('§11.1: shows a failure instead of a chat for a failure the page already knows', async () => {
    const { store, history } = setupChatStore();
    history(3);
    await store.open(AGENT_ID);

    store.fail('chat.agent-not-found');

    expect(store.phase()).toBe('failed');
    expect(store.messages()).toHaveLength(0);
    expect(store.failure()).toBe('chat.agent-not-found');
  });

  it('§11.1: loads the 50 messages before the oldest one and ends the history at the first', async () => {
    const { store, history } = setupChatStore();
    history(60);
    await store.open(AGENT_ID);

    await store.loadOlder();

    expect(store.messages().map(({ id }) => id)).toEqual(
      Array.from({ length: 60 }, (_, i) => i + 1),
    );
    expect(store.nextBefore()).toBeNull();
    await store.loadOlder();
    expect(store.messages()).toHaveLength(60);
  });

  it('§11.1: loads one page once when the button is pressed twice', async () => {
    const { api, store, history } = setupChatStore();
    history(60);
    await store.open(AGENT_ID);
    const release = api.hold('page');

    const first = store.loadOlder();
    const second = store.loadOlder();
    release();
    await Promise.all([first, second]);

    expect(api.callsOf('page')).toHaveLength(2);
  });

  it('§11.1: shows the error code when the chat cannot be loaded', async () => {
    const { api, store } = setupChatStore();
    api.failures.set('state', 'chat.agent-not-found');

    await store.open(AGENT_ID);

    expect(store.phase()).toBe('failed');
    expect(store.failure()).toBe('chat.agent-not-found');
  });

  it('§11.1: ignores the answers of an agent that was closed before they came', async () => {
    const { api, store } = setupChatStore();
    api.agentList = [agent(), agent(OTHER_AGENT_ID, 'Coder')];
    api.states.set(OTHER_AGENT_ID, chatState({ agentId: OTHER_AGENT_ID }));
    const release = api.hold('agent');

    const slow = store.open(AGENT_ID);
    release();
    const fast = store.open(OTHER_AGENT_ID);
    await Promise.all([slow, fast]);

    expect(store.agentId()).toBe(OTHER_AGENT_ID);
    expect(store.agent()?.id).toBe(OTHER_AGENT_ID);
  });

  it('§9.4: builds the answer from deltas and restarts it on reset', async () => {
    const { store, push } = setupChatStore();
    await store.open(AGENT_ID);

    await push('chat.delta', delta('Hel'));
    await push('chat.delta', delta('lo'));
    expect(store.answer()?.text).toBe('Hello');
    await push('chat.delta', delta('Hi', true));

    expect(store.answer()).toEqual({ requestId: 'req-9', text: 'Hi' });
  });

  it('§9.4: stops growing the streamed text at the size the server stores', async () => {
    const { store, push } = setupChatStore();
    await store.open(AGENT_ID);

    await push('chat.delta', delta('x'.repeat(CHAT_TEXT_MAX_CHARS)));
    await push('chat.delta', delta('more'));

    expect(store.answer()?.text).toHaveLength(CHAT_TEXT_MAX_CHARS);
  });

  it('§9.4: replaces the streamed answer with the stored message', async () => {
    const { store, push } = setupChatStore();
    await store.open(AGENT_ID);
    await push('chat.delta', delta('Partial'));
    const stored = message(7, { requestId: 'req-9', text: 'Whole answer' });

    await push('chat.message', { message: stored, textOmitted: false, toolsOmitted: false });

    expect(store.answer()).toBeNull();
    expect(store.messages().at(-1)?.text).toBe('Whole answer');
  });

  it('§11.5: loads the whole message when the event left out its text or tools', async () => {
    const { api, store, push, history } = setupChatStore();
    history(3);
    await store.open(AGENT_ID);
    api.history.push(message(4, { text: 'The full text' }));

    await push('chat.message', {
      message: message(4, { text: 'The full' }),
      textOmitted: true,
      toolsOmitted: false,
    });

    expect(store.messages().at(-1)?.text).toBe('The full text');
  });

  it('§11.5: reads the history again when the omitted message cannot be loaded', async () => {
    const { api, store, push, history } = setupChatStore();
    history(3);
    await store.open(AGENT_ID);
    api.failures.set('message', 'chat.not-found');
    api.history.push(message(4));

    await push('chat.message', {
      message: message(4),
      textOmitted: false,
      toolsOmitted: true,
    });

    expect(store.messages()).toHaveLength(4);
    expect(api.callsOf('state').length).toBeGreaterThan(1);
  });

  it('§11.5: ignores the events of another agent', async () => {
    const { store, push } = setupChatStore();
    await store.open(AGENT_ID);

    await push('chat.delta', { ...delta('Foreign'), agentId: OTHER_AGENT_ID });
    await push('chat.message', {
      message: message(9, { agentId: OTHER_AGENT_ID }),
      textOmitted: false,
      toolsOmitted: false,
    });

    expect(store.answer()).toBeNull();
    expect(store.messages()).toHaveLength(0);
  });

  it('§11.1: reads the state again when a turn or a queue entry changes', async () => {
    const { api, store, push } = setupChatStore();
    await store.open(AGENT_ID);
    api.states.set(AGENT_ID, chatState({ runningRequestId: 'req-2' }));

    await push('chat.turn', {
      agentId: AGENT_ID,
      requestId: 'req-2',
      chatSessionId: 1,
      state: 'running',
    });

    expect(store.runningRequestId()).toBe('req-2');
  });

  it('§11.1: lists a waiting message until its turn starts and its prompt is in the history', async () => {
    const { api, store, push } = setupChatStore();
    const entry = {
      requestId: 'req-3',
      kind: 'message',
      content: 'Next',
      createdAt: '2026-03-01T10:00:00.000Z',
    };
    api.states.set(
      AGENT_ID,
      chatState({ runningRequestId: 'req-2', waiting: [entry], waitingTotal: 1 }),
    );
    await store.open(AGENT_ID);
    expect(store.waiting()).toHaveLength(1);

    await push('chat.message', {
      message: message(5, { role: 'user', requestId: 'req-3', text: 'Next' }),
      textOmitted: false,
      toolsOmitted: false,
    });

    expect(store.waiting()).toHaveLength(0);
  });

  it('§9.4: knows the next message starts a new session', async () => {
    const { api, store } = setupChatStore();
    api.states.set(AGENT_ID, chatState({ chatSessionId: null }));

    await store.open(AGENT_ID);

    expect(store.startsNewSession()).toBe(true);
  });

  it('§2.1: follows the container through its start phases', async () => {
    const { store, push } = setupChatStore();
    await store.open(AGENT_ID);

    await push('chat.container', {
      agentId: AGENT_ID,
      container: { ...STOPPED, state: 'starting', phase: 'setup-global' },
    });

    expect(store.chat()?.container).toMatchObject({ state: 'starting', phase: 'setup-global' });
  });

  it('§2.2: reads the setup output when the container fails', async () => {
    const { api, store, push } = setupChatStore();
    await store.open(AGENT_ID);
    const failed = { ...STOPPED, state: 'error', cause: 'setup-agent', during: 'start' };
    api.states.set(AGENT_ID, chatState({ container: failed, setupOutput: ['npm: not found'] }));

    await push('chat.container', { agentId: AGENT_ID, container: failed });

    expect(store.chat()?.setupOutput).toEqual(['npm: not found']);
  });

  it('§11.5: replaces the history with the newest page after a resync', async () => {
    const { api, store, stream, history } = setupChatStore();
    history(3);
    await store.open(AGENT_ID);
    api.history.push(message(4), message(5));

    stream.next({ kind: 'resync' });
    await settle();

    expect(store.messages().map(({ id }) => id)).toEqual([1, 2, 3, 4, 5]);
  });
});
