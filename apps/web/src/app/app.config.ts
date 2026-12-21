import { provideHttpClient, withFetch } from '@angular/common/http';
import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { ThemeStore } from '@taube-bot/settings/web-data-access';
import { provideSpartanHlm } from '@taube-bot/shared/helm/utils';
import { appRoutes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(appRoutes, withComponentInputBinding()),
    provideHttpClient(withFetch()),
    provideSpartanHlm(),
    // Starts the store so <html> follows later changes of the design and of the device scheme.
    provideAppInitializer(() => {
      inject(ThemeStore);
    }),
  ],
};
