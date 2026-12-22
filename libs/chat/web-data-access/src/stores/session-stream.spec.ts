import { setupChatStore } from '../testing/chat-store-setup';
import { AGENT_ID, chatState, message, request } from '../testing/fixtures';

const entry = {
  kind: 'message',
  requestId: 'quoted',
  content: 'Reply',
  createdAt: '2026-03-01T10:00:00.000Z',
};
const running = { runningRequestId: 'running', runningSessionId: 2 };
const delta = { requestId: 'running', agentId: AGENT_ID, append: 'Hello', reset: false };

describe('Session streams', () => {
  it('scopes streams and stop by running session and request on load and reconnect', async () => {
    const { store, api, push } = setupChatStore();
    api.states.set(AGENT_ID, chatState(running));
    await store.open(AGENT_ID);
    expect(store.runningRequestId()).toBeNull();
    await push('chat.delta', delta);
    expect(store.answer()).toBeNull();
    await store.selectSession(2);
    expect(store.runningRequestId()).toBe('running');
    await push('chat.delta', { ...delta, requestId: 'stale' });
    expect(store.answer()).toBeNull();
    await push('chat.delta', delta);
    expect(store.answer()?.text).toBe('Hello');
    api.states.set(AGENT_ID, chatState({ ...running, runningSessionId: null }));
    await store.resync();
    expect(store.runningRequestId()).toBeNull();
    expect(store.answer()).toBeNull();
    await push('chat.delta', delta);
    expect(store.answer()).toBeNull();
  });
  it('hides unscoped feedback and routines and shows feedback under its parent session', async () => {
    const { store, api } = setupChatStore();
    const waiting = [
      { ...entry, kind: 'routine' },
      { ...entry, kind: 'subagent', requestId: 'unscoped' },
      { ...entry, kind: 'subagent', requestId: 'scoped', chatSessionId: 2 },
    ];
    api.states.set(AGENT_ID, chatState({ waiting, waitingTotal: waiting.length }));
    await store.open(AGENT_ID);
    expect(store.waiting()).toEqual([]);
    await store.selectSession(2);
    expect(store.waiting().map((w) => w.requestId)).toEqual(['scoped']);
  });
  it('shows a queued quoted routine reply in its own fresh session', async () => {
    const { store, api } = setupChatStore();
    api.history = [message(1, { kind: 'routine' })];
    await store.open(AGENT_ID);
    api.states.set(
      AGENT_ID,
      chatState({ waiting: [{ ...entry, chatSessionId: null }], waitingTotal: 1 }),
    );
    await store.send('Reply', request('req-1'));
    await store.refreshState();
    expect(store.selectedSessionId()).toBeNull();
    expect(store.waiting().map((w) => w.requestId)).toEqual(['quoted']);
    expect(store.readOnly()).toBe(false);
  });
});
