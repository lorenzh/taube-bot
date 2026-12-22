import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { CHAT_PAGE_SIZE } from '@taube-bot/chat/contracts';
import { CHAT_CLIENT_ERROR } from '../chat-client-error.constants';
import { agent, AGENT_ID, chatState, message, request } from '../testing/fixtures';
import { ChatApi } from './chat-api';

function setup() {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  return { api: TestBed.inject(ChatApi), http: TestBed.inject(HttpTestingController) };
}

describe('ChatApi', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('§11.1: lists the agents and checks every record against the contract', async () => {
    const { api, http } = setup();

    const result = api.agents();
    http.expectOne('/api/agents').flush([agent()]);

    expect(await result).toEqual({ ok: true, value: [agent()] });
  });

  it('§11.1: reads the newest page of 50, then the page before a message', async () => {
    const { api, http } = setup();

    const newest = api.page(AGENT_ID);
    const first = http.expectOne((req) => req.url === `/api/chat/${AGENT_ID}/messages`);
    expect(first.request.params.get('limit')).toBe(String(CHAT_PAGE_SIZE));
    expect(first.request.params.has('before')).toBe(false);
    first.flush({ messages: [message(51)], nextBefore: 51 });
    const older = api.page(AGENT_ID, { before: 51 });
    const second = http.expectOne((req) => req.url === `/api/chat/${AGENT_ID}/messages`);
    expect(second.request.params.get('before')).toBe('51');
    second.flush({ messages: [message(1)], nextBefore: null });

    expect((await newest).ok).toBe(true);
    expect(await older).toMatchObject({ ok: true, value: { nextBefore: null } });
  });

  it('§11.1: sends a message with its mode and returns the waiting entry', async () => {
    const { api, http } = setup();

    const result = api.send(AGENT_ID, 'Synthetic question', 'new');
    const req = http.expectOne(`/api/chat/${AGENT_ID}/messages`);
    expect(req.request.body).toEqual({ content: 'Synthetic question', mode: 'new' });
    req.flush({
      requestId: 'req-1',
      kind: 'message',
      content: 'Synthetic question',
      createdAt: '2026-03-01T10:00:00.000Z',
    });

    expect(await result).toMatchObject({ ok: true, value: { requestId: 'req-1' } });
  });

  it('§11.1: discards, stops, starts a new session and retries the container', async () => {
    const { api, http } = setup();

    const calls = [
      api.discard(AGENT_ID, request('req-1')),
      api.stop(AGENT_ID),
      api.newSession(AGENT_ID),
      api.retryContainer(AGENT_ID),
    ];
    http.expectOne({ method: 'DELETE', url: `/api/chat/${AGENT_ID}/waiting/req-1` }).flush(null);
    http.expectOne({ method: 'POST', url: `/api/chat/${AGENT_ID}/stop` }).flush(null);
    http.expectOne({ method: 'POST', url: `/api/chat/${AGENT_ID}/sessions` }).flush(null);
    http.expectOne({ method: 'POST', url: `/api/chat/${AGENT_ID}/retry` }).flush(null);

    expect((await Promise.all(calls)).every(({ ok }) => ok)).toBe(true);
  });

  it('§11.1: hands on the code of an error answer so the app can translate it', async () => {
    const { api, http } = setup();

    const result = api.send(AGENT_ID, 'Synthetic question', 'continue');
    http
      .expectOne(`/api/chat/${AGENT_ID}/messages`)
      .flush({ code: 'chat.agent-deleting' }, { status: 409, statusText: 'Conflict' });

    expect(await result).toEqual({ ok: false, code: 'chat.agent-deleting' });
  });

  it('§11.1: reports a lost connection as a network error, not as a throw', async () => {
    const { api, http } = setup();

    const result = api.state(AGENT_ID);
    http.expectOne(`/api/chat/${AGENT_ID}`).error(new ProgressEvent('error'));

    expect(await result).toEqual({ ok: false, code: CHAT_CLIENT_ERROR.network });
  });

  it('§11.1: refuses an answer that does not match the contract', async () => {
    const { api, http } = setup();

    const result = api.state(AGENT_ID);
    http.expectOne(`/api/chat/${AGENT_ID}`).flush({ ...chatState(), waitingTotal: 'many' });

    expect(await result).toEqual({ ok: false, code: CHAT_CLIENT_ERROR.failed });
  });
});

describe('ChatApi session routes', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());
  it('scopes message pages and sends by session and keeps titles in the PATCH body', async () => {
    const { api, http } = setup();
    const path = '/api/chat/' + AGENT_ID;
    const calls = [
      api.sessions(AGENT_ID, 0),
      api.page(AGENT_ID, { chatSessionId: 2 }),
      api.renameSession(AGENT_ID, 2, 'Title'),
      api.deleteSession(AGENT_ID, 2),
      api.send(AGENT_ID, 'Hi', 'continue', { chatSessionId: 2, explicitResume: true }),
    ];
    http.expectOne(path + '/sessions?offset=0').flush({ sessions: [], nextOffset: null });
    http
      .expectOne((req) => req.url === path + '/messages' && req.params.get('chatSessionId') === '2')
      .flush({ messages: [], nextBefore: null });
    const rename = http.expectOne({ method: 'PATCH', url: path + '/sessions/2' });
    expect(rename.request.body).toEqual({ title: 'Title' });
    rename.flush(null);
    http.expectOne({ method: 'DELETE', url: path + '/sessions/2' }).flush(null);
    const send = http.expectOne({ method: 'POST', url: path + '/messages' });
    expect(send.request.body).toEqual({
      content: 'Hi',
      mode: 'continue',
      chatSessionId: 2,
      explicitResume: true,
    });
    send.flush({
      requestId: 'req-1',
      kind: 'message',
      content: 'Hi',
      createdAt: '2026-03-01T10:00:00.000Z',
    });
    expect((await Promise.all(calls)).every((call) => call.ok)).toBe(true);
  });
});
