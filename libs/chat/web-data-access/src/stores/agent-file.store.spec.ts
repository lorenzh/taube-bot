import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { INSTRUCTION_MAX_BYTES, SETUP_SCRIPT_MAX_BYTES } from '@taube-bot/agents/contracts';
import { CHAT_ERROR } from '@taube-bot/chat/contracts';
import { CHAT_CLIENT_ERROR } from '../chat-client-error.constants';
import { agent, AGENT_ID } from '../testing/fixtures';
import { AgentFileStore } from './agent-file.store';

const url = '/api/agents/writer';
const read = { method: 'GET', url };
const update = { method: 'PATCH', url };

function setup() {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting(), AgentFileStore],
  });
  return { store: TestBed.inject(AgentFileStore), http: TestBed.inject(HttpTestingController) };
}

describe('AgentFileStore', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('rejects invalid IDs and supports retrying a failed read', async () => {
    const { store, http } = setup();
    await store.load('bad id', 'instruction');
    expect(store.failure()).toBe(CHAT_ERROR.agentNotFound);
    const loading = store.load(AGENT_ID, 'instruction');
    http.expectOne(read).error(new ProgressEvent('timeout'));
    await loading;
    expect(store.phase()).toBe('failed');
    expect(store.failure()).toBe(CHAT_CLIENT_ERROR.network);
    const retry = store.load(AGENT_ID, 'instruction');
    http.expectOne(read).flush(agent());
    await retry;
    expect(store.phase()).toBe('ready');
    expect(store.failure()).toBeNull();
  });

  it.each([
    ['instruction', INSTRUCTION_MAX_BYTES],
    ['setupScript', SETUP_SCRIPT_MAX_BYTES],
  ] as const)('checks the UTF-8 limit for %s without truncating', async (field, limit) => {
    const { store, http } = setup();
    const loading = store.load(AGENT_ID, field);
    http.expectOne(read).flush(agent());
    await loading;
    await store.save();
    const full = 'ü'.repeat(limit / 2);
    store.edit(full);
    expect(store.valid()).toBe(true);
    store.edit(full + 'a');
    expect(store.valid()).toBe(false);
    await store.save();
    expect(store.text()).toBe(full + 'a');
  });

  it.each(['too-large', 'not-a-file'])('blocks a %s script', async (setupScriptState) => {
    const { store, http } = setup();
    const loading = store.load(AGENT_ID, 'setupScript');
    http.expectOne(read).flush({ ...agent(), setupScriptState });
    await loading;
    expect(store.blocked()).toBe(true);
    store.edit('replacement');
    expect(store.dirty()).toBe(false);
    await store.save();
  });

  it('clears only the instruction even when setup is unreadable, keeping failed drafts', async () => {
    const { store, http } = setup();
    const initial = { ...agent(), instruction: 'old', setupScriptState: 'too-large' };
    const loading = store.load(AGENT_ID, 'instruction');
    http.expectOne(read).flush(initial);
    await loading;
    expect(store.text()).toBe('old');
    expect(store.blocked()).toBe(false);
    store.edit('');
    const saving = store.save();
    http.expectOne(read).flush(initial);
    (await vi.waitFor(() => http.expectOne(update))).error(new ProgressEvent('timeout'));
    await saving;
    expect(store.failure()).toBe(CHAT_CLIENT_ERROR.network);
    expect(store.dirty()).toBe(true);
    const retry = store.save();
    http.expectOne(read).flush(initial);
    const patch = await vi.waitFor(() => http.expectOne(update));
    expect(patch.request.body).toEqual({ instruction: '' });
    patch.flush({ ...initial, instruction: '' });
    await retry;
    expect(store.phase()).toBe('saved');
    expect(store.failure()).toBeNull();
    expect(store.dirty()).toBe(false);
  });

  it('locks through the setup recheck and write and permits retry after a failed check', async () => {
    const { store, http } = setup();
    const loading = store.load(AGENT_ID, 'setupScript');
    http.expectOne(read).flush(agent());
    await loading;
    store.edit('echo test\n');
    const saving = store.save();
    http.expectOne(read).error(new ProgressEvent('timeout'));
    await saving;
    expect(store.failure()).toBe(CHAT_CLIENT_ERROR.network);
    const retry = store.save();
    expect(store.phase()).toBe('saving');
    store.edit('different');
    await store.save();
    http.expectOne(read).flush({ ...agent(), instruction: 'new' });
    const patch = await vi.waitFor(() => http.expectOne(update));
    expect(patch.request.body).toEqual({ setupScript: 'echo test\n' });
    patch.flush({ ...agent(), instruction: 'new', setupScript: 'echo test\n' });
    await retry;
    expect(store.phase()).toBe('saved');
    expect(store.dirty()).toBe(false);
  });

  it.each([{ setupScript: 'changed' }, { setupScriptState: 'not-a-file' }])(
    'keeps the draft until reload if setup changed by %o',
    async (change) => {
      const { store, http } = setup();
      const loading = store.load(AGENT_ID, 'setupScript');
      http.expectOne(read).flush(agent());
      await loading;
      store.edit('draft');
      const saving = store.save();
      http.expectOne(read).flush({ ...agent(), ...change });
      await saving;
      expect(store.conflict()).toBe(true);
      expect(store.text()).toBe('draft');
      await store.save();
      const reload = store.load(AGENT_ID, 'setupScript');
      http.expectOne(read).flush({ ...agent(), ...change });
      await reload;
      expect(store.conflict()).toBe(false);
      expect(store.dirty()).toBe(false);
    },
  );

  it('prevents stale instruction saves from replacing a newer edit', async () => {
    const { store, http } = setup();
    const loading = store.load(AGENT_ID, 'instruction');
    http.expectOne(read).flush(agent());
    await loading;
    store.edit('draft');
    const saving = store.save();
    http.expectOne(read).flush({ ...agent(), instruction: 'updated' });
    await saving;
    expect(store.conflict()).toBe(true);
    expect(store.dirty()).toBe(true);
  });

  it('abandons pending setup checks on navigation and ignores late responses', async () => {
    const { store, http } = setup();
    const stale = store.load(AGENT_ID, 'instruction');
    const delayed = http.expectOne(read);
    const loading = store.load(AGENT_ID, 'setupScript');
    http.expectOne(read).flush(agent());
    await loading;
    store.edit('draft');
    const saving = store.save();
    const check = http.expectOne(read);
    const next = store.load(AGENT_ID, 'instruction');
    http.expectOne(read).flush({ ...agent(), instruction: 'latest' });
    await next;
    check.flush(agent());
    delayed.flush(agent());
    await Promise.all([saving, stale]);
    expect(store.text()).toBe('latest');
    expect(store.field()).toBe('instruction');
  });
});
