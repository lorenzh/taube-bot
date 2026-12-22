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
    const { api, store, push } = setupChatStore();
    api.states.set(AGENT_ID, chatState({ runningRequestId: 'req-9' }));
    await store.open(AGENT_ID);

    await push('chat.delta', delta('Hel'));
    await push('chat.delta', delta('lo'));
    expect(store.answer()?.text).toBe('Hello');
    await push('chat.delta', delta('Hi', true));

    expect(store.answer()).toEqual({ requestId: 'req-9', text: 'Hi', truncated: false });
  });

  it('§9.4: stops growing the streamed text at the size the server stores', async () => {
    const { api, store, push } = setupChatStore();
    api.states.set(AGENT_ID, chatState({ runningRequestId: 'req-9' }));
    await store.open(AGENT_ID);

    await push('chat.delta', delta('x'.repeat(CHAT_TEXT_MAX_CHARS)));
    await push('chat.delta', delta('more'));

    expect(store.answer()?.text).toHaveLength(CHAT_TEXT_MAX_CHARS);
    expect(store.answer()?.truncated).toBe(true);
  });

  it('§9.4: takes no later delta of an answer after one was dropped, until the saved message', async () => {
    const { api, store, push } = setupChatStore();
    api.states.set(AGENT_ID, chatState({ runningRequestId: 'req-9' }));
    await store.open(AGENT_ID);
    await push('chat.delta', delta('x'.repeat(CHAT_TEXT_MAX_CHARS - 2)));
    await push('chat.delta', delta('too long for the rest'));

    await push('chat.delta', delta('ab'));
    await push('chat.delta', delta('restart', true));

    expect(store.answer()?.text).toBe('x'.repeat(CHAT_TEXT_MAX_CHARS - 2));
    api.states.set(AGENT_ID, chatState({ runningRequestId: 'req-10' }));
    await store.refreshState();
    await push('chat.delta', delta('Other', false, 'req-10'));
    expect(store.answer()).toEqual({ requestId: 'req-10', text: 'Other', truncated: false });
  });

  it('§9.4: replaces the streamed answer with the stored message', async () => {
    const { api, store, push } = setupChatStore();
    api.states.set(AGENT_ID, chatState({ runningRequestId: 'req-9' }));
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
    const { api, store, push } = setupChatStore();
    api.states.set(AGENT_ID, chatState({ runningRequestId: 'req-9' }));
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

  it('§11.5: reads the history again after a resync and keeps what is already loaded', async () => {
    const { api, store, stream, history } = setupChatStore();
    history(3);
    await store.open(AGENT_ID);
    api.history.push(message(4), message(5));

    stream.next({ kind: 'resync' });
    await settle();

    expect(store.messages().map(({ id }) => id)).toEqual([1, 2, 3, 4, 5]);
  });

  it('§11.5: keeps the older pages the reader loaded when a resync brings the newest page', async () => {
    const { api, store, stream, history } = setupChatStore();
    history(120);
    await store.open(AGENT_ID);
    await store.loadOlder();
    api.history.push(message(121), message(122));

    stream.next({ kind: 'resync' });
    await settle();

    expect(store.messages().map(({ id }) => id)).toEqual(
      Array.from({ length: 102 }, (_, i) => i + 21),
    );
    expect(store.nextBefore()).toBe(21);
  });

  it('§11.5: replaces the history when more than a page came since, so no hole is left', async () => {
    const { api, store, stream, history } = setupChatStore();
    history(60);
    await store.open(AGENT_ID);
    api.history.push(...Array.from({ length: 60 }, (_, i) => message(61 + i)));

    stream.next({ kind: 'resync' });
    await settle();

    expect(store.messages().map(({ id }) => id)[0]).toBe(71);
    expect(store.messages()).toHaveLength(50);
    expect(store.nextBefore()).toBe(71);
  });

  it('§9.4: drops a streamed answer that is not the running turn when the state is read again', async () => {
    const { api, store, stream, push } = setupChatStore();
    api.states.set(AGENT_ID, chatState({ runningRequestId: 'req-9' }));
    await store.open(AGENT_ID);
    await push('chat.delta', delta('Partial'));

    stream.next({ kind: 'resync' });
    await settle();
    expect(store.answer()?.text).toBe('Partial');

    // The turn ended while the socket was away: its end event is lost for good.
    api.states.set(AGENT_ID, chatState({ runningRequestId: null }));
    stream.next({ kind: 'resync' });
    await settle();

    expect(store.answer()).toBeNull();
  });

  it('§9.4: drops the streamed answer of an ended turn when a queue event reads the state', async () => {
    const { api, store, push } = setupChatStore();
    api.states.set(AGENT_ID, chatState({ runningRequestId: 'req-9' }));
    await store.open(AGENT_ID);
    await push('chat.delta', delta('Partial'));
    api.states.set(AGENT_ID, chatState());

    await push('chat.entry', { agentId: AGENT_ID, requestId: 'req-9', status: 'done' });

    expect(api.callsOf('state')).toHaveLength(2);
    expect(store.answer()).toBeNull();
  });

  it('§11.5: ignores a loaded message when another agent was opened meanwhile', async () => {
    const { api, store, push, history } = setupChatStore();
    api.agentList = [agent(), agent(OTHER_AGENT_ID, 'Coder')];
    api.states.set(OTHER_AGENT_ID, chatState({ agentId: OTHER_AGENT_ID }));
    history(2);
    await store.open(AGENT_ID);
    const release = api.hold('message');
    api.history.push(message(3, { text: 'Long text of the first agent' }));

    const arrival = push('chat.message', {
      message: message(3),
      textOmitted: true,
      toolsOmitted: false,
    });
    await store.open(OTHER_AGENT_ID);
    release();
    await arrival;
    await settle();

    expect(store.agentId()).toBe(OTHER_AGENT_ID);
    expect(store.messages()).toHaveLength(0);
  });
});
