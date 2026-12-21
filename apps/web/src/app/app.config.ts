import { provideHttpClient, withFetch } from '@angular/common/http';
import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { LanguageStore, ThemeStore } from '@taube-bot/settings/web-data-access';
import { provideSpartanHlm } from '@taube-bot/shared/helm/utils';
import { provideI18n } from '@taube-bot/shared/i18n';
import { appRoutes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(appRoutes, withComponentInputBinding()),
    provideHttpClient(withFetch()),
    provideSpartanHlm(),
    provideI18n(),
    // Starts the stores before the first render: <html> follows later changes of the design and
    // of the device scheme, and the first render already uses the stored language.
    provideAppInitializer(() => {
      inject(ThemeStore);
      inject(LanguageStore);
    }),
  ],
};
