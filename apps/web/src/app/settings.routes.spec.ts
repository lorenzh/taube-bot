import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { OVERLAY_DEFAULT_CONFIG } from '@angular/cdk/overlay';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideI18n } from '@taube-bot/shared/i18n';
import { appConfig } from './app.config';
import { appRoutes } from './app.routes';

describe('settings route', () => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    // The session guard is not under test here, so the routes lose it.
    const routes = appRoutes.map((route) => ({ ...route, canActivate: [] }));
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideI18n(),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('§11.3: the settings page gets overlay defaults without popover', async () => {
    const harness = await RouterTestingHarness.create('/settings');

    expect(harness.routeDebugElement?.injector.get(OVERLAY_DEFAULT_CONFIG)).toEqual({
      usePopover: false,
    });
  });
});

describe('app config', () => {
  it('§10.4: provides no overlay defaults at the root, which keeps the CDK out of the initial bundle', () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    TestBed.configureTestingModule({ providers: appConfig.providers });

    expect(TestBed.inject(OVERLAY_DEFAULT_CONFIG, null)).toBeNull();
    vi.unstubAllGlobals();
  });
});
