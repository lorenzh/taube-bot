import type { Route } from '@angular/router';
import { provideSpartanHlm } from '@taube-bot/shared/helm/utils/overlay';

/**
 * The settings page opens sheets (SelectRow). This lazy file is the only place that provides the
 * overlay defaults, so the CDK overlay stays out of the initial bundle.
 */
export default [
  {
    path: '',
    providers: [provideSpartanHlm()],
    loadComponent: () => import('./pages/settings.page'),
  },
] satisfies Route[];
