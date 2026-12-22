import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import {
  AGENT_NAME_MAX_LENGTH,
  AGENTS_ERROR,
  INSTRUCTION_MAX_BYTES,
} from '@taube-bot/agents/contracts';
import { CHAT_CLIENT_ERROR } from '../chat-client-error.constants';
import { agent } from '../testing/fixtures';
import { AgentCreateStore } from './agent-create.store';

const TARGETS = '/api/logins/targets';
const CREATE = { method: 'POST', url: '/api/agents' };
const CLAUDE = { target: 'claude', models: [], efforts: [] };
const CODEX = { target: 'codex', models: ['synthetic'], efforts: ['high'] };

function setup() {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting(), AgentCreateStore],
  });
  const store = TestBed.inject(AgentCreateStore);
  const http = TestBed.inject(HttpTestingController);
  const loading = store.load();
  return { store, http, loading };
}

describe('AgentCreateStore', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('prefers Codex, trims the name and submits a single request through completion', async () => {
    const { store, http, loading } = setup();
    http.expectOne(TARGETS).flush([CLAUDE, CODEX]);
    await loading;
    expect(store.target()).toEqual(CODEX);
    store.edit({ name: ' Writer ', workingMode: 'self' });
    const saving = store.save();
    expect(store.phase()).toBe('saving');
    store.edit({ name: 'Changed' });
    expect(await store.save()).toBeNull();
    const request = http.expectOne(CREATE);
    expect(request.request.body).toEqual({
      name: 'Writer',
      backend: 'codex',
      workingMode: 'self',
      instruction: '',
      setupScript: '',
    });
    request.flush(agent(), { status: 201, statusText: 'Created' });
    expect(await saving).toEqual(agent());
    expect(store.phase()).toBe('saved');
    expect(store.draft().name).toBe(' Writer ');
    expect(await store.save()).toBeNull();
  });

  it('reports a network failure and allows reloading the available logins', async () => {
    const { store, http, loading } = setup();
    http.expectOne(TARGETS).error(new ProgressEvent('error'));
    await loading;
    expect(store.failure()).toBe(CHAT_CLIENT_ERROR.network);
    const retry = store.load();
    http.expectOne(TARGETS).flush([CLAUDE]);
    await retry;
    expect(store.failure()).toBeNull();
    expect(store.draft().backend).toBe('claude');
  });

  it('bounds both HTTP waits and preserves the draft on timeout', async () => {
    const { store, http, loading } = setup();
    const targets = http.expectOne(TARGETS);
    expect(targets.request.timeout).toBeGreaterThan(0);
    targets.flush([CODEX]);
    await loading;
    store.edit({ name: 'Writer', instruction: 'Keep this draft' });
    const saving = store.save();
    const request = http.expectOne(CREATE);
    expect(request.request.timeout).toBeGreaterThan(0);
    request.error(new ProgressEvent('timeout'));
    expect(await saving).toBeNull();
    expect(store.failure()).toBe(CHAT_CLIENT_ERROR.network);
    expect(store.draft().instruction).toBe('Keep this draft');
    expect(store.valid()).toBe(true);
  });

  it('requires an available login', async () => {
    const { store, http, loading } = setup();
    http.expectOne(TARGETS).flush([]);
    await loading;
    store.edit({ name: 'Writer' });
    expect(store.valid()).toBe(false);
    expect(await store.save()).toBeNull();
  });

  it('checks name and UTF-8 limits without truncation', async () => {
    const { store, http, loading } = setup();
    http.expectOne(TARGETS).flush([CODEX]);
    await loading;
    store.edit({ name: '  ' });
    expect(store.valid()).toBe(false);
    const name = 'x'.repeat(AGENT_NAME_MAX_LENGTH);
    const instruction = 'ü'.repeat(INSTRUCTION_MAX_BYTES / 2);
    store.edit({ name: name + 'x' });
    expect(store.valid()).toBe(false);
    store.edit({ name, instruction: instruction + 'x' });
    expect(await store.save()).toBeNull();
    store.edit({ instruction });
    expect(store.valid()).toBe(true);
  });

  it('clears model and effort when switching backends', async () => {
    const { store, http, loading } = setup();
    http.expectOne(TARGETS).flush([CLAUDE, CODEX]);
    await loading;
    store.edit({ name: 'Writer', model: 'synthetic', effort: 'high' });
    store.edit({ backend: 'claude' });
    expect(store.draft()).toMatchObject({ model: null, effort: null, name: 'Writer' });
    expect(store.valid()).toBe(true);
  });

  it('preserves selected options after a conflict and checks the retry response', async () => {
    const { store, http, loading } = setup();
    http.expectOne(TARGETS).flush([CODEX]);
    await loading;
    const options = { model: 'synthetic', effort: 'high', instruction: 'Write stories' };
    store.edit({ name: 'Taube', ...options });
    const saving = store.save();
    http
      .expectOne(CREATE)
      .flush({ code: AGENTS_ERROR.reservedId }, { status: 409, statusText: 'Conflict' });
    expect(await saving).toBeNull();
    expect(store.failure()).toBe(AGENTS_ERROR.reservedId);
    store.edit({ name: 'Writer' });
    expect(store.failure()).toBeNull();
    const retry = store.save();
    const request = http.expectOne(CREATE);
    expect(request.request.body).toMatchObject({
      ...options,
      name: 'Writer',
      workingMode: 'orchestrator',
    });
    request.flush({});
    expect(await retry).toBeNull();
    expect(store.failure()).toBe(CHAT_CLIENT_ERROR.failed);
  });
});
