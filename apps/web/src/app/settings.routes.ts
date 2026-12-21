import { inject } from '@angular/core';
import type { Route } from '@angular/router';
import { AuthApi } from '@taube-bot/auth/web-data-access';
import { SETTINGS_SESSION_CHECK } from '@taube-bot/settings/web-data-access/server';
import { provideSpartanHlm } from '@taube-bot/shared/helm/utils/overlay';

/**
 * The settings page opens sheets (SelectRow). This lazy file is the only place that provides the
 * overlay defaults, so the CDK overlay stays out of the initial bundle. It also tells the
 * settings' live connection how to ask whether the session still holds, because a domain may not
 * import the data access of another (here: auth).
 */
export default [
  {
    path: '',
    providers: [
      provideSpartanHlm(),
      {
        provide: SETTINGS_SESSION_CHECK,
        useFactory: () => {
          const api = inject(AuthApi);
          return async () => {
            const result = await api.hasSession();
            return !result.ok || result.value;
          };
        },
      },
    ],
    loadComponent: () => import('./pages/settings.page'),
  },
] satisfies Route[];
