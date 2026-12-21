import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideI18n } from '@taube-bot/shared/i18n';
import AgentListPage from './agent-list.page';
import { HEALTH_URL } from './server-status';

describe('AgentListPage', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AgentListPage],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideI18n()],
    }).compileComponents();
  });

  function render() {
    const fixture = TestBed.createComponent(AgentListPage);
    const http = TestBed.inject(HttpTestingController);
    return { fixture, http, element: fixture.nativeElement as HTMLElement };
  }

  it('shows the server as reachable when the health check answers ok', async () => {
    const { fixture, http, element } = render();

    http.expectOne(HEALTH_URL).flush({ status: 'ok' });
    await fixture.whenStable();

    expect(element.querySelector('[data-testid="server-status"]')?.textContent?.trim()).toBe(
      'Server: erreichbar',
    );
  });

  it('shows the server as unreachable when the health check fails', async () => {
    const { fixture, http, element } = render();

    http.expectOne(HEALTH_URL).flush(null, { status: 502, statusText: 'Bad Gateway' });
    await fixture.whenStable();

    expect(element.querySelector('[data-testid="server-status"]')?.textContent?.trim()).toBe(
      'Server: nicht erreichbar',
    );
  });
});
