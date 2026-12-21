import type { Route } from '@angular/router';
import { loginGuard, setupGuard } from './auth-guards';

/** The pages that need no session (spec §11.4). */
export const authRoutes: Route[] = [
  { path: 'login', canActivate: [loginGuard], loadComponent: () => import('../pages/login.page') },
  { path: 'setup', canActivate: [setupGuard], loadComponent: () => import('../pages/setup.page') },
];
