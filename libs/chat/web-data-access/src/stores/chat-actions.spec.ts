import { CHAT_ERROR } from '@taube-bot/chat/contracts';
import type { RetryTarget } from './retry-target';
import { setupChatStore, settle } from '../testing/chat-store-setup';
import { AGENT_ID, message, request } from '../testing/fixtures';

describe('ChatStore actions', () => {
  it('§9.4: sends a message with the mode the user chose and reads the state', async () => {
    const { api, store } = setupChatStore();
    await store.open(AGENT_ID);

    const sent = await store.send('Synthetic question', 'new');

    expect(sent).toBe(true);
    expect(api.callsOf('send')).toEqual([`send ${AGENT_ID} new Synthetic question`]);
  });

  it('§11.1: sends a double click once', async () => {
    const { api, store } = setupChatStore();
    await store.open(AGENT_ID);
    const release = api.hold('send');

    const first = store.send('Synthetic question', 'continue');
    const second = await store.send('Synthetic question', 'continue');
    release();
    await first;

    expect(second).toBe(false);
    expect(api.callsOf('send')).toHaveLength(1);
  });

  it('§9.1: shows that the agent is being deleted when the server refuses the message', async () => {
    const { api, store } = setupChatStore();
    await store.open(AGENT_ID);
    api.failures.set('send', CHAT_ERROR.agentDeleting);

    const sent = await store.send('Synthetic question', 'continue');

    expect(sent).toBe(false);
    expect(store.actionFailure()).toBe(CHAT_ERROR.agentDeleting);
    expect(store.deleting()).toBe(true);
  });

  it('§11.1: keeps the failure of another action until the next action starts', async () => {
    const { api, store } = setupChatStore();
    await store.open(AGENT_ID);
    api.failures.set('stop', 'chat.no-container');

    await store.stop();
    expect(store.actionFailure()).toBe('chat.no-container');
    await store.stop();

    expect(store.actionFailure()).toBeNull();
  });

  it('§11.1: reads the state instead of failing when the turn had already ended', async () => {
    const { api, store } = setupChatStore();
    await store.open(AGENT_ID);
    api.failures.set('stop', CHAT_ERROR.noTurnRunning);

    await store.stop();
    await settle();

    expect(store.actionFailure()).toBeNull();
    expect(api.callsOf('state')).toHaveLength(2);
  });

  it('§11.1: discards a waiting message and reads the state', async () => {
    const { api, store } = setupChatStore();
    await store.open(AGENT_ID);

    await store.discard(request('req-3'));

    expect(api.callsOf('discard')).toEqual([`discard ${AGENT_ID} req-3`]);
  });

  it('§9.4: starts a new session and retries a failed container', async () => {
    const { api, store } = setupChatStore();
    await store.open(AGENT_ID);

    await store.newSession();
    await store.retryContainer();

    expect(api.callsOf('newSession')).toHaveLength(1);
    expect(api.callsOf('retryContainer')).toHaveLength(1);
  });

  it('§11.1: offers a retry only for the newest failed answer and sends its prompt again', async () => {
    const { api, store } = setupChatStore();
    api.history = [
      message(1, { role: 'user', requestId: 'req-1', text: 'Synthetic question' }),
      message(2, { requestId: 'req-1', status: 'failed', errorCode: 'chat.turn-failed' }),
    ];
    await store.open(AGENT_ID);

    expect(store.retryTarget()?.content).toBe('Synthetic question');
    await store.retryFailed(store.retryTarget() as RetryTarget);

    expect(api.callsOf('send')).toEqual([`send ${AGENT_ID} continue Synthetic question`]);
  });

  it('§11.1: offers no retry while something runs or an older answer failed', async () => {
    const { api, store } = setupChatStore();
    api.history = [
      message(1, { role: 'user', requestId: 'req-1' }),
      message(2, { requestId: 'req-1', status: 'failed' }),
      message(3, { role: 'user', requestId: 'req-2' }),
    ];
    await store.open(AGENT_ID);

    expect(store.retryTarget()).toBeNull();
  });

  it('§11.1: sends a failed answer again once, however often the button is pressed', async () => {
    const { api, store } = setupChatStore();
    api.history = [
      message(1, { role: 'user', requestId: 'req-1', text: 'Synthetic question' }),
      message(2, { requestId: 'req-1', status: 'failed', errorCode: 'chat.turn-failed' }),
    ];
    await store.open(AGENT_ID);
    const target = store.retryTarget() as RetryTarget;
    const release = api.hold('send');

    const first = store.retryFailed(target);
    const second = await store.retryFailed(target);
    release();
    await first;
    // The send is over, but the state does not show the new waiting message yet.
    const third = await store.retryFailed(target);

    expect(second).toBe(false);
    expect(third).toBe(false);
    expect(store.retryTarget()).toBeNull();
    expect(api.callsOf('send')).toHaveLength(1);
  });

  it('§11.1: offers the retry again when the server refused the message', async () => {
    const { api, store } = setupChatStore();
    api.history = [
      message(1, { role: 'user', requestId: 'req-1', text: 'Synthetic question' }),
      message(2, { requestId: 'req-1', status: 'failed', errorCode: 'chat.turn-failed' }),
    ];
    await store.open(AGENT_ID);
    api.failures.set('send', 'chat.agent-deleting');

    const sent = await store.retryFailed(store.retryTarget() as RetryTarget);

    expect(sent).toBe(false);
    expect(store.retryTarget()?.content).toBe('Synthetic question');
  });

  it('§11.1: offers the retry again after the resent message was discarded', async () => {
    const { api, store } = setupChatStore();
    api.history = [
      message(1, { role: 'user', requestId: 'req-1', text: 'Synthetic question' }),
      message(2, { requestId: 'req-1', status: 'failed', errorCode: 'chat.turn-failed' }),
    ];
    await store.open(AGENT_ID);
    await store.retryFailed(store.retryTarget() as RetryTarget);
    await settle();
    expect(store.retryTarget()).toBeNull();

    await store.discard(request('req-sent-3'));

    expect(store.retryTarget()?.content).toBe('Synthetic question');
  });
});
