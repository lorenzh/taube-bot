import { provideServiceWorker } from '@angular/service-worker';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import {
  ApplicationConfig,
  inject,
  isDevMode,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { unauthorizedInterceptor } from '@taube-bot/auth/web-data-access';
import { provideSignedOutRedirect } from '@taube-bot/auth/web-feature';
import { AppInstallStore, LanguageStore, ThemeStore } from '@taube-bot/settings/web-data-access';
import { provideI18n } from '@taube-bot/shared/i18n';
import { appRoutes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideServiceWorker('/ngsw-worker.js', {
      enabled: !isDevMode(),
      registrationStrategy: 'registerImmediately',
    }),
    provideRouter(appRoutes, withComponentInputBinding()),
    provideHttpClient(withFetch(), withInterceptors([unauthorizedInterceptor])),
    provideSignedOutRedirect(),
    provideI18n(),
    // Starts the stores before the first render: <html> follows later changes of the design and
    // of the device scheme, and the first render already uses the stored language.
    provideAppInitializer(() => {
      inject(AppInstallStore);
      inject(ThemeStore);
      inject(LanguageStore);
    }),
  ],
};
