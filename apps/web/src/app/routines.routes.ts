import { inject } from '@angular/core';
import type { Route } from '@angular/router';
import { ROUTINE_FORMATS, RoutinePage } from '@taube-bot/routines/web-feature';
import { FormatSettingsStore } from '@taube-bot/settings/web-data-access/formats';
import { provideSpartanHlm } from '@taube-bot/shared/helm/utils/overlay';

export default [
  {
    path: '',
    component: RoutinePage,
    providers: [
      provideSpartanHlm(),
      { provide: ROUTINE_FORMATS, useFactory: () => inject(FormatSettingsStore).settings },
    ],
  },
] satisfies Route[];
