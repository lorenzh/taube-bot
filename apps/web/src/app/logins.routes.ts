import { inject } from '@angular/core';
import type { Route } from '@angular/router';
import { LOGIN_FORMATS, LoginPage } from '@taube-bot/logins/web-feature';
import { FormatSettingsStore } from '@taube-bot/settings/web-data-access/formats';
import { provideSpartanHlm } from '@taube-bot/shared/helm/utils/overlay';

export default [
  {
    path: '',
    component: LoginPage,
    providers: [
      provideSpartanHlm(),
      { provide: LOGIN_FORMATS, useFactory: () => inject(FormatSettingsStore).settings },
    ],
  },
] satisfies Route[];
