import { setupChatStore, settle } from '../testing/chat-store-setup';
import { AGENT_ID, chatState, message, request } from '../testing/fixtures';

describe('Chat sessions', () => {
  it('starts fresh after a pause and explicitly resumes a previous session', async () => {
    const { api, store, history } = setupChatStore();
    history(60);
    api.states.set(AGENT_ID, chatState({ paused: true }));
    await store.open(AGENT_ID);
    expect(store.messages()).toHaveLength(50);
    expect(store.startsNewSession()).toBe(true);
    await store.selectSession(1);
    expect(store.selectedSessionId()).toBe(1);
    expect(store.messages()).toHaveLength(50);
    await store.send('More');
    expect(api.lastSessionId).toBe(1);
  });

  it('keeps pagination, reconnect and live history independent of the destination', async () => {
    const { api, store, history, push } = setupChatStore();
    history(120);
    api.history.push(message(121, { chatSessionId: 2 }));
    await store.open(AGENT_ID);
    expect(store.messages()).toHaveLength(50);
    expect(store.selectedSessionId()).toBe(1);
    await store.selectSession(1);
    await store.loadOlder();
    expect(store.messages()).toHaveLength(100);
    const release = api.hold('page');
    const page = store.loadOlder();
    await store.startNewSession();
    release();
    await page;
    await store.selectSession(2);
    await store.resync();
    await push('chat.turn', {
      agentId: AGENT_ID,
      requestId: 'req-122',
      chatSessionId: 1,
      state: 'running',
    });
    await push('chat.delta', {
      agentId: AGENT_ID,
      requestId: 'req-122',
      append: 'other',
      reset: false,
    });
    await push('chat.message', { message: message(122), textOmitted: false, toolsOmitted: false });
    expect(store.messages()).toHaveLength(122);
    expect(store.selectedSessionId()).toBe(2);
    expect(store.answer()).toBeNull();
    expect(store.nextBefore()).toBeNull();
  });

  it('opens only the accepted prompt target and retains unrelated messages', async () => {
    const { api, store, push } = setupChatStore();
    await store.open(AGENT_ID);
    await store.startNewSession();
    await store.send('First');
    await settle();
    const publish = (id: number, requestId: string) =>
      push('chat.message', {
        message: message(id, { role: 'user', requestId, chatSessionId: id }),
        textOmitted: false,
        toolsOmitted: false,
      });
    await publish(2, 'other');
    expect(store.messages()).toHaveLength(1);
    expect(store.selectedSessionId()).toBeNull();
    await publish(3, api.lastRequest);
    expect(store.messages().map((m) => m.id)).toEqual([2, 3]);
    expect(store.selectedSessionId()).toBe(3);
  });

  it('loads, renames and deletes with visible failures and no stale session', async () => {
    const { api, store, history } = setupChatStore();
    history(2);
    await store.open(AGENT_ID);
    await store.loadSessions();
    expect(store.sessions()).toHaveLength(1);
    await store.renameSession(1, 'Title');
    expect(store.sessions()[0]?.title).toBe('Title');
    api.failures.set('deleteSession', 'chat.failed');
    expect(await store.deleteSession(1)).toBe(false);
    expect(store.actionFailure()).toBe('chat.failed');
    expect(store.messages()).toHaveLength(2);
    expect(await store.deleteSession(1)).toBe(true);
    expect(store.sessions()).toEqual([]);
    expect(store.messages()).toEqual([]);
    expect(store.selectedSessionId()).toBeNull();
  });
});

describe('Session request races', () => {
  it('ignores a late response from an earlier visit to the same agent', async () => {
    const { store, api } = setupChatStore();
    api.history = [message(1), message(2, { chatSessionId: 2 })];
    const release = api.hold('page');
    const first = store.open(AGENT_ID);
    await settle();
    release();
    await Promise.all([first, store.open(AGENT_ID)]);
    expect(store.selectedSessionId()).toBe(1);
  });
  it('appends a single page and refuses duplicate loads while pending', async () => {
    const { store, api } = setupChatStore();
    api.history = Array.from({ length: 51 }, (_, index) =>
      message(index + 1, { chatSessionId: index + 1 }),
    );
    await store.open(AGENT_ID);
    await store.loadSessions();
    expect(store.nextOffset()).toBe(50);
    const release = api.hold('sessions');
    const first = store.loadMoreSessions();
    expect(await store.loadMoreSessions()).toBe(false);
    release();
    await first;
    expect(store.sessions()).toHaveLength(51);
    expect(store.nextOffset()).toBeNull();
  });
  it('reconciles an accepted prompt when its event arrived before the POST completed', async () => {
    const { store, api } = setupChatStore();
    api.states.set(AGENT_ID, chatState({ chatSessionId: null }));
    await store.open(AGENT_ID);
    const release = api.hold('send');
    const send = store.send('New');
    api.history.push(message(3, { role: 'user', requestId: api.lastRequest, chatSessionId: 3 }));
    release();
    await send;
    await settle();
    expect(store.selectedSessionId()).toBe(3);
    expect(store.pendingSession()).toBe(false);
  });
});

describe('Session targeting', () => {
  it('does not block a new destination because a linked conversation is read-only', async () => {
    const { store, api, history } = setupChatStore();
    history(2);
    api.readOnly.add(1);
    await store.open(AGENT_ID);
    expect(store.readOnly()).toBe(false);
    expect(store.messages()).toHaveLength(2);
  });

  it('hides another session’s stop action and preserves read-only across paging', async () => {
    const { store, api } = setupChatStore();
    api.history = Array.from({ length: 51 }, (_, index) =>
      message(index + 1, { chatSessionId: index + 1 }),
    );
    api.readOnly.add(1);
    api.states.set(AGENT_ID, chatState({ chatSessionId: 51, runningRequestId: 'req-51' }));
    await store.open(AGENT_ID);
    expect(store.runningRequestId()).toBe('req-51');
    await store.loadSessions();
    await store.loadMoreSessions();
    await store.selectSession(1);
    expect(store.runningRequestId()).toBeNull();
    expect(store.readOnly()).toBe(true);
    await store.loadSessions();
    expect(store.readOnly()).toBe(true);
  });

  it('restores a queued resume before the container has reopened the older session', async () => {
    const { api, store, history } = setupChatStore();
    history(2);
    api.history.push(message(3, { chatSessionId: 2 }));
    const waiting = [
      {
        requestId: 'boot',
        kind: 'message',
        chatSessionId: 1,
        content: 'Continue',
        createdAt: '2026-03-01T10:00:00.000Z',
      },
    ];
    api.states.set(AGENT_ID, chatState({ chatSessionId: 2, waiting, waitingTotal: 1 }));
    await store.open(AGENT_ID);
    expect(store.selectedSessionId()).toBe(1);
    expect(store.messages()).toHaveLength(3);
    expect(store.waiting()).toHaveLength(1);
    expect(store.pendingSession()).toBe(false);
  });

  it('follows a queued fresh prompt across refresh while the container starts', async () => {
    const { store, api, history, push } = setupChatStore();
    history(2);
    const waiting = [
      {
        requestId: 'boot',
        kind: 'message',
        chatSessionId: null,
        content: 'Next',
        createdAt: '2026-03-01T10:00:00.000Z',
      },
    ];
    api.states.set(AGENT_ID, chatState({ waiting, waitingTotal: 1 }));
    await store.open(AGENT_ID);
    expect(store.messages()).toHaveLength(2);
    expect(store.pendingSession()).toBe(true);
    expect(store.waiting()).toHaveLength(1);
    await push('chat.message', {
      message: message(3, { role: 'user', requestId: 'boot', chatSessionId: 2 }),
      textOmitted: false,
      toolsOmitted: false,
    });
    expect(store.selectedSessionId()).toBe(2);
    expect(store.pendingSession()).toBe(false);
  });

  it('starts fresh when the server detects a pause in an already open chat', async () => {
    const { store, api, history } = setupChatStore();
    history(2);
    await store.open(AGENT_ID);
    api.states.set(AGENT_ID, chatState({ paused: true }));
    await store.send('Next');
    expect(store.messages()).toHaveLength(2);
    expect(store.selectedSessionId()).toBeNull();
    expect(store.pendingSession()).toBe(true);
    await store.discard(request(api.lastRequest));
    expect(store.pendingSession()).toBe(false);
  });
});
