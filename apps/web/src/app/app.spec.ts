import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { App } from './app';
import { HEALTH_URL } from './server-status';

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
  });

  function render() {
    const fixture = TestBed.createComponent(App);
    const http = TestBed.inject(HttpTestingController);
    return { fixture, http, element: fixture.nativeElement as HTMLElement };
  }

  it('renders the title', async () => {
    const { fixture, element } = render();
    await fixture.whenStable();

    expect(element.querySelector('h1')?.textContent).toContain('Taube Bot');
  });

  it('shows the server as reachable when the health check answers ok', async () => {
    const { fixture, http, element } = render();

    http.expectOne(HEALTH_URL).flush({ status: 'ok' });
    await fixture.whenStable();

    expect(element.querySelector('[data-testid="server-status"]')?.textContent).toContain(
      'erreichbar',
    );
  });

  it('shows the server as unreachable when the health check fails', async () => {
    const { fixture, http, element } = render();

    http.expectOne(HEALTH_URL).flush(null, { status: 502, statusText: 'Bad Gateway' });
    await fixture.whenStable();

    expect(element.querySelector('[data-testid="server-status"]')?.textContent).toContain(
      'nicht erreichbar',
    );
  });
});
