import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ServerSettingsApi } from './server-settings.api';
import { view } from './server-settings.test-support';

const URL = '/api/settings/server';

function setup() {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  return { api: TestBed.inject(ServerSettingsApi), http: TestBed.inject(HttpTestingController) };
}

describe('ServerSettingsApi', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('§11.3: loads the view and sends a change as PATCH', async () => {
    const { api, http } = setup();

    const loading = api.load();
    http.expectOne({ method: 'GET', url: URL }).flush(view());
    const saving = api.save({ idleMinutes: 45 });
    const request = http.expectOne({ method: 'PATCH', url: URL });
    request.flush(view({ idleMinutes: 45, revision: 1 }));

    expect(request.request.body).toEqual({ idleMinutes: 45 });
    expect(await loading).toEqual({ ok: true, value: view() });
    expect(await saving).toMatchObject({ ok: true, value: { settings: { idleMinutes: 45 } } });
  });

  it('§11.3: hands the code of a refused change on, so the page can translate it', async () => {
    const { api, http } = setup();

    const saving = api.save({ memoryPerContainerMib: 4096 });
    http
      .expectOne(URL)
      .flush({ code: 'runtime.memory-over-budget' }, { status: 409, statusText: 'Conflict' });

    expect(await saving).toEqual({ ok: false, code: 'runtime.memory-over-budget' });
  });

  it('§11.3: no answer is a network failure; an answer that breaks the contract is a failure', async () => {
    const { api, http } = setup();

    const unreachable = api.load();
    http.expectOne(URL).error(new ProgressEvent('error'));
    const broken = api.load();
    http.expectOne(URL).flush({ settings: 'many' });

    expect(await unreachable).toEqual({ ok: false, code: 'settings-client.network' });
    expect(await broken).toEqual({ ok: false, code: 'settings-client.failed' });
  });
});
