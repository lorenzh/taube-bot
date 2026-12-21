import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { ChatApi } from '../api/chat-api';
import { ChatRealtime, type ChatStreamItem } from '../realtime/chat-realtime';
import { FakeChatApi } from '../testing/fake-chat-api';
import {
  agent,
  AGENT_ID,
  chatState,
  message,
  OTHER_AGENT_ID,
  STOPPED,
  TAUBE,
} from '../testing/fixtures';
import { AgentListStore } from './agent-list.store';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function setup() {
  const api = new FakeChatApi();
  const stream = new Subject<ChatStreamItem>();
  TestBed.configureTestingModule({
    providers: [
      AgentListStore,
      { provide: ChatApi, useValue: api },
      { provide: ChatRealtime, useValue: { events$: stream.asObservable() } },
    ],
  });
  const store = TestBed.inject(AgentListStore);
  store.listen();
  const push = async (type: string, payload: unknown) => {
    stream.next({ kind: 'event', event: { seq: 1, type, payload } } as unknown as ChatStreamItem);
    await settle();
  };
  return { api, store, stream, push };
}

function twoAgents(api: FakeChatApi) {
  api.agentList = [agent(AGENT_ID, 'Writer'), agent(OTHER_AGENT_ID, 'Coder')];
  api.states.set(OTHER_AGENT_ID, chatState({ agentId: OTHER_AGENT_ID }));
}

describe('AgentListStore', () => {
  it('§11.1: lists every agent with its state and last message', async () => {
    const { api, store } = setup();
    twoAgents(api);
    api.history = [message(1, { text: 'Last words' })];

    await store.load();

    expect(store.phase()).toBe('ready');
    expect(store.rows().map(({ id }) => id)).toEqual([AGENT_ID, OTHER_AGENT_ID]);
    expect(store.rows().find(({ id }) => id === AGENT_ID)?.last?.text).toBe('Last words');
    expect(api.callsOf('page')).toContain(`page ${AGENT_ID} newest 1`);
  });

  it('§9.1: puts Taube first, then the agent with the newest message', async () => {
    const { api, store } = setup();
    api.agentList = [
      agent(AGENT_ID, 'Writer'),
      agent(OTHER_AGENT_ID, 'Coder'),
      agent(TAUBE, 'Taube'),
    ];
    api.states.set(TAUBE, chatState({ agentId: TAUBE }));
    api.states.set(OTHER_AGENT_ID, chatState({ agentId: OTHER_AGENT_ID }));
    api.history = [
      message(1, { agentId: AGENT_ID, createdAt: '2026-03-01T10:00:00.000Z' }),
      message(2, { agentId: OTHER_AGENT_ID, createdAt: '2026-03-02T10:00:00.000Z' }),
    ];

    await store.load();

    expect(store.rows().map(({ id }) => id)).toEqual([TAUBE, OTHER_AGENT_ID, AGENT_ID]);
  });

  it('§11.1: shows the error code when the agents cannot be loaded', async () => {
    const { api, store } = setup();
    api.failures.set('agents', 'chat-client.network');

    await store.load();

    expect(store.phase()).toBe('failed');
    expect(store.failure()).toBe('chat-client.network');
  });

  it('§11.1: keeps an agent whose state cannot be read, without a state', async () => {
    const { api, store } = setup();
    api.failures.set('state', 'chat-client.network');

    await store.load();

    expect(store.rows()[0]?.chat).toBeNull();
  });

  it('§2.1: hints that no container starts when the server has no launcher', async () => {
    const { api, store } = setup();
    api.states.set(AGENT_ID, chatState({ containersAvailable: false }));

    await store.load();

    expect(store.containersUnavailable()).toBe(true);
  });

  it('§11.5: follows the container state of an agent', async () => {
    const { api, store, push } = setup();
    await store.load();
    expect(api.callsOf('agents')).toHaveLength(1);

    await push('chat.container', { agentId: AGENT_ID, container: { ...STOPPED, state: 'ready' } });

    expect(store.rows()[0]?.chat?.container.state).toBe('ready');
  });

  it('§11.5: shows the newest message of an agent as its last one', async () => {
    const { store, push } = setup();
    await store.load();

    await push('chat.message', {
      message: message(5, { text: 'Fresh answer' }),
      textOmitted: false,
      toolsOmitted: false,
    });

    expect(store.rows()[0]?.last?.text).toBe('Fresh answer');
  });

  it('§11.5: loads the list again for an agent it does not know, and after a resync', async () => {
    const { api, store, push, stream } = setup();
    await store.load();
    twoAgents(api);

    await push('chat.message', {
      message: message(5, { agentId: OTHER_AGENT_ID }),
      textOmitted: false,
      toolsOmitted: false,
    });
    expect(store.rows()).toHaveLength(2);
    api.agentList = [agent(AGENT_ID)];
    stream.next({ kind: 'resync' });
    await settle();

    expect(store.rows()).toHaveLength(1);
  });

  it('§11.1: loads once more, not in parallel, when a load is asked for while one runs', async () => {
    const { api, store } = setup();
    const release = api.hold('agents');

    const first = store.load();
    const second = store.load();
    release();
    await Promise.all([first, second]);

    expect(api.callsOf('agents')).toHaveLength(2);
    expect(store.phase()).toBe('ready');
  });
});
