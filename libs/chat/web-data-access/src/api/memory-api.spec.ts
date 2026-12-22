import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MemoryApi } from './memory-api';
import { AgentId } from '@taube-bot/shared/contracts';
describe('memory commands', () => {
  beforeEach(() =>
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), MemoryApi],
    }),
  );
  it('ignores repeated saves until a request finishes, then exposes a conflict', async () => {
    const api = TestBed.inject(MemoryApi);
    const command = { action: 'restore', id: 1, version: 2, from: 1 } as const;
    const result = api.memories(command);
    expect(await api.memories(command)).toBeNull();
    const req = TestBed.inject(HttpTestingController).expectOne('/api/memories');
    expect(req.request.timeout).toBeGreaterThan(0);
    req.flush({ items: [], error: 'conflict', nextOffset: null });
    expect(await result).toBeNull();
    expect(api.error()).toBe('conflict');
    expect(api.busy()).toBe(false);
  });
  it('keeps content out of the URL and reports malformed responses', async () => {
    const api = TestBed.inject(MemoryApi);
    const result = api.context({
      action: 'preview',
      agentId: AgentId.parse('writer'),
      query: 'test content',
    });
    const req = TestBed.inject(HttpTestingController).expectOne('/api/context');
    expect(req.request.method).toBe('POST');
    req.flush({ inspection: 1 });
    expect(await result).toBeNull();
    expect(api.error()).toBe('failed');
  });
  it('releases the busy state after a failed request and permits retry', async () => {
    const api = TestBed.inject(MemoryApi);
    const http = TestBed.inject(HttpTestingController);
    const load = () => api.context({ action: 'policy', agentId: AgentId.parse('writer') });
    const result = load();
    http.expectOne('/api/context').flush(null, { status: 500, statusText: 'failed' });
    expect(await result).toBeNull();
    const retry = load();
    http
      .expectOne('/api/context')
      .flush({ policy: { summaries: true, injection: false, tools: false } });
    expect((await retry)?.policy?.summaries).toBe(true);
    expect(api.error()).toBeNull();
  });
});
